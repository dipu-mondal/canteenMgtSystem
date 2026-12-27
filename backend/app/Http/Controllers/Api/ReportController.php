<?php

namespace App\Http\Controllers\Api;

use App\Enums\BookingStatus;
use App\Enums\DepositMethod;
use App\Enums\PaymentMethod;
use App\Enums\Role;
use App\Models\BazarExpense;
use App\Models\CanteenSession;
use App\Models\FixedCost;
use App\Models\MemberDeposit;
use App\Models\RoleTerm;
use App\Models\StaffMember;
use App\Models\SubscriptionPayment;
use App\Models\User;
use App\Services\LedgerService;
use App\Services\SubscriptionLifecycleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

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
            // the Staff Tenure report picks one staff member; only the org admin keeps the staff
            'staff' => $request->user()->role === Role::ORG_ADMIN
                ? StaffMember::query()->where('canteen_id', $canteenId)->orderBy('first_name')->orderBy('last_name')->get()
                    ->map(fn (StaffMember $s) => [
                        'id' => $s->id,
                        'name' => trim($s->first_name.' '.$s->last_name),
                        'job_label' => $s->jobLabel(),
                        'status' => $s->status,
                    ])->all()
                : [],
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

    /** The From and To days every period report is built on, both required, To not before From. */
    private function period(Request $request, array $extra = []): array
    {
        return $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            ...$extra,
        ]);
    }

    /** Days of [start, end] that fall inside [from, to], counting both ends; 0 when they miss. */
    private function overlapDays(Carbon $start, ?Carbon $end, Carbon $from, Carbon $to): int
    {
        $first = $start->greaterThan($from) ? $start : $from;
        $last = $end === null || $end->greaterThan($to) ? $to : $end;

        return $last->lessThan($first) ? 0 : (int) $first->diffInDays($last) + 1;
    }

    /**
     * Transaction history: every money movement of the canteen between two days, oldest first —
     * member deposits in, bazar expenses, fixed costs and subscription payments out. The fixed
     * costs set aside as the subscription share stay out: the payment to the software company is
     * that money leaving, and counting both would count it twice.
     */
    public function transactions(Request $request): JsonResponse
    {
        $data = $this->period($request, ['type' => ['nullable', 'in:ALL,DEPOSIT,BAZAR,FIXED_COST,SUBSCRIPTION']]);
        $canteenId = $this->canteenId($request->user());
        $type = $data['type'] ?? 'ALL';
        $want = fn (string $kind) => $type === 'ALL' || $type === $kind;
        $inCanteen = fn ($query) => $query->where('canteen_id', $canteenId);
        $rows = collect();

        if ($want('DEPOSIT')) {
            $rows = $rows->concat(MemberDeposit::query()->with('user')->whereHas('session', $inCanteen)
                ->whereDate('deposited_at', '>=', $data['from'])->whereDate('deposited_at', '<=', $data['to'])->get()
                ->map(fn (MemberDeposit $d) => [
                    'key' => 'D'.$d->id,
                    'date' => $d->deposited_at?->toDateString(),
                    'type' => 'DEPOSIT',
                    'description' => 'Deposit by '.($d->user?->name ?? 'a member'),
                    'method' => $d->method === DepositMethod::CASH ? 'Cash' : 'Online',
                    'reference' => $d->transaction_ref,
                    'in' => round((float) $d->amount, 2),
                    'out' => 0.0,
                ]));
        }

        if ($want('BAZAR')) {
            $rows = $rows->concat(BazarExpense::query()->with('recorder')->whereHas('session', $inCanteen)
                ->whereDate('expense_date', '>=', $data['from'])->whereDate('expense_date', '<=', $data['to'])->get()
                ->map(fn (BazarExpense $e) => [
                    'key' => 'B'.$e->id,
                    'date' => $e->expense_date?->toDateString(),
                    'type' => 'BAZAR',
                    'description' => 'Bazar: '.$e->items_summary,
                    'method' => 'Cash',
                    'reference' => $e->recorder?->name,
                    'in' => 0.0,
                    'out' => round((float) $e->total_amount, 2),
                ]));
        }

        if ($want('FIXED_COST')) {
            $rows = $rows->concat(FixedCost::query()->with('session')->whereHas('session', $inCanteen)
                ->where('is_subscription', false)->get()
                ->map(fn (FixedCost $c) => [
                    'key' => 'F'.$c->id,
                    // a cost with no start day of its own belongs to the first day of its month
                    'date' => ($c->effective_from ?? $c->session?->monthStart())?->toDateString(),
                    'type' => 'FIXED_COST',
                    'description' => 'Fixed cost: '.$c->title,
                    'method' => '—',
                    'reference' => $c->session?->month_year,
                    'in' => 0.0,
                    'out' => round((float) $c->monthly_amount, 2),
                ])
                ->filter(fn (array $row) => $row['date'] !== null && $row['date'] >= $data['from'] && $row['date'] <= $data['to']));
        }

        if ($want('SUBSCRIPTION')) {
            $rows = $rows->concat(SubscriptionPayment::query()->where('canteen_id', $canteenId)
                ->whereDate('paid_at', '>=', $data['from'])->whereDate('paid_at', '<=', $data['to'])->get()
                ->map(fn (SubscriptionPayment $p) => [
                    'key' => 'S'.$p->id,
                    'date' => $p->paid_at?->toDateString(),
                    'type' => 'SUBSCRIPTION',
                    'description' => 'Subscription payment to the software company',
                    'method' => $p->method === PaymentMethod::CASH ? 'Cash' : 'Online',
                    'reference' => $p->transaction_ref,
                    'in' => 0.0,
                    'out' => round((float) $p->amount, 2),
                ]));
        }

        $running = 0.0;
        $rows = $rows->sortBy([['date', 'asc'], ['key', 'asc']])->values()
            ->map(function (array $row) use (&$running) {
                $running = round($running + $row['in'] - $row['out'], 2);
                unset($row['key']);

                return $row + ['balance' => $running];
            });

        $in = round($rows->sum('in'), 2);
        $out = round($rows->sum('out'), 2);

        return response()->json([
            'report' => 'TRANSACTIONS',
            'from' => $data['from'],
            'to' => $data['to'],
            'rows' => $rows->all(),
            'totals' => ['count' => $rows->count(), 'in' => $in, 'out' => $out, 'net' => round($in - $out, 2)],
        ]);
    }

    /** Subscription payment history: each payment to the software company made between two days. */
    public function payments(Request $request): JsonResponse
    {
        $data = $this->period($request);

        $rows = SubscriptionPayment::query()
            ->where('canteen_id', $this->canteenId($request->user()))
            ->whereDate('paid_at', '>=', $data['from'])
            ->whereDate('paid_at', '<=', $data['to'])
            ->orderBy('paid_at')
            ->get()
            ->map(fn (SubscriptionPayment $p) => [
                'id' => $p->id,
                'paid_at' => $p->paid_at?->toDateString(),
                'method' => $p->method->value,
                'transaction_ref' => $p->transaction_ref,
                'period_start' => $p->period_start?->toDateString(),
                'period_end' => $p->period_end?->toDateString(),
                'amount' => round((float) $p->amount, 2),
            ]);

        return response()->json([
            'report' => 'PAYMENTS',
            'from' => $data['from'],
            'to' => $data['to'],
            'rows' => $rows->values()->all(),
            'totals' => [
                'count' => $rows->count(),
                'cash' => round($rows->where('method', PaymentMethod::CASH->value)->sum('amount'), 2),
                'online' => round($rows->where('method', PaymentMethod::ONLINE->value)->sum('amount'), 2),
                'amount' => round($rows->sum('amount'), 2),
            ],
        ]);
    }

    /**
     * Manager history: every manager term that ran at any time between two days, with the days of
     * the term inside the period, and a handover already set to start inside it.
     */
    public function managers(Request $request): JsonResponse
    {
        $data = $this->period($request);
        $canteenId = $this->canteenId($request->user());
        $from = Carbon::parse($data['from'])->startOfDay();
        $to = Carbon::parse($data['to'])->startOfDay();
        // a running term is counted up to today, never into days that have not come
        $today = Carbon::today();

        $rows = RoleTerm::query()->with('user')
            ->where('canteen_id', $canteenId)
            ->where('role', Role::MANAGER->value)
            ->whereDate('started_on', '<=', $data['to'])
            ->where(fn ($q) => $q->whereNull('ended_on')->orWhereDate('ended_on', '>=', $data['from']))
            ->orderBy('started_on')
            ->get()
            ->map(fn (RoleTerm $t) => [
                'user_id' => $t->user_id,
                'name' => $t->user?->name,
                'phone' => $t->user?->phone,
                'started_on' => $t->started_on->toDateString(),
                'ended_on' => $t->ended_on?->toDateString(),
                'planned_end_on' => $t->planned_end_on?->toDateString(),
                'status' => $t->ended_on === null ? 'CURRENT' : 'ENDED',
                'days_in_period' => $this->overlapDays($t->started_on, $t->ended_on ?? $today, $from, $to),
            ]);

        $scheduled = User::query()
            ->where('canteen_id', $canteenId)
            ->whereNotNull('scheduled_role_starts_on')
            ->whereDate('scheduled_role_starts_on', '>=', $data['from'])
            ->whereDate('scheduled_role_starts_on', '<=', $data['to'])
            ->get()
            ->map(fn (User $u) => [
                'user_id' => $u->id,
                'name' => $u->name,
                'phone' => $u->phone,
                'started_on' => $u->scheduled_role_starts_on->toDateString(),
                'ended_on' => null,
                'planned_end_on' => $u->scheduled_role_ends_on?->toDateString(),
                'status' => 'SCHEDULED',
                'days_in_period' => 0,
            ]);

        $rows = $rows->concat($scheduled)->values();

        return response()->json([
            'report' => 'MANAGERS',
            'from' => $data['from'],
            'to' => $data['to'],
            'rows' => $rows->all(),
            'totals' => [
                'managers' => $rows->where('status', '!=', 'SCHEDULED')->pluck('user_id')->unique()->count(),
                'terms' => $rows->where('status', '!=', 'SCHEDULED')->count(),
            ],
        ]);
    }

    /**
     * User addition and release: every manager or member account added between two days, and every
     * one released (switched off) between them, in date order.
     */
    public function rosterChanges(Request $request): JsonResponse
    {
        $data = $this->period($request, ['event' => ['nullable', 'in:ALL,ADDED,RELEASED']]);
        $canteenId = $this->canteenId($request->user());
        $event = $data['event'] ?? 'ALL';

        $base = fn () => User::query()
            ->where('canteen_id', $canteenId)
            ->whereIn('role', [Role::MANAGER->value, Role::MEMBER->value]);

        $row = fn (User $u, string $kind, string $date) => [
            'date' => $date,
            'event' => $kind,
            'user_id' => $u->id,
            'name' => $u->name,
            'login_id' => $u->login_id,
            'role' => $u->role->value,
            'phone' => $u->phone,
        ];

        $added = $event === 'RELEASED' ? collect() : $base()
            ->whereDate('created_at', '>=', $data['from'])->whereDate('created_at', '<=', $data['to'])->get()
            ->map(fn (User $u) => $row($u, 'ADDED', $u->created_at->toDateString()));

        $released = $event === 'ADDED' ? collect() : $base()
            ->whereNotNull('deactivated_on')
            ->whereDate('deactivated_on', '>=', $data['from'])->whereDate('deactivated_on', '<=', $data['to'])->get()
            ->map(fn (User $u) => $row($u, 'RELEASED', $u->deactivated_on->toDateString()));

        $rows = $added->concat($released)->sortBy([['date', 'asc'], ['event', 'asc'], ['name', 'asc']])->values();

        return response()->json([
            'report' => 'ROSTER_CHANGES',
            'from' => $data['from'],
            'to' => $data['to'],
            'rows' => $rows->all(),
            'totals' => [
                'added' => $added->count(),
                'released' => $released->count(),
                'net' => $added->count() - $released->count(),
            ],
        ]);
    }

    /**
     * Staff tenure: how long each staff member (or one picked staff member) has worked here — the
     * joining and leaving days, the whole tenure, and the days of it inside the period.
     */
    public function staffTenure(Request $request): JsonResponse
    {
        $data = $this->period($request, ['staff_id' => ['nullable', 'integer']]);
        $canteenId = $this->canteenId($request->user());
        $from = Carbon::parse($data['from'])->startOfDay();
        $to = Carbon::parse($data['to'])->startOfDay();
        $today = Carbon::today();

        $query = StaffMember::query()->where('canteen_id', $canteenId)->orderBy('joined_on');

        if (! empty($data['staff_id'])) {
            $query->where('id', $data['staff_id']);
        } else {
            // the whole staff: only those who worked here at some point in the period
            $query->whereDate('joined_on', '<=', $data['to'])
                ->where(fn ($q) => $q->whereNull('deactivated_on')->orWhereDate('deactivated_on', '>=', $data['from']));
        }

        $rows = $query->get()->map(function (StaffMember $s) use ($from, $to, $today) {
            $left = $s->status === 'INACTIVE' ? ($s->deactivated_on ?? $today) : null;
            $end = $left ?? $today;
            $span = $s->joined_on->diff($end);

            return [
                'id' => $s->id,
                'name' => trim($s->first_name.' '.$s->last_name),
                'job_label' => $s->jobLabel(),
                'phone' => $s->phone,
                'joined_on' => $s->joined_on->toDateString(),
                'left_on' => $left?->toDateString(),
                'status' => $s->status,
                'tenure' => ['years' => $span->y, 'months' => $span->m, 'days' => $span->d],
                'tenure_days' => $end->lessThan($s->joined_on) ? 0 : (int) $s->joined_on->diffInDays($end) + 1,
                'days_in_period' => $this->overlapDays($s->joined_on, $end, $from, $to),
                'monthly_salary' => $s->monthly_salary === null ? null : round((float) $s->monthly_salary, 2),
            ];
        });

        return response()->json([
            'report' => 'STAFF_TENURE',
            'from' => $data['from'],
            'to' => $data['to'],
            'rows' => $rows->values()->all(),
            'totals' => ['staff' => $rows->count(), 'days_in_period' => $rows->sum('days_in_period')],
        ]);
    }
}
