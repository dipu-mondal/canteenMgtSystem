<?php

namespace App\Http\Controllers\Api;

use App\Enums\BookingStatus;
use App\Enums\Role;
use App\Models\BazarCategory;
use App\Models\BazarItem;
use App\Models\BazarUnit;
use App\Models\Canteen;
use App\Models\MealBooking;
use App\Models\StaffMember;
use App\Models\User;
use App\Services\AdService;
use App\Services\LedgerService;
use App\Services\NoticeService;
use App\Services\SessionPayloadService;
use App\Services\SubscriptionBillingService;
use App\Services\SubscriptionLifecycleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/** BR-23 routing table + BR-24 responsive dashboard payloads. */
class DashboardController extends ApiController
{
    public function __construct(
        private readonly SessionPayloadService $payload,
        private readonly LedgerService $ledger,
        private readonly AdService $ads,
        private readonly NoticeService $notices,
        private readonly SubscriptionBillingService $billing,
        private readonly SubscriptionLifecycleService $lifecycle,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $payload = match ($user->role) {
            Role::SUPER_ADMIN => $this->superAdmin($user),
            Role::ORG_ADMIN => $this->orgAdmin($user),
            Role::MANAGER => $this->manager($user),
            Role::MEMBER => $this->member($user),
        };

        return response()->json($this->payload->for($user) + $payload);
    }

    private function superAdmin(User $user): array
    {
        $canteens = Canteen::query()->get();
        $revenue = $this->billing->platformRevenue();

        return [
            'dashboard' => '/super-admin/dashboard',
            'stats' => [
                'organizations' => $canteens->count(),
                'active' => $canteens->filter(fn (Canteen $m) => ! $this->lifecycle->resolve($m)->blocksLogin())->count(),
                'grace' => $canteens->filter(fn (Canteen $m) => $this->lifecycle->resolve($m)->value === 'GRACE_PERIOD')->count(),
                'restricted' => $canteens->filter(fn (Canteen $m) => $this->lifecycle->resolve($m)->blocksReports() && ! $this->lifecycle->resolve($m)->blocksLogin())->count(),
                'suspended' => $canteens->filter(fn (Canteen $m) => $this->lifecycle->resolve($m)->blocksLogin())->count(),
                'platform_revenue' => $revenue['total_revenue'],
            ],
            'notices' => $this->notices->visibleFor($user)->take(5)->values(),
            'ads' => $this->ads->activeFor($user),
        ];
    }

    private function orgAdmin(User $user): array
    {
        $canteen = $user->canteen;

        if ($canteen === null) {
            abort(403, 'This account has no organization attached.');
        }

        $summary = null;
        $session = $canteen->sessions()->orderByDesc('month_year')->first();

        if ($session !== null) {
            $summary = $this->ledger->sessionSummary($session);
            unset($summary['members']);
        }

        return [
            'dashboard' => $user->dashboardPath(),
            'stats' => [
                'members' => $canteen->users()->where('role', Role::MEMBER->value)->count(),
                'managers' => $canteen->users()->where('role', Role::MANAGER->value)->count(),
                'session' => $summary,
            ],
            'overview' => $this->overview($canteen),
            'billing' => $this->billing->billingSummary($canteen),
            'notices' => $this->notices->visibleFor($user)->take(5)->values(),
            'ads' => $this->ads->activeFor($user),
        ];
    }

    /**
     * The canteen at a glance for the Org Admin's Overview: the roster (members and the manager)
     * by status, who manages it and for how long, the staff by status, and the bazar lists.
     */
    private function overview(Canteen $canteen): array
    {
        $roster = $canteen->users()
            ->whereIn('role', [Role::MEMBER->value, Role::MANAGER->value])
            ->get(['id', 'name', 'role', 'status', 'role_started_on', 'role_ends_on']);
        $manager = $roster->first(fn (User $member) => $member->role === Role::MANAGER);
        $staff = StaffMember::query()->where('canteen_id', $canteen->id)->get(['status', 'job', 'job_title']);
        $count = fn (string $model) => $model::query()->where('canteen_id', $canteen->id)->count();

        return [
            'members' => [
                'active' => $roster->where('status', 'ACTIVE')->count(),
                'inactive' => $roster->where('status', '!=', 'ACTIVE')->count(),
            ],
            'manager' => $manager === null ? null : [
                'name' => $manager->name,
                'since' => $manager->role_started_on?->toDateString(),
                'until' => $manager->role_ends_on?->toDateString(),
            ],
            'staff' => [
                'active' => $staff->where('status', 'ACTIVE')->count(),
                'inactive' => $staff->where('status', '!=', 'ACTIVE')->count(),
                'jobs' => $this->staffJobs($staff->where('status', 'ACTIVE')),
            ],
            'bazar' => [
                'items' => $count(BazarItem::class),
                'categories' => $count(BazarCategory::class),
                'units' => $count(BazarUnit::class),
                'by_category' => $this->itemsByCategory($canteen),
            ],
            'subscription' => $this->subscriptionPeriod($canteen),
        ];
    }

