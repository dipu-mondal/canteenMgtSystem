<?php

namespace App\Http\Controllers\Api;

use App\Enums\AccountState;
use App\Models\Canteen;
use App\Models\SubscriptionPayment;
use App\Services\CredentialService;
use App\Services\SubscriptionBillingService;
use App\Services\SubscriptionLifecycleService;
use App\Services\TenantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** BR-16 / BR-18 / BR-20: tenant oversight, platform revenue and manual overrides. */
class SuperAdminController extends ApiController
{
    public function __construct(
        private readonly TenantService $tenants,
        private readonly SubscriptionBillingService $billing,
        private readonly SubscriptionLifecycleService $lifecycle,
        private readonly CredentialService $credentials,
    ) {}

    public function index(): JsonResponse
    {
        $canteens = Canteen::query()->orderBy('name')->get();

        return response()->json([
            'canteens' => $canteens->map(fn (Canteen $m) => $this->canteenRow($m))->values(),
            'revenue' => $this->billing->platformRevenue()['total_revenue'],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'admin_login_id' => ['required', 'string', 'min:4', 'max:60', 'unique:users,login_id'],
            'admin_password' => ['required', 'string', 'min:8'],
            'admin_email' => ['nullable', 'email', 'max:190', 'unique:users,email'],
            'admin_phone' => ['nullable', 'string', 'max:40'],
        ]);

        // the same login id sheet every other door keeps: letters, numbers, dot, underscore, dash
        $loginIdProblems = $this->credentials->loginIdProblems($data['admin_login_id']);

        if ($loginIdProblems !== []) {
            throw ValidationException::withMessages(['admin_login_id' => $loginIdProblems]);
        }

        $created = $this->tenants->createCanteen($data, $request->user());

        return response()->json([
            'canteen' => $this->canteenRow($created['canteen']),
            'org_admin' => [
                'id' => $created['admin']->id,
                'name' => $created['admin']->name,
                'login_id' => $created['admin']->login_id,
                'role' => $created['admin']->role->value,
            ],
        ], 201);
    }

    public function show(Canteen $canteen): JsonResponse
    {
        return response()->json([
            'canteen' => $this->canteenRow($canteen),
            'billing' => $this->billing->billingSummary($canteen),
            'subscription' => $this->lifecycle->banner($canteen),
            'sessions' => $canteen->sessions()->orderByDesc('month_year')->get()->map(fn ($s) => [
                'id' => $s->id,
                'month_year' => $s->month_year,
                'status' => $s->status->value,
            ])->all(),
            'payments' => SubscriptionPayment::query()
                ->where('canteen_id', $canteen->id)
                ->orderByDesc('paid_at')
                ->get()
                ->map(fn (SubscriptionPayment $p) => [
                    'id' => $p->id,
                    'amount' => $p->amount,
                    'method' => $p->method->value,
                    'transaction_ref' => $p->transaction_ref,
                    'paid_at' => $p->paid_at?->toIso8601String(),
                ])->all(),
        ]);
    }

    /** BR-20: manual override of the lifecycle (extend expiry, disable, block). */
    public function updateLifecycle(Request $request, Canteen $canteen): JsonResponse
    {
        $data = $request->validate([
            'account_state' => ['sometimes', Rule::enum(AccountState::class)],
            'subscription_expires_at' => ['sometimes', 'nullable', 'date'],
            'free_until' => ['sometimes', 'nullable', 'date'],
        ]);

        $canteen->fill($data)->save();
        $this->lifecycle->sync($canteen->refresh());

        return response()->json([
            'canteen' => $this->canteenRow($canteen->refresh()),
            'subscription' => $this->lifecycle->banner($canteen->refresh()),
        ]);
    }

    /** BR-20: cash settlement recorded by the Super Admin. */
    public function recordCashPayment(Request $request, Canteen $canteen): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:1'],
            'months' => ['required', 'integer', 'min:1', 'max:36'],
            'transaction_ref' => ['nullable', 'string', 'max:120'],
        ]);

        $payment = $this->billing->recordCash(
            $canteen,
            $request->user(),
            (float) $data['amount'],
            (int) $data['months'],
            $data['transaction_ref'] ?? null,
        );

        return response()->json([
            'payment' => [
                'id' => $payment->id,
                'amount' => $payment->amount,
                'method' => $payment->method->value,
                'paid_at' => $payment->paid_at?->toIso8601String(),
            ],
            'billing' => $this->billing->billingSummary($canteen->refresh()),
            'subscription' => $this->lifecycle->banner($canteen->refresh()),
        ], 201);
    }

    public function revenue(): JsonResponse
    {
        return response()->json(['revenue' => $this->billing->platformRevenue()]);
    }

    private function canteenRow(Canteen $canteen): array
    {
        return [
            'id' => $canteen->id,
            'name' => $canteen->name,
            'address' => $canteen->address,
            'setup_completed' => $canteen->setup_completed,
            'subscription_status' => $this->lifecycle->resolve($canteen)->value,
            'account_state' => $canteen->account_state->value,
            'free_until' => $canteen->free_until?->toIso8601String(),
            'subscription_expires_at' => $canteen->subscription_expires_at?->toIso8601String(),
            'users' => $canteen->users()->count(),
            'paid_amount' => $this->billing->billingSummary($canteen)['paid_amount'],
            'subscription' => $this->lifecycle->banner($canteen),
        ];
    }
}
