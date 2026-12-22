<?php

namespace App\Services;

use App\Enums\SessionStatus;
use App\Models\CanteenSession;
use App\Models\SessionBalance;
use App\Models\SessionMember;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** BR-15: month-end closing with automatic carry-forward into the next session. */
class SettlementService
{
    public function __construct(
        private readonly LedgerService $ledger,
        private readonly FixedCostService $fixedCosts,
    ) {}

    /**
     * Close the session, lock its ledgers and roll every member balance into
     * the next monthly session.
     *
     * @return array{closed: CanteenSession, next: CanteenSession}
     */
    public function close(CanteenSession $session, ?Carbon $now = null): array
    {
        $now ??= Carbon::now();

        $result = DB::transaction(function () use ($session, $now) {
            /** @var CanteenSession $locked */
            $locked = CanteenSession::query()->lockForUpdate()->findOrFail($session->id);

            if (! $locked->isOpen()) {
                abort(409, 'This session is already closed.');
            }

            $members = $locked->sessionMembers()->with('user')->get();
            $closing = [];

            foreach ($members as $membership) {
                /** @var SessionMember $membership */
                if ($membership->user === null) {
                    continue;
                }

                $statement = $this->ledger->memberStatement($locked, $membership->user);
                $closing[$membership->user_id] = $statement['net_balance'];

                SessionBalance::query()->updateOrCreate(
                    ['session_id' => $locked->id, 'user_id' => $membership->user_id],
                    ['closing_balance' => $statement['net_balance']]
                );
            }

            $locked->forceFill([
                'status' => SessionStatus::CLOSED->value,
                'closed_at' => $now,
            ])->save();

            $next = $this->openNextSession($locked, $closing, $now);

            return ['closed' => $locked->refresh(), 'next' => $next];
        });

        return $result;
    }

    /** @param  array<int, float>  $closingBalances */
    private function openNextSession(CanteenSession $closed, array $closingBalances, Carbon $now): CanteenSession
    {
        $nextMonth = $closed->monthStart()->copy()->addMonthNoOverflow()->startOfMonth();
        $monthYear = $nextMonth->format('Y-m');

        $next = CanteenSession::query()->firstOrCreate(
            ['canteen_id' => $closed->canteen_id, 'month_year' => $monthYear],
            [
                'manager_user_id' => $closed->manager_user_id,
                'breakfast_rate' => $closed->breakfast_rate,
                'lunch_rate' => $closed->lunch_rate,
                'dinner_rate' => $closed->dinner_rate,
                'cutoffs_json' => $closed->cutoffs_json,
                'status' => SessionStatus::OPEN->value,
            ]
        );

        foreach ($closingBalances as $userId => $balance) {
            $user = User::query()->find($userId);

            if ($user === null) {
                continue;
            }

            SessionMember::query()->updateOrCreate(
                ['session_id' => $next->id, 'user_id' => $userId],
                ['joined_on' => $nextMonth->toDateString(), 'left_on' => null, 'is_active' => true]
            );

            // BR-15: the closing balance becomes the opening carry-forward.
            SessionBalance::query()->updateOrCreate(
                ['session_id' => $next->id, 'user_id' => $userId],
                ['opening_balance' => round($balance, 2)]
            );
        }

        $this->fixedCosts->recalculate($next);

        return $next->refresh();
    }
}