    /**
     * The active staff by job, in the order the staff form lists the jobs; an Other job counts
     * under its own name, after the named jobs.
     *
     * @param  Collection<int, StaffMember>  $active
     * @return list<array{label: string, count: int}>
     */
    private function staffJobs(Collection $active): array
    {
        $order = array_flip(array_keys(StaffMember::JOBS));

        return $active
            ->sortBy(fn (StaffMember $member) => $order[$member->job] ?? count($order))
            ->groupBy(fn (StaffMember $member) => $member->jobLabel())
            ->map(fn (Collection $group, string $label) => ['label' => $label, 'count' => $group->count()])
            ->values()
            ->all();
    }

    /**
     * The bazar items by category, the fullest first and the uncategorised last.
     *
     * @return list<array{label: string, count: int}>
     */
    private function itemsByCategory(Canteen $canteen): array
    {
        $items = BazarItem::query()->where('canteen_id', $canteen->id)->with('category:id,name')->get();
        $named = $items->whereNotNull('bazar_category_id')
            ->groupBy(fn (BazarItem $item) => $item->category?->name ?? 'No category')
            ->map(fn (Collection $group, string $label) => ['label' => $label, 'count' => $group->count()])
            ->sortBy([['count', 'desc'], ['label', 'asc']])
            ->values();
        $loose = $items->whereNull('bazar_category_id')->count();

        return $loose > 0 ? $named->push(['label' => 'No category', 'count' => $loose])->all() : $named->all();
    }

    /**
     * The period the canteen is covered for now: a paid period (its latest payment's) once it pays,
     * otherwise the free year that ends on free_until.
     *
     * @return array{starts_on: ?string, ends_on: ?string}
     */
    private function subscriptionPeriod(Canteen $canteen): array
    {
        if ($canteen->subscription_expires_at !== null) {
            $latest = $canteen->subscriptionPayments()->orderByDesc('period_end')->first();

            return [
                'starts_on' => $latest?->period_start?->toDateString(),
                'ends_on' => $canteen->subscription_expires_at->toDateString(),
            ];
        }

        return [
            'starts_on' => $canteen->free_until?->copy()->subYear()->toDateString(),
            'ends_on' => $canteen->free_until?->toDateString(),
        ];
    }

    private function manager(User $user): array
    {
        $session = $this->currentSession($user);
        $today = Carbon::now()->toDateString();

        $todayBookings = $session->bookings()->whereDate('meal_date', $today)->get();

        return [
            'dashboard' => '/manager/dashboard',
            'stats' => [
                'month_year' => $session->month_year,
                'pending_today' => $todayBookings->where('status', BookingStatus::PENDING)->count(),
                'accepted_today' => $todayBookings->where('status', BookingStatus::ACCEPTED)->count(),
                'headcount' => $todayBookings
                    ->where('status', '!=', BookingStatus::CANCELLED->value)
                    ->sum(fn (MealBooking $b) => $b->totalQty()),
                'cash_in_hand' => $this->ledger->managerCashInHand($session)['cash_in_hand'],
            ],
            'notices' => $this->notices->visibleFor($user)->take(5)->values(),
            'ads' => $this->ads->activeFor($user),
        ];
    }

    private function member(User $user): array
    {
        $session = $this->currentSession($user);
        $statement = $this->ledger->memberStatement($session, $user);

        return [
            'dashboard' => '/member/dashboard',
            'stats' => [
                'month_year' => $session->month_year,
                'statement' => $statement,
                'today_payable' => $this->ledger->dailyPayable($session, $user, Carbon::now()),
            ],
            'notices' => $this->notices->visibleFor($user)->take(5)->values(),
            'ads' => $this->ads->activeFor($user),
        ];
    }
}
