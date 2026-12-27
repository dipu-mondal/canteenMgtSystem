<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Models\Canteen;
use App\Models\FixedCost;
use App\Models\SubscriptionPayment;

/**
 * The Org Admin's subscription fund, derived and never stored: every fixed cost the manager marked
 * as the subscription share comes in, every subscription payment goes out.
 */
class SubscriptionFundService
{
    /** @return array{received: float, paid: float, balance: float, entries: list<array>} */
    public function summary(Canteen $canteen): array
    {
        $in = FixedCost::query()
            ->with('session')
            ->where('is_subscription', true)
            ->whereHas('session', fn ($query) => $query->where('canteen_id', $canteen->id))
            ->get()
            ->map(fn (FixedCost $cost) => [
                'sort' => ($cost->effective_from?->toDateString() ?? '').' '.$cost->created_at?->format('H:i:s'),
                'order' => $cost->id,
                'date' => $cost->effective_from?->toDateString(),
                'kind' => 'IN',
                'label' => 'Subscription share · '.$cost->session?->month_year,
                'amount' => round((float) $cost->monthly_amount, 2),
            ]);

        $out = SubscriptionPayment::query()
            ->where('canteen_id', $canteen->id)
            ->get()
            ->map(fn (SubscriptionPayment $payment) => [
                'sort' => $payment->paid_at?->format('Y-m-d H:i:s') ?? '',
                // a payment made the same second as a share comes after it
                'order' => PHP_INT_MAX - 1_000_000 + $payment->id,
                'date' => $payment->paid_at?->toDateString(),
                'kind' => 'OUT',
                'label' => $payment->method === PaymentMethod::CASH ? 'Cash paid to the software company' : 'Paid to the software company',
                'amount' => round((float) $payment->amount, 2),
            ]);

        // the running balance is counted oldest first, then the list is shown newest first
        $running = 0.0;
        $entries = $in->concat($out)
            ->sortBy([['sort', 'asc'], ['order', 'asc']])
            ->values()
            ->map(function (array $entry) use (&$running) {
                $running = round($running + ($entry['kind'] === 'IN' ? $entry['amount'] : -$entry['amount']), 2);
                unset($entry['sort'], $entry['order']);

                return $entry + ['balance' => $running];
            })
            ->reverse()
            ->values()
            ->all();

        $received = round((float) $in->sum('amount'), 2);
        $paid = round((float) $out->sum('amount'), 2);

        return [
            'received' => $received,
            'paid' => $paid,
            'balance' => round($received - $paid, 2),
            'entries' => $entries,
        ];
    }

    public function balance(Canteen $canteen): float
    {
        return $this->summary($canteen)['balance'];
    }
}
