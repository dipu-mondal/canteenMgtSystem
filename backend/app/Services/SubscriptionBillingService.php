<?php

namespace App\Services;

use App\Enums\AccountState;
use App\Enums\PaymentMethod;
use App\Models\Canteen;
use App\Models\SubscriptionPayment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** BR-19 online renewal + BR-20 cash settlement recorded by the Super Admin. */
class SubscriptionBillingService
{
    public function __construct(
        private readonly SubscriptionLifecycleService $lifecycle,
        private readonly SubscriptionFundService $fund,
    ) {}

    public function payOnline(Canteen $canteen, User $admin, float $amount, int $months, ?string $reference = null): SubscriptionPayment
    {
        // the Org Admin pays from the subscription fund, and never more than it holds
        return $this->settle($canteen, $amount, $months, PaymentMethod::ONLINE, $admin, $admin, $reference, capToFund: true);
    }

    public function recordCash(Canteen $canteen, User $superAdmin, float $amount, int $months, ?string $reference = null): SubscriptionPayment
    {
        return $this->settle($canteen, $amount, $months, PaymentMethod::CASH, null, $superAdmin, $reference);
    }

    public function settle(
        Canteen $canteen,
        float $amount,
        int $months,
        PaymentMethod $method,
        ?User $paidByAdmin,
        User $recordedBy,
        ?string $reference = null,
        bool $capToFund = false,
    ): SubscriptionPayment {
        return DB::transaction(function () use ($canteen, $amount, $months, $method, $paidByAdmin, $recordedBy, $reference, $capToFund) {
            /** @var Canteen $locked */
            $locked = Canteen::query()->lockForUpdate()->findOrFail($canteen->id);

            // checked under the canteen lock, so two payments at once cannot both spend the same balance
            if ($capToFund && round($amount, 2) > $this->fund->balance($locked)) {
                throw ValidationException::withMessages([
                    'amount' => 'The amount is more than the subscription fund holds.',
                ]);
            }
            $now = Carbon::now();

            $anchor = $this->lifecycle->anchor($locked);
            $periodStart = $anchor->greaterThan($now) ? $anchor->copy() : $now->copy();
            $periodEnd = $periodStart->copy()->addMonthsNoOverflow($months);

            $payment = SubscriptionPayment::query()->create([
                'canteen_id' => $locked->id,
                'paid_by_admin_id' => $paidByAdmin?->id,
                'amount' => round($amount, 2),
                'method' => $method->value,
                'transaction_ref' => $reference,
                'paid_at' => $now,
                'period_start' => $periodStart->toDateString(),
                'period_end' => $periodEnd->toDateString(),
                'recorded_by' => $recordedBy->id,
            ]);

            $locked->forceFill([
                'subscription_expires_at' => $periodEnd,
                'account_state' => AccountState::ACTIVE->value,
            ])->save();

            // BR-17: a successful renewal lifts grace/restriction/suspension at once.
            $this->lifecycle->sync($locked->refresh(), $now);

            return $payment->refresh();
        });
    }

    /** Billing panel data: paid amount, last payment date, expiry (BR-19). */
    public function billingSummary(Canteen $canteen): array
    {
        $payments = SubscriptionPayment::query()
            ->where('canteen_id', $canteen->id)
            ->orderByDesc('paid_at')
            ->get();

        $last = $payments->first();

        return [
            'canteen_id' => $canteen->id,
            'canteen_name' => $canteen->name,
            'paid_amount' => round((float) $payments->sum('amount'), 2),
            'last_paid_at' => $last?->paid_at?->toIso8601String(),
            'last_paid_amount' => $last?->amount,
            'expires_at' => $canteen->subscription_expires_at?->toIso8601String(),
            'free_until' => $canteen->free_until?->toIso8601String(),
            'subscription_status' => $this->lifecycle->resolve($canteen)->value,
            'account_state' => $canteen->account_state->value,
            'history' => $payments->map(fn (SubscriptionPayment $p) => [
                'id' => $p->id,
                'amount' => $p->amount,
                'method' => $p->method->value,
                'transaction_ref' => $p->transaction_ref,
                'paid_at' => $p->paid_at?->toIso8601String(),
                'period_start' => $p->period_start?->toDateString(),
                'period_end' => $p->period_end?->toDateString(),
            ])->all(),
        ];
    }

    /** BR-20: platform revenue balance - derived, never double counted. */
    public function platformRevenue(): array
    {
        $payments = SubscriptionPayment::query()->with('canteen')->orderByDesc('paid_at')->get();

        return [
            'total_revenue' => round((float) $payments->sum('amount'), 2),
            'online_total' => round((float) $payments->where('method', PaymentMethod::ONLINE)->sum('amount'), 2),
            'cash_total' => round((float) $payments->where('method', PaymentMethod::CASH)->sum('amount'), 2),
            'payment_count' => $payments->count(),
            'by_canteen' => $payments->groupBy('canteen_id')->map(fn ($group) => [
                'canteen_id' => $group->first()->canteen_id,
                'canteen_name' => $group->first()->canteen?->name,
                'total' => round((float) $group->sum('amount'), 2),
            ])->values()->all(),
            'payments' => $payments->map(fn (SubscriptionPayment $p) => [
                'id' => $p->id,
                'canteen_id' => $p->canteen_id,
                'canteen_name' => $p->canteen?->name,
                'amount' => $p->amount,
                'method' => $p->method->value,
                'transaction_ref' => $p->transaction_ref,
                'paid_at' => $p->paid_at?->toIso8601String(),
            ])->all(),
        ];
    }
}
