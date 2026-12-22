<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Enums\SubscriptionStatus;
use App\Models\Canteen;
use App\Models\CanteenSession;
use App\Models\SessionMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** BR-01 mandatory setup, BR-02 monthly session + roster, BR-10 membership changes. */
class AdminModuleTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    public function test_setup_records_profile_slots_prices_and_cutoffs_and_opens_the_first_session(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $canteen = $this->makeCanteen(['setup_completed' => false, 'name' => 'Untitled']);
        $admin = $this->makeUser($canteen, Role::ORG_ADMIN);

        $this->actingAsUser($admin);
        $this->putJson('/api/admin/setup', [
            'name' => 'Green Valley Canteen',
            'address' => '12 Station Road',
            'phone' => '+8801700000000',
            'breakfast_enabled' => true,
            'lunch_enabled' => true,
            'dinner_enabled' => false,
            'month_year' => '2026-06',
            'breakfast_rate' => 30,
            'lunch_rate' => 60,
            'dinner_rate' => 55,
            'cutoffs_json' => [
                'breakfast' => ['time' => '22:00', 'offset_days' => -1],
                'lunch' => ['time' => '09:00', 'offset_days' => 0],
                'dinner' => ['time' => '15:00', 'offset_days' => 0],
            ],
        ])->assertOk();

        $canteen->refresh();
        $this->assertTrue($canteen->setup_completed);
        $this->assertSame('Green Valley Canteen', $canteen->name);
        $this->assertFalse($canteen->dinner_enabled);

        $session = CanteenSession::query()->where('canteen_id', $canteen->id)->firstOrFail();
        $this->assertSame('2026-06', $session->month_year);
        $this->assertSame(30.0, $session->breakfast_rate);
        $this->assertSame(60.0, $session->lunch_rate);
        $this->assertSame('09:00', $session->cutoffs_json['lunch']['time']);

        // BR-01: the flag unlocks the rest of the module and survives a reload.
        $this->getJson('/api/admin/users')->assertOk();
        $this->assertTrue($this->getJson('/api/auth/me')->json('setup_completed'));
    }

    public function test_the_admin_registers_the_roster_and_only_one_manager_is_designated(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $first = $this->postJson('/api/admin/users', ['name' => 'Manager One', 'role' => 'MANAGER'])->assertStatus(201);
        $second = $this->postJson('/api/admin/users', ['name' => 'Manager Two', 'role' => 'MANAGER'])->assertStatus(201);

        // BR-02: one manager per session, so a second manager does not take it over.
        $this->assertSame($ctx['manager']->id, $ctx['session']->fresh()->manager_user_id);
        $this->assertNotSame($first->json('user.id'), $ctx['session']->fresh()->manager_user_id);

        $this->patchJson('/api/admin/sessions/'.$ctx['session']->id, ['manager_user_id' => $second->json('user.id')])
            ->assertOk();
        $this->assertSame($second->json('user.id'), $ctx['session']->fresh()->manager_user_id);

        // A user from another organization can never be designated here.
        $other = $this->makeLiveCanteen();
        $this->patchJson('/api/admin/sessions/'.$ctx['session']->id, ['manager_user_id' => $other['manager']->id])
            ->assertStatus(422);

        $roster = collect($this->getJson('/api/admin/users')->assertOk()->json('users'));
        $this->assertCount(6, $roster);
        $this->assertNotNull($roster->firstWhere('id', $second->json('user.id'))['session_membership']);
    }

    public function test_an_admin_cannot_mint_privileged_accounts(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $this->postJson('/api/admin/users', ['name' => 'Shadow admin', 'role' => 'ORG_ADMIN'])->assertStatus(422);
        $this->postJson('/api/admin/users', ['name' => 'Shadow super', 'role' => 'SUPER_ADMIN'])->assertStatus(422);

        $this->assertSame(4, User::query()->where('canteen_id', $ctx['canteen']->id)->count());
    }

    public function test_removing_a_member_mid_month_redistributes_the_fixed_costs(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['manager']);

        $this->postJson('/api/fixed-costs', ['title' => 'Cook', 'monthly_amount' => 3000])->assertStatus(201);

        // Three people share 3000 for the whole month at first.
        $this->actingAsUser($ctx['member']);
        $this->assertSame(1000.0, (float) $this->getJson('/api/member/ledger')->json('statement.fixed_cost_share'));

        // BR-10: the member leaves on the 16th, so the remaining two carry the rest.
        $this->travelTo(Carbon::parse('2026-06-16 08:00:00'));
        $this->actingAsUser($ctx['admin']);
        $this->patchJson('/api/admin/users/'.$ctx['member']->id, ['status' => 'INACTIVE'])->assertOk();

        $membership = SessionMember::query()
            ->where('session_id', $ctx['session']->id)
            ->where('user_id', $ctx['member']->id)
            ->firstOrFail();
        $this->assertFalse($membership->is_active);
        $this->assertSame('2026-06-16', $membership->left_on->toDateString());

        // The removed member keeps the 16 days already served, the others pick up the rest.
        $ledger = $this->ledger();
        $removed = $ledger->memberStatement($ctx['session'], $ctx['member']->fresh());
        $staying = $ledger->memberStatement($ctx['session'], $ctx['manager']->fresh());

        $this->assertSame(533.33, $removed['fixed_cost_share']);
        $this->assertSame(1233.33, $staying['fixed_cost_share']);
        $this->assertEqualsWithDelta(
            3000.0,
            $removed['fixed_cost_share'] + $staying['fixed_cost_share'] + $ledger->memberStatement($ctx['session'], $ctx['other']->fresh())['fixed_cost_share'],
            0.02
        );

        // An inactive member cannot sign in any more.
        $this->postJson('/api/auth/login', [
            'login_id' => $ctx['member']->login_id,
            'password' => 'Password@123',
        ])->assertStatus(403);
    }

    public function test_a_new_organization_starts_in_the_free_window_with_no_revenue(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);
        $this->actingAsUser($superAdmin);

        $created = $this->postJson('/api/super-admin/canteens', [
            'name' => 'Brand New Canteen',
            'admin_login_id' => 'newowner',
            'admin_password' => 'Owner@12345',
            'address' => '5 New Street',
        ])->assertStatus(201);

        $canteen = Canteen::query()->findOrFail($created->json('canteen.id'));
        $this->assertSame(SubscriptionStatus::FREE_WINDOW, $canteen->subscription_status);
        $this->assertFalse($canteen->setup_completed);
        $this->assertSame('2027-06-05', $canteen->free_until->toDateString());

        $this->assertSame(0.0, (float) $this->getJson('/api/super-admin/revenue')->json('revenue.total_revenue'));

        // BR-01 / BR-24: the new owner lands on the setup screen, not the dashboard.
        $login = $this->postJson('/api/auth/login', [
            'login_id' => 'newowner',
            'password' => 'Owner@12345',
        ])->assertOk();

        $this->assertSame('/admin/setup', $login->json('dashboard'));
        $this->assertSame(['ORG_ADMIN'], $login->json('allowed_modules'));
    }

    public function test_the_super_admin_door_refuses_an_email_login_id_and_asks_for_no_admin_name(): void
    {
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);
        $this->actingAsUser($superAdmin);

        // an email address is never a login id, whatever door opens the account
        foreach (['owner@example.test', 'owner@01', 'owner#01'] as $refused) {
            $this->postJson('/api/super-admin/canteens', [
                'name' => 'Refused Canteen',
                'admin_login_id' => $refused,
                'admin_password' => 'Owner@12345',
            ])->assertStatus(422)->assertJsonValidationErrors('admin_login_id');
        }

        $created = $this->postJson('/api/super-admin/canteens', [
            'name' => 'Brand New Canteen',
            'admin_login_id' => 'newowner',
            'admin_password' => 'Owner@12345',
        ])->assertStatus(201);

        $admin = Canteen::query()->findOrFail($created->json('canteen.id'))->orgAdmin();
        $this->assertSame('newowner', $admin->name, 'with no admin name asked for, the login id names the account');
    }

    public function test_the_super_admin_dashboard_counts_every_organization(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $a = $this->makeLiveCanteen();
        $b = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $dashboard = $this->actingAsUser($superAdmin)->getJson('/api/dashboard')->assertOk();

        $this->assertSame(2, (int) $dashboard->json('stats.organizations'));
        $this->assertSame(2, (int) $dashboard->json('stats.active'));
        $this->assertSame(0.0, (float) $dashboard->json('stats.platform_revenue'));
        $this->assertSame(['SUPER_ADMIN'], $dashboard->json('allowed_modules'));

        // BR-16: no member-level rows leak into the platform aggregate.
        $this->assertArrayNotHasKey('statement', $dashboard->json());
        $this->assertArrayNotHasKey('bookings', $dashboard->json());
        $this->assertNotNull($a['canteen']->fresh());
        $this->assertNotNull($b['canteen']->fresh());
    }
}
