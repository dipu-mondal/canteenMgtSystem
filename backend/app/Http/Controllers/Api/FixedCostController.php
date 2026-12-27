<?php

namespace App\Http\Controllers\Api;

use App\Models\FixedCost;
use App\Services\FixedCostService;
use App\Services\LedgerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** BR-09 fixed cost amortisation (Org Admin and Manager share this module). */
class FixedCostController extends ApiController
{
    public function __construct(
        private readonly FixedCostService $fixedCosts,
        private readonly LedgerService $ledger,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));

        $costs = $session->fixedCosts()->get()->map(fn (FixedCost $c) => [
            'id' => $c->id,
            'title' => $c->title,
            'monthly_amount' => $c->monthly_amount,
            'is_subscription' => (bool) $c->is_subscription,
            'effective_from' => $c->effective_from?->toDateString(),
            'daily_per_member_share' => $c->daily_per_member_share,
        ])->values();

        return response()->json([
            'session' => [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'status' => $session->status->value,
                'days_in_session' => $session->daysInSession(),
            ],
            'fixed_costs' => $costs,
            'total_monthly_fixed_costs' => round($session->totalMonthlyFixedCosts(), 2),
            'active_members' => $this->ledger->activeMemberCountOn($session, now()),
            'formula' => 'Total Monthly Fixed Costs / Active Members / Days in Session',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));
        $this->requireOpenSession($session);

        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'monthly_amount' => ['required', 'numeric', 'min:0.01'],
            'effective_from' => ['nullable', 'date'],
            'is_subscription' => ['sometimes', 'boolean'],
        ]);

        $cost = $this->fixedCosts->add(
            $session,
            $data['title'],
            (float) $data['monthly_amount'],
            isset($data['effective_from']) ? \Illuminate\Support\Carbon::parse($data['effective_from']) : null,
            (bool) ($data['is_subscription'] ?? false),
        );

        return response()->json([
            'fixed_cost' => [
                'id' => $cost->id,
                'title' => $cost->title,
                'monthly_amount' => $cost->monthly_amount,
                'is_subscription' => (bool) $cost->is_subscription,
                'daily_per_member_share' => $cost->daily_per_member_share,
            ],
            'total_monthly_fixed_costs' => round($session->refresh()->totalMonthlyFixedCosts(), 2),
            'member_share_per_day' => round((float) $cost->daily_per_member_share, 4),
        ], 201);
    }

    public function destroy(Request $request, FixedCost $fixedCost): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $fixedCost->session?->canteen_id);
        $this->requireOpenSession($fixedCost->session);

        $session = $fixedCost->session;
        $this->fixedCosts->remove($fixedCost);

        return response()->json([
            'total_monthly_fixed_costs' => round($session->refresh()->totalMonthlyFixedCosts(), 2),
        ]);
    }
}
