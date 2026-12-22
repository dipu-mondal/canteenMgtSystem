<?php

namespace App\Http\Controllers\Api;

use App\Enums\BookingStatus;
use App\Enums\Role;
use App\Models\MealBooking;
use App\Models\Canteen;
use App\Models\Notice;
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
            'billing' => $this->billing->billingSummary($canteen),
            'notices' => $this->notices->visibleFor($user)->take(5)->values(),
            'ads' => $this->ads->activeFor($user),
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
