<?php

namespace App\Http\Controllers\Api;

use App\Models\CanteenSession;
use App\Services\LedgerService;
use App\Services\SubscriptionLifecycleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** BR-14 module-based reporting. Guarded by the subscription access middleware. */
class ReportController extends ApiController
{
    public function __construct(
        private readonly LedgerService $ledger,
        private readonly SubscriptionLifecycleService $lifecycle,
    ) {}

    /** Canteen-wide report cards: financials, roster, bazar, cash. */
    public function canteen(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));

        $summary = $this->ledger->sessionSummary($session);

        return response()->json([
            'report' => 'CANTEEN',
            'subscription' => $this->lifecycle->banner($session->canteen),
            'summary' => $summary,
            'cash' => $this->ledger->managerCashInHand($session),
            'fixed_costs' => $session->fixedCosts()->get()->map(fn ($c) => [
                'id' => $c->id,
                'title' => $c->title,
                'monthly_amount' => $c->monthly_amount,
                'daily_per_member_share' => $c->daily_per_member_share,
            ])->all(),
            'bazar' => $session->bazarExpenses()->orderBy('expense_date')->get()->map(fn ($e) => [
                'id' => $e->id,
                'expense_date' => $e->expense_date?->toDateString(),
                'items_summary' => $e->items_summary,
                'total_amount' => $e->total_amount,
            ])->all(),
            'meta' => [
                'days_in_session' => $session->daysInSession(),
                'active_members' => $this->ledger->activeMemberCountOn($session, now()),
                'formula' => [
                    'meal_cost' => 'qty x slot rate',
                    'fixed_cost_share' => 'total monthly fixed costs / active members / days in session',
                    'net_balance' => 'opening + deposits - (meal cost + fixed share - carry over)',
                    'cash_in_hand' => 'opening cash + cash deposits - bazar expenses',
                ],
            ],
        ]);
    }

    /** Personal report cards: every session the caller took part in. */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        $sessions = CanteenSession::query()
            ->where('canteen_id', $this->canteenId($user))
            ->orderByDesc('month_year')
            ->get();

        $statements = [];

        foreach ($sessions as $session) {
            $isMember = $session->sessionMembers()->where('user_id', $user->id)->exists();

            if (! $isMember) {
                continue;
            }

            $statements[] = $this->ledger->memberStatement($session, $user);
        }

        return response()->json([
            'report' => 'MEMBER',
            'subscription' => $this->lifecycle->banner($user->canteen),
            'statements' => $statements,
            'current' => $statements[0] ?? null,
        ]);
    }
}
