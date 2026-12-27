<?php

namespace App\Services;

use App\Models\FixedCost;
use App\Models\CanteenSession;
use App\Models\SessionBalance;
use App\Models\SessionMember;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** BR-09 fixed cost distribution and BR-10 real-time recalculation. */
class FixedCostService
{
    public function __construct(private readonly LedgerService $ledger) {}

    public function add(CanteenSession $session, string $title, float $monthlyAmount, ?Carbon $effectiveFrom = null, bool $isSubscription = false): FixedCost
    {
        // BR-15: a closed session's ledger is history and may not grow new costs.
        $session->ensureOpen();

        $cost = $session->fixedCosts()->create([
            'title' => $title,
            'monthly_amount' => round($monthlyAmount, 2),
            'is_subscription' => $isSubscription,
            'effective_from' => ($effectiveFrom ?? Carbon::now())->toDateString(),
            'daily_per_member_share' => 0,
        ]);

        $this->recalculate($session);

        return $cost->refresh();
    }

    public function remove(FixedCost $cost): void
    {
        $session = $cost->session;
        $session?->ensureOpen();

        // a subscription share the Org Admin has already paid out of the fund stays put
        if ($cost->is_subscription && $session?->canteen !== null) {
            $balance = app(SubscriptionFundService::class)->balance($session->canteen);
            if (round($balance - (float) $cost->monthly_amount, 2) < 0) {
                throw ValidationException::withMessages([
                    'fixed_cost' => 'This subscription share has already been paid to the software company from the fund.',
                ]);
            }
        }

        $cost->delete();

        if ($session !== null) {
            $this->recalculate($session);
        }
    }

    /** BR-09: refresh the stored amortised daily share of every fixed cost. */
    public function recalculate(CanteenSession $session): void
    {
        $total = round($session->totalMonthlyFixedCosts(), 2);
        $active = max(1, $this->ledger->activeMemberCountOn($session, Carbon::now()));
        $days = max(1, $session->daysInSession());

        foreach ($session->fixedCosts()->get() as $cost) {
            $share = round($cost->monthly_amount / $active / $days, 4);
            $cost->forceFill(['daily_per_member_share' => $share])->save();
        }

        $session->forceFill(['updated_at' => Carbon::now()])->saveQuietly();

        if ($total !== 0.0) {
            return;
        }
    }

    /** BR-02 / BR-10: put a member on the session roster. */
    public function registerMember(CanteenSession $session, User $member, ?Carbon $joinedOn = null): SessionMember
    {
        $joinedOn ??= Carbon::now();

        $membership = DB::transaction(function () use ($session, $member, $joinedOn) {
            $membership = SessionMember::query()->firstOrNew([
                'session_id' => $session->id,
                'user_id' => $member->id,
            ]);

            $membership->fill([
                'joined_on' => $membership->exists ? $membership->joined_on : $joinedOn->toDateString(),
                'left_on' => null,
                'is_active' => true,
            ])->save();

            SessionBalance::query()->firstOrCreate(
                ['session_id' => $session->id, 'user_id' => $member->id],
                ['opening_balance' => 0]
            );

            return $membership;
        });

        // BR-10: mid-month join immediately recalculates the per-member share.
        $this->recalculate($session);

        return $membership->refresh();
    }

    /** BR-10: removing/deactivating a member recalculates from that date forward. */
    public function deactivateMember(CanteenSession $session, User $member, ?Carbon $leftOn = null): ?SessionMember
    {
        $leftOn ??= Carbon::now();

        $membership = SessionMember::query()
            ->where('session_id', $session->id)
            ->where('user_id', $member->id)
            ->first();

        if ($membership === null) {
            return null;
        }

        DB::transaction(function () use ($membership, $leftOn) {
            $membership->forceFill([
                'left_on' => $leftOn->toDateString(),
                'is_active' => false,
            ])->save();
        });

        $this->recalculate($session);

        return $membership->refresh();
    }
}
