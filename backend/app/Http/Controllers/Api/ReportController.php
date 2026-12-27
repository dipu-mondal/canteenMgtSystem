<?php

namespace App\Http\Controllers\Api;

use App\Enums\BookingStatus;
use App\Enums\DepositMethod;
use App\Enums\Role;
use App\Models\CanteenSession;
use App\Models\User;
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
                'effective_from' => $c->effective_from?->toDateString(),
                'daily_per_member_share' => $c->daily_per_member_share,
            ])->all(),
            'bazar' => $session->bazarExpenses()->with('recorder')->orderBy('expense_date')->get()->map(fn ($e) => [
                'id' => $e->id,
                'expense_date' => $e->expense_date?->toDateString(),
                'items_summary' => $e->items_summary,
                'total_amount' => $e->total_amount,
                'recorded_by' => $e->recorder?->name,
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

    /**
     * What the report options sheet picks from: the canteen's letterhead, every monthly session
     * newest first, and the people who can appear on a canteen report (managers and members).
     */
    public function context(Request $request): JsonResponse
    {
        $canteenId = $this->canteenId($request->user());
        $canteen = $request->user()->canteen;

        $months = CanteenSession::query()
            ->where('canteen_id', $canteenId)
            ->orderByDesc('month_year')
            ->get()
            ->map(fn (CanteenSession $s) => [
                'month_year' => $s->month_year,
                'status' => $s->status->value,
            ])->all();

        $people = User::query()
            ->where('canteen_id', $canteenId)
            ->whereIn('role', [Role::MANAGER->value, Role::MEMBER->value])
            ->orderBy('name')
            ->get()
            ->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'role' => $u->role->value,
                'status' => $u->status,
            ])->all();

        return response()->json([
            'canteen' => [
                'name' => $canteen?->name,
                'slogan' => $canteen?->slogan,
                'address' => $canteen?->address,
                'area' => collect([$canteen?->area, $canteen?->thana, $canteen?->district])->filter()->implode(', '),
                'phone' => $canteen?->phone,
                'email' => $canteen?->email,
                'logo' => $canteen?->logoUrl(),
            ],
            'months' => $months,
            'people' => $people,
        ]);
    }

    /**
     * Meal report: the bookings of one month (optionally a day range, one member, or one status),
     * one row per member per day with the slot quantities and the cost at the session's rates.
     */
    public function meals(Request $request): JsonResponse
    {
        $data = $request->validate([
            'month' => ['nullable', 'date_format:Y-m'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'user_id' => ['nullable', 'integer'],
            'status' => ['nullable', 'in:ALL,ACTIVE,ACCEPTED,PENDING,CANCELLED'],
        ]);

        $session = $this->sessionFor($request->user(), $data['month'] ?? null);

        $query = $session->bookings()->with(['user', 'session'])->orderBy('meal_date')->orderBy('user_id');

        if (! empty($data['from'])) {
            $query->whereDate('meal_date', '>=', $data['from']);
        }
        if (! empty($data['to'])) {
            $query->whereDate('meal_date', '<=', $data['to']);
        }
        if (! empty($data['user_id'])) {
            $query->where('user_id', $data['user_id']);
        }

        // ACTIVE (the default) is every booking that still counts: pending and accepted
        $status = $data['status'] ?? 'ACTIVE';
        if ($status === 'ACTIVE') {
            $query->where('status', '!=', BookingStatus::CANCELLED->value);
        } elseif ($status !== 'ALL') {
            $query->where('status', $status);
        }

        $rows = $query->get()->map(fn ($b) => [
            'id' => $b->id,
            'meal_date' => $b->meal_date?->toDateString(),
            'user_id' => $b->user_id,
            'user_name' => $b->user?->name,
            'breakfast_qty' => $b->breakfast_qty,
            'lunch_qty' => $b->lunch_qty,
            'dinner_qty' => $b->dinner_qty,
            'total_qty' => $b->totalQty(),
            'status' => $b->status->value,
            'cost' => $b->mealCost(),
        ]);

        return response()->json([
            'report' => 'MEALS',
            'month_year' => $session->month_year,
            'rates' => [
                'breakfast' => (float) $session->breakfast_rate,
                'lunch' => (float) $session->lunch_rate,
                'dinner' => (float) $session->dinner_rate,
            ],
            'rows' => $rows->values()->all(),
            'totals' => [
                'breakfast_qty' => $rows->sum('breakfast_qty'),
                'lunch_qty' => $rows->sum('lunch_qty'),
                'dinner_qty' => $rows->sum('dinner_qty'),
                'total_qty' => $rows->sum('total_qty'),
                'cost' => round($rows->sum('cost'), 2),
            ],
        ]);
    }

    /** Deposit report: the deposits of one month, optionally one method or one member. */
    public function deposits(Request $request): JsonResponse
    {
        $data = $request->validate([
            'month' => ['nullable', 'date_format:Y-m'],
            'method' => ['nullable', 'in:ALL,CASH,ONLINE_MFS'],
            'user_id' => ['nullable', 'integer'],
        ]);

        $session = $this->sessionFor($request->user(), $data['month'] ?? null);

        $query = $session->deposits()->with('user')->orderBy('deposited_at');

        if (! empty($data['method']) && $data['method'] !== 'ALL') {
            $query->where('method', $data['method']);
        }
        if (! empty($data['user_id'])) {
            $query->where('user_id', $data['user_id']);
        }

        $rows = $query->get()->map(fn ($d) => [
            'id' => $d->id,
            'deposited_at' => $d->deposited_at?->toDateString(),
            'user_id' => $d->user_id,
            'user_name' => $d->user?->name,
            'method' => $d->method->value,
            'transaction_ref' => $d->transaction_ref,
            'amount' => round((float) $d->amount, 2),
        ]);

        return response()->json([
            'report' => 'DEPOSITS',
            'month_year' => $session->month_year,
            'rows' => $rows->values()->all(),
            'totals' => [
                'count' => $rows->count(),
                'cash' => round($rows->where('method', DepositMethod::CASH->value)->sum('amount'), 2),
                'online' => round($rows->where('method', DepositMethod::ONLINE_MFS->value)->sum('amount'), 2),
                'amount' => round($rows->sum('amount'), 2),
            ],
        ]);
    }
}
