<?php

namespace App\Http\Controllers\Api;

use App\Models\CanteenSession;
use App\Models\User;
use App\Services\LedgerService;
use App\Services\SettlementService;
use App\Services\TenantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** BR-02 monthly sessions, BR-15 month-end settlement. */
class SessionController extends ApiController
{
    public function __construct(
        private readonly TenantService $tenants,
        private readonly SettlementService $settlement,
        private readonly LedgerService $ledger,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $sessions = CanteenSession::query()
            ->where('canteen_id', $this->canteenId($request->user()))
            ->orderByDesc('month_year')
            ->withCount('sessionMembers')
            ->get()
            ->map(fn (CanteenSession $s) => [
                'id' => $s->id,
                'month_year' => $s->month_year,
                'status' => $s->status->value,
                'manager_user_id' => $s->manager_user_id,
                'breakfast_rate' => $s->breakfast_rate,
                'lunch_rate' => $s->lunch_rate,
                'dinner_rate' => $s->dinner_rate,
                'cutoffs_json' => $s->cutoffs_json,
                'member_count' => $s->session_members_count,
                'days_in_session' => $s->daysInSession(),
                'closed_at' => $s->closed_at?->toIso8601String(),
            ]);

        return response()->json(['sessions' => $sessions]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'month_year' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
            'breakfast_rate' => ['nullable', 'numeric', 'min:0'],
            'lunch_rate' => ['nullable', 'numeric', 'min:0'],
            'dinner_rate' => ['nullable', 'numeric', 'min:0'],
            'cutoffs_json' => ['nullable', 'array'],
            'manager_user_id' => ['nullable', 'integer'],
        ]);

        $session = $this->tenants->openSession($request->user()->canteen, $data);

        return response()->json([
            'session' => [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'status' => $session->status->value,
                'breakfast_rate' => $session->breakfast_rate,
                'lunch_rate' => $session->lunch_rate,
                'dinner_rate' => $session->dinner_rate,
                'cutoffs_json' => $session->cutoffs_json,
            ],
        ], 201);
    }

    public function show(Request $request, CanteenSession $session): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $session->canteen_id);

        return response()->json(['summary' => $this->ledger->sessionSummary($session)]);
    }

    /** BR-02: rates, cut-offs and the designated Manager are session config. */
    public function update(Request $request, CanteenSession $session): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $session->canteen_id);
        $this->requireOpenSession($session);

        $data = $request->validate([
            'breakfast_rate' => ['sometimes', 'numeric', 'min:0'],
            'lunch_rate' => ['sometimes', 'numeric', 'min:0'],
            'dinner_rate' => ['sometimes', 'numeric', 'min:0'],
            'cutoffs_json' => ['sometimes', 'nullable', 'array'],
            'manager_user_id' => ['sometimes', 'nullable', 'integer'],
        ]);

        if (array_key_exists('manager_user_id', $data) && $data['manager_user_id'] !== null) {
            $manager = User::query()
                ->where('canteen_id', $session->canteen_id)
                ->whereKey($data['manager_user_id'])
                ->where('role', 'MANAGER')
                ->first();

            if ($manager === null) {
                return response()->json(['message' => 'Pick a Manager of this organization.'], 422);
            }
        }

        $session->fill($data)->save();

        return response()->json([
            'session' => [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'breakfast_rate' => $session->breakfast_rate,
                'lunch_rate' => $session->lunch_rate,
                'dinner_rate' => $session->dinner_rate,
                'cutoffs_json' => $session->cutoffs_json,
                'manager_user_id' => $session->manager_user_id,
                'status' => $session->status->value,
            ],
        ]);
    }

    public function close(Request $request, CanteenSession $session): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $session->canteen_id);

        $result = $this->settlement->close($session);

        return response()->json([
            'closed_session' => [
                'id' => $result['closed']->id,
                'month_year' => $result['closed']->month_year,
                'status' => $result['closed']->status->value,
            ],
            'next_session' => [
                'id' => $result['next']->id,
                'month_year' => $result['next']->month_year,
                'status' => $result['next']->status->value,
            ],
            'carry_forward' => $result['next']->balances()->get()->map(fn ($b) => [
                'user_id' => $b->user_id,
                'opening_balance' => $b->opening_balance,
            ])->all(),
        ]);
    }
}
