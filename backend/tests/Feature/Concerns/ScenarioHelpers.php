<?php

namespace Tests\Feature\Concerns;

use App\Enums\AccountState;
use App\Enums\Role;
use App\Enums\SubscriptionStatus;
use App\Models\BazarItem;
use App\Models\BazarUnit;
use App\Models\Canteen;
use App\Models\CanteenSession;
use App\Models\SessionMember;
use App\Models\User;
use App\Services\FixedCostService;
use App\Services\LedgerService;
use App\Services\MealSlotDefaults;
use App\Services\TenantService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;

trait ScenarioHelpers
{
    protected int $loginCounter = 0;

    protected function makeCanteen(array $overrides = []): Canteen
    {
        return Canteen::query()->create(array_merge([
            'name' => 'Test Canteen',
            'address' => '1 Test Road',
            'phone' => '+8801000000000',
            'setup_completed' => true,
            'breakfast_enabled' => true,
            'lunch_enabled' => true,
            'dinner_enabled' => true,
            'free_until' => Carbon::now()->addYear(),
            'subscription_status' => SubscriptionStatus::FREE_WINDOW,
            'account_state' => AccountState::ACTIVE,
        ], $overrides));
    }

    protected function makeUser(?Canteen $canteen, Role $role, array $overrides = []): User
    {
        $this->loginCounter++;

        return User::query()->create(array_merge([
            'canteen_id' => $canteen?->id,
            'name' => strtolower($role->value).' user '.$this->loginCounter,
            'login_id' => strtolower($role->value).$this->loginCounter,
            'email' => strtolower($role->value).$this->loginCounter.'@test.local',
            'phone' => '+88019990000'.$this->loginCounter,
            'password' => Hash::make('Password@123'),
            'role' => $role,
            'status' => 'ACTIVE',
            // a ready account has saved Account Settings; tests of that gate pass null here
            'profile_completed_at' => Carbon::now(),
        ], $overrides));
    }

    protected function makeSession(Canteen $canteen, array $overrides = []): CanteenSession
    {
        return app(TenantService::class)->openSession($canteen, array_merge([
            'month_year' => Carbon::now()->format('Y-m'),
            'breakfast_rate' => 40,
            'lunch_rate' => 70,
            'dinner_rate' => 65,
            'cutoffs_json' => app(MealSlotDefaults::class)->cutoffs(),
        ], $overrides));
    }

    protected function join(CanteenSession $session, User $user, ?Carbon $on = null): SessionMember
    {
        return app(FixedCostService::class)->registerMember($session, $user, $on ?? $session->monthStart());
    }

    /** Bazar Management: one item on the canteen's bazar item list, ready for the manager to pick. */
    protected function bazarItem(Canteen $canteen, string $name = 'Rice'): BazarItem
    {
        return BazarItem::query()->create(['canteen_id' => $canteen->id, 'name' => $name]);
    }

    /** Bazar Management: one measurement unit on the canteen's unit list. */
    protected function bazarUnit(Canteen $canteen, string $name = 'kg'): BazarUnit
    {
        return BazarUnit::query()->create(['canteen_id' => $canteen->id, 'name' => $name]);
    }

    /** A canteen with an admin, a manager, two members and an open session of the current month. */
    protected function makeLiveCanteen(): array
    {
        $canteen = $this->makeCanteen();
        $admin = $this->makeUser($canteen, Role::ORG_ADMIN);
        $manager = $this->makeUser($canteen, Role::MANAGER);
        $member = $this->makeUser($canteen, Role::MEMBER);
        $other = $this->makeUser($canteen, Role::MEMBER);

        $session = $this->makeSession($canteen);
        $session->forceFill(['manager_user_id' => $manager->id])->save();

        foreach ([$manager, $member, $other] as $user) {
            $this->join($session, $user);
        }

        return compact('canteen', 'admin', 'manager', 'member', 'other', 'session');
    }

    /**
     * Laravel's request guard keeps the first resolved user for the lifetime of the
     * test application, so a second actor must reset the guards before acting.
     */
    protected function authAs(string $token): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($token);
    }

    protected function apiLogin(User $user, ?string $password = null): string
    {
        $token = $this->postJson('/api/auth/login', [
            'login_id' => $user->login_id,
            'password' => $password ?? 'Password@123',
        ])->assertOk()->json('token');

        $this->app['auth']->forgetGuards();

        return $token;
    }

    protected function actingAsUser(User $user): static
    {
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($user->fresh(), ['*']);

        return $this;
    }

    protected function ledger(): LedgerService
    {
        return app(LedgerService::class);
    }

    /**
     * The one checker: stored state must agree with its own history and nothing may be
     * counted twice. Called at the end of every financial test.
     */
    protected function assertLedgerInvariants(CanteenSession $session): void
    {
        $ledger = app(LedgerService::class);
        $summary = $ledger->sessionSummary($session);

        $roster = $session->sessionMembers()->pluck('user_id');
        $this->assertSame($roster->count(), $roster->unique()->count(), 'A member appears twice on the session roster.');

        $rawMeals = 0.0;

        foreach ($session->bookings()->with('session')->get() as $booking) {
            if ($booking->status->value === 'CANCELLED') {
                continue;
            }

            $rawMeals += $booking->mealCost();
        }

        $this->assertSame(round($rawMeals, 2), round($summary['total_meal_cost'], 2), 'Session meal cost double counts or misses a booking.');
        $this->assertSame(
            round((float) $session->deposits()->sum('amount'), 2),
            round($summary['total_deposits'], 2),
            'Session deposits do not add up to the deposit rows.'
        );
        $this->assertSame(
            round($summary['total_meal_cost'] + $summary['total_fixed_cost_share'] - $summary['total_carry_over_credit'], 2),
            round($summary['total_payable'], 2),
            'Total payable is not meal cost + fixed share - carry over.'
        );

        $cash = $ledger->managerCashInHand($session);
        $this->assertSame(
            round($cash['opening_cash'] + $cash['cash_deposits'] - $cash['total_bazar_expenses'], 2),
            round($cash['cash_in_hand'], 2),
            'Cash in hand does not reconcile with cash deposits and bazar.'
        );

        $days = $session->daysInSession();
        $coveredDays = 0;

        for ($i = 0; $i < $days; $i++) {
            if ($ledger->activeMemberCountOn($session, $session->monthStart()->copy()->addDays($i)) > 0) {
                $coveredDays++;
            }
        }

        $expectedFixed = round($session->totalMonthlyFixedCosts() * $coveredDays / $days, 2);

        $this->assertEqualsWithDelta(
            $expectedFixed,
            round($summary['total_fixed_cost_share'], 2),
            max(0.02, $summary['member_count'] * 0.005 + 0.005),
            'Fixed cost shares of all members do not redistribute the canteen total.'
        );

        foreach ($summary['members'] as $statement) {
            $this->assertSame(
                round($statement['opening_balance'] + $statement['total_deposits'] - $statement['total_payable'], 2),
                round($statement['net_balance'], 2),
                'Net balance is not opening + deposits - payable.'
            );
        }
    }
}
