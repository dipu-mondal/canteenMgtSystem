<?php

namespace App\Http\Controllers\Api;

use App\Services\SubscriptionBillingService;
use App\Services\SubscriptionFundService;
use App\Services\SubscriptionLifecycleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** BR-19: the Org Admin's subscription fund, and paying the software company from it. */
class AdminBillingController extends ApiController
{
    public function __construct(
        private readonly SubscriptionBillingService $billing,
        private readonly SubscriptionLifecycleService $lifecycle,
        private readonly SubscriptionFundService $fund,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $canteen = $request->user()->canteen;

        if ($canteen === null) {
            abort(403, 'This account has no organization attached.');
        }

        return response()->json([
            'billing' => $this->billing->billingSummary($canteen),
            'subscription' => $this->lifecycle->banner($canteen),
            'fund' => $this->fund->summary($canteen),
        ]);
    }

    /** BR-19: the gateway confirms, then paid amount, date and expiry update at once. */
    public function pay(Request $request): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:1'],
            'months' => ['required', 'integer', 'min:1', 'max:36'],
            'transaction_ref' => ['nullable', 'string', 'max:120'],
        ]);

        $canteen = $request->user()->canteen;

        if ($canteen === null) {
            abort(403, 'This account has no organization attached.');
        }

        $payment = $this->billing->payOnline(
            $canteen,
            $request->user(),
            (float) $data['amount'],
            (int) $data['months'],
            $data['transaction_ref'] ?? null,
        );

        $canteen->refresh();

        return response()->json([
            'payment' => [
                'id' => $payment->id,
                'amount' => $payment->amount,
                'method' => $payment->method->value,
                'paid_at' => $payment->paid_at?->toIso8601String(),
                'period_start' => $payment->period_start?->toDateString(),
                'period_end' => $payment->period_end?->toDateString(),
            ],
            'billing' => $this->billing->billingSummary($canteen),
            'subscription' => $this->lifecycle->banner($canteen),
            'fund' => $this->fund->summary($canteen),
        ], 201);
    }
}
