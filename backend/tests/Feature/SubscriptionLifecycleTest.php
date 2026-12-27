<?php

namespace Tests\Feature;

use App\Enums\AccountState;
use App\Enums\Role;
use App\Enums\SubscriptionStatus;
use App\Models\Canteen;
use App\Services\FixedCostService;
use App\Services\SubscriptionLifecycleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** BR-17 lifecycle phases, BR-19 online renewal, BR-20 cash renewal and overrides. */
class SubscriptionLifecycleTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function lifecycle(): SubscriptionLifecycleService
    {
        return app(SubscriptionLifecycleService::class);
    }

    /** The manager's subscription share, so the Org Admin's fund holds what a renewal pays. */
    private function fundWith(array $ctx, float $amount): void
    {
        app(FixedCostService::class)->add($ctx['session'], 'Subscription', $amount, null, true);
    }

    /** A canteen whose free year ended on 2026-01-01 00:00:00. */
    private function expiredCanteen(array $overrides = []): Canteen
    {
        return $this->makeCanteen(array_merge([
            'free_until' => Carbon::parse('2026-01-01 00:00:00'),
            'subscription_status' => SubscriptionStatus::FREE_WINDOW,
        ], $overrides));
    }

    public function test_the_first_free_year_is_phase_one(): void
    {
        $this->travelTo(Carbon::parse('2026-06-01 10:00:00'));

        $canteen = $this->makeCanteen(['free_until' => Carbon::parse('2026-12-31 23:59:59'), 'created_at' => Carbon::parse('2026-01-01')]);

        $banner = $this->lifecycle()->banner($canteen);

        $this->assertSame(SubscriptionStatus::FREE_WINDOW->value, $banner['subscription_status']);
        $this->assertSame(1, $banner['phase']);
        $this->assertFalse($banner['reports_blocked']);
        $this->assertFalse($banner['login_blocked']);
    }

    public function test_grace_restriction_and_suspension_follow_the_day_boundaries(): void
    {
        $canteen = $this->expiredCanteen();

        $expectations = [
            '2026-01-02 00:00:01' => [SubscriptionStatus::GRACE_PERIOD, false, false],
            '2026-01-07 23:59:59' => [SubscriptionStatus::GRACE_PERIOD, false, false],
            '2026-01-08 00:00:01' => [SubscriptionStatus::REPORT_RESTRICTED, true, false],
            '2026-01-14 23:59:59' => [SubscriptionStatus::REPORT_RESTRICTED, true, false],
            '2026-01-15 00:00:01' => [SubscriptionStatus::SUSPENDED, true, true],
        ];

        foreach ($expectations as $moment => [$status, $reportsBlocked, $loginBlocked]) {
            $this->travelTo(Carbon::parse($moment));
            $canteen->refresh();

            $banner = $this->lifecycle()->banner($canteen);

            $this->assertSame($status->value, $banner['subscription_status'], "Status wrong at {$moment}");
            $this->assertSame($reportsBlocked, $banner['reports_blocked'], "Report block wrong at {$moment}");
            $this->assertSame($loginBlocked, $banner['login_blocked'], "Login block wrong at {$moment}");
        }
    }

    public function test_grace_days_remaining_counts_down(): void
    {
        $canteen = $this->expiredCanteen();

        $this->travelTo(Carbon::parse('2026-01-02 00:00:01'));
        $this->assertSame(6, $this->lifecycle()->banner($canteen)['grace_days_remaining']);

        $this->travelTo(Carbon::parse('2026-01-07 12:00:00'));
        $this->assertSame(1, $this->lifecycle()->banner($canteen)['grace_days_remaining']);
    }

    public function test_daily_work_continues_while_only_reports_are_blocked(): void
    {
        $this->travelTo(Carbon::parse('2026-01-09 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => Carbon::parse('2026-01-01 00:00:00')])->save();

        $this->actingAsUser($ctx['manager']);

        $this->getJson('/api/reports/canteen')
            ->assertStatus(403)
            ->assertJson(['reports_blocked' => true, 'subscription_status' => 'REPORT_RESTRICTED']);

        // Bookings, deposits and bazar keep working in phase 3.
        $this->getJson('/api/manager/meals')->assertOk();
        $this->postJson('/api/manager/bazar', [
            'expense_date' => '2026-01-09',
            'bazar_item_id' => $this->bazarItem($ctx['canteen'], 'Vegetables')->id,
            'bazar_unit_id' => $this->bazarUnit($ctx['canteen'])->id,
            'quantity' => 3,
            'total_amount' => 450,
        ])->assertStatus(201);
    }

    public function test_reports_are_blocked_for_members_too(): void
    {
        $this->travelTo(Carbon::parse('2026-01-09 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => Carbon::parse('2026-01-01 00:00:00')])->save();

        $this->actingAsUser($ctx['member']);

        $this->getJson('/api/reports/me')->assertStatus(403);
        $this->getJson('/api/member/ledger')->assertOk();
    }

    public function test_login_is_blocked_while_suspended_and_shows_the_notice(): void
    {
        $this->travelTo(Carbon::parse('2026-01-16 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => Carbon::parse('2026-01-01 00:00:00')])->save();

        $this->postJson('/api/auth/login', [
            'login_id' => $ctx['member']->login_id,
            'password' => 'Password@123',
        ])->assertStatus(403)->assertJson([
            'subscription_status' => 'SUSPENDED',
            'redirect' => '/suspended',
        ]);

        // Even an already issued token cannot reach a module API.
        $this->actingAsUser($ctx['member']);
        $this->getJson('/api/member/ledger')
            ->assertStatus(403)
            ->assertJson(['subscription_status' => 'SUSPENDED', 'redirect' => '/suspended']);

        // The super admin keeps full access to the platform module.
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);
        $this->actingAsUser($superAdmin);
        $this->getJson('/api/super-admin/canteens')->assertOk();
    }

    public function test_online_renewal_lifts_the_restriction_immediately(): void
    {
        $this->travelTo(Carbon::parse('2026-01-09 10:00:00'));

        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => Carbon::parse('2026-01-01 00:00:00')])->save();

        $this->actingAsUser($ctx['admin']);

        $this->getJson('/api/reports/canteen')->assertStatus(403);

        $this->fundWith($ctx, 5000);
        $paid = $this->postJson('/api/admin/billing/pay', [
            'amount' => 5000,
            'months' => 12,
            'transaction_ref' => 'BKASH-9911',
        ])->assertStatus(201);

        $this->assertSame(5000.0, (float) $paid->json('billing.paid_amount'));
        $this->assertNotNull($paid->json('billing.last_paid_at'));
        $this->assertSame(SubscriptionStatus::ACTIVE->value, $paid->json('subscription.subscription_status'));

        $ctx['canteen']->refresh();
        $this->assertSame('2027-01-09 10:00:00', $ctx['canteen']->subscription_expires_at->format('Y-m-d H:i:s'));

        $this->getJson('/api/reports/canteen')->assertOk();
        $this->getJson('/api/admin/billing')->assertOk();
    }

    public function test_online_renewal_extends_from_the_existing_expiry_not_from_today(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill([
            'free_until' => Carbon::parse('2026-01-01 00:00:00'),
            'subscription_expires_at' => Carbon::parse('2026-06-01 00:00:00'),
            'subscription_status' => SubscriptionStatus::ACTIVE,
        ])->save();

        $this->travelTo(Carbon::parse('2026-03-01 10:00:00'));
        $this->actingAsUser($ctx['admin']);
        $this->fundWith($ctx, 1200);

        $this->postJson('/api/admin/billing/pay', ['amount' => 1200, 'months' => 2])->assertStatus(201);

        $ctx['canteen']->refresh();
        $this->assertSame('2026-08-01 00:00:00', $ctx['canteen']->subscription_expires_at->format('Y-m-d H:i:s'));
    }

    public function test_cash_payment_recorded_by_the_super_admin_updates_platform_revenue(): void
    {
        $this->travelTo(Carbon::parse('2026-01-09 10:00:00'));

        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => Carbon::parse('2026-01-01 00:00:00')])->save();

        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);
        $this->actingAsUser($superAdmin);

        $this->postJson('/api/super-admin/canteens/'.$ctx['canteen']->id.'/subscription-payments', [
            'amount' => 2400,
            'months' => 6,
            'transaction_ref' => 'CASH-REC-01',
        ])->assertStatus(201);

        $revenue = $this->getJson('/api/super-admin/revenue')->assertOk();
        $this->assertSame(2400.0, (float) $revenue->json('revenue.total_revenue'));
        $this->assertSame(2400.0, (float) $revenue->json('revenue.cash_total'));
        $this->assertSame(1, $revenue->json('revenue.payment_count'));
        $this->assertSame($ctx['canteen']->name, $revenue->json('revenue.by_canteen.0.canteen_name'));

        // The tenant is unblocked and its billing panel shows the payment.
        $this->actingAsUser($ctx['admin']);
        $billing = $this->getJson('/api/admin/billing')->assertOk();
        $this->assertSame(2400.0, (float) $billing->json('billing.paid_amount'));
        $this->assertNotNull($billing->json('billing.expires_at'));
        $this->getJson('/api/reports/canteen')->assertOk();
    }

    public function test_super_admin_override_can_block_and_restore_a_tenant(): void
    {
        $ctx = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $this->actingAsUser($superAdmin);
        $this->patchJson('/api/super-admin/canteens/'.$ctx['canteen']->id.'/lifecycle', [
            'account_state' => AccountState::BLOCKED->value,
        ])->assertOk();

        $this->actingAsUser($ctx['admin']);
        $this->getJson('/api/admin/users')
            ->assertStatus(403)
            ->assertJson(['subscription_status' => 'SUSPENDED']);

        $this->postJson('/api/auth/login', [
            'login_id' => $ctx['admin']->login_id,
            'password' => 'Password@123',
        ])->assertStatus(403);

        $this->actingAsUser($superAdmin);
        $this->patchJson('/api/super-admin/canteens/'.$ctx['canteen']->id.'/lifecycle', [
            'account_state' => AccountState::ACTIVE->value,
            'subscription_expires_at' => Carbon::now()->addMonths(3)->toDateTimeString(),
        ])->assertOk();

        $this->actingAsUser($ctx['admin']);
        $this->getJson('/api/admin/users')->assertOk();
    }

    public function test_a_disabled_account_cannot_use_any_api(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['account_state' => AccountState::DISABLED])->save();

        $this->postJson('/api/auth/login', [
            'login_id' => $ctx['member']->login_id,
            'password' => 'Password@123',
        ])->assertStatus(403)->assertJson(['account_state' => 'DISABLED']);

        $this->actingAsUser($ctx['member']);
        $this->getJson('/api/member/ledger')->assertStatus(403)->assertJson(['account_state' => 'DISABLED']);
    }

    public function test_the_nightly_command_persists_the_phase_change(): void
    {
        $canteen = $this->expiredCanteen();
        $this->assertSame(SubscriptionStatus::FREE_WINDOW->value, $canteen->subscription_status->value);

        $this->travelTo(Carbon::parse('2026-01-16 00:10:00'));

        $this->artisan('subscriptions:evaluate')->assertSuccessful();

        $canteen->refresh();
        $this->assertSame(SubscriptionStatus::SUSPENDED->value, $canteen->subscription_status->value);
    }

    public function test_an_account_without_a_coverage_date_gets_a_free_year_from_creation(): void
    {
        $created = Carbon::parse('2026-03-01 08:00:00');
        $canteen = $this->makeCanteen(['free_until' => null]);
        $canteen->forceFill(['created_at' => $created])->save();
        $canteen->refresh();

        $this->travelTo(Carbon::parse('2026-09-01 08:00:00'));
        $this->assertSame(SubscriptionStatus::FREE_WINDOW->value, $this->lifecycle()->resolve($canteen)->value);

        $this->travelTo(Carbon::parse('2027-03-05 08:00:00'));
        $this->assertSame(SubscriptionStatus::GRACE_PERIOD->value, $this->lifecycle()->resolve($canteen)->value);
    }
}
