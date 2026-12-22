<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\FixedCost;
use App\Models\MealBooking;
use App\Models\CanteenSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** BR-24 single login portal, BR-25 first-login reset, BR-16 tenant isolation, BR-23 modules. */
class AuthAndAccessTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    public function test_every_role_signs_in_through_one_portal_with_a_login_id(): void
    {
        $canteen = $this->makeCanteen();

        $cases = [
            [$this->makeUser(null, Role::SUPER_ADMIN), ['SUPER_ADMIN'], '/super-admin/dashboard'],
            [$this->makeUser($canteen, Role::ORG_ADMIN), ['ORG_ADMIN'], '/admin/dashboard'],
            [$this->makeUser($canteen, Role::MANAGER), ['MANAGER', 'MEMBER'], '/manager/dashboard'],
            [$this->makeUser($canteen, Role::MEMBER), ['MEMBER'], '/member/dashboard'],
        ];

        foreach ($cases as [$user, $modules, $dashboard]) {
            $response = $this->postJson('/api/auth/login', [
                'login_id' => $user->login_id,
                'password' => 'Password@123',
            ]);

            $response->assertOk();
            $this->assertNotEmpty($response->json('token'));
            $this->assertSame($modules, $response->json('allowed_modules'));
            $this->assertSame($dashboard, $response->json('dashboard'));
            $this->assertSame($user->id, $response->json('user.id'));
        }
    }

    public function test_bad_credentials_are_rejected(): void
    {
        $canteen = $this->makeCanteen();
        $user = $this->makeUser($canteen, Role::MEMBER);

        $this->postJson('/api/auth/login', ['login_id' => $user->login_id, 'password' => 'wrong-pass'])
            ->assertStatus(422);

        $this->postJson('/api/auth/login', ['login_id' => 'ghost', 'password' => 'Password@123'])
            ->assertStatus(422);
    }

    public function test_temporary_credentials_lock_every_module_until_both_are_replaced(): void
    {
        $ctx = $this->makeLiveCanteen();

        // Real token auth, not a faked sanctum user, so the temp token is what drives the request.
        $adminToken = $this->postJson('/api/auth/login', [
            'login_id' => $ctx['admin']->login_id,
            'password' => 'Password@123',
        ])->assertOk()->json('token');

        $created = $this->withToken($adminToken)->postJson('/api/admin/users', ['name' => 'Temp Member', 'role' => 'MEMBER'])
            ->assertStatus(201);

        $tempLogin = $created->json('temporary_credentials.login_id');
        $tempPassword = $created->json('temporary_credentials.password');

        $this->assertNotEmpty($tempLogin);
        $this->assertNotEmpty($tempPassword);
        $this->assertTrue($created->json('user.must_change_credentials'));

        $login = $this->postJson('/api/auth/login', ['login_id' => $tempLogin, 'password' => $tempPassword])
            ->assertOk();

        $this->assertTrue($login->json('must_change_credentials'));
        $this->assertSame([], $login->json('allowed_modules'));
        $this->assertSame('/first-login-setup', $login->json('dashboard'));

        // BR-25: every module API stays locked while the temporary credentials are in use.
        $this->authAs($login->json('token'))->getJson('/api/member/ledger')->assertStatus(403);
        $this->authAs($login->json('token'))->getJson('/api/member/session')->assertStatus(403);

        // A weak password is refused.
        $this->authAs($login->json('token'))->postJson('/api/auth/complete-first-login', [
            'login_id' => 'freshmember',
            'password' => 'short',
        ])->assertStatus(422);

        $reset = $this->authAs($login->json('token'))->postJson('/api/auth/complete-first-login', [
            'login_id' => 'freshmember',
            'password' => 'Brand@New123',
        ])->assertOk();

        $this->assertFalse($reset->json('must_change_credentials'));
        $this->assertSame(['MEMBER'], $reset->json('allowed_modules'));

        // The reset never touches the acting account of somebody else.
        $this->assertSame($ctx['admin']->login_id, $ctx['admin']->fresh()->login_id);

        // The existing token stays valid, so the client simply reloads its modules.
        $this->authAs($login->json('token'))->getJson('/api/member/session')->assertOk();

        // The temporary password no longer works, the new login id does.
        $this->postJson('/api/auth/login', ['login_id' => $tempLogin, 'password' => $tempPassword])
            ->assertStatus(422);
        $this->postJson('/api/auth/login', ['login_id' => 'freshmember', 'password' => 'Brand@New123'])
            ->assertOk();
    }

    public function test_first_login_reset_refuses_a_login_id_already_in_use(): void
    {
        $ctx = $this->makeLiveCanteen();

        $adminToken = $this->postJson('/api/auth/login', [
            'login_id' => $ctx['admin']->login_id,
            'password' => 'Password@123',
        ])->assertOk()->json('token');

        $created = $this->withToken($adminToken)->postJson('/api/admin/users', ['name' => 'Temp Member', 'role' => 'MEMBER'])
            ->assertStatus(201);

        $login = $this->postJson('/api/auth/login', [
            'login_id' => $created->json('temporary_credentials.login_id'),
            'password' => $created->json('temporary_credentials.password'),
        ])->assertOk();

        $this->authAs($login->json('token'))->postJson('/api/auth/complete-first-login', [
            'login_id' => $ctx['member']->login_id,
            'password' => 'Brand@New123',
        ])->assertStatus(422);
    }

    public function test_the_reset_endpoint_only_works_for_an_account_with_pending_credentials(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/auth/complete-first-login', [
            'login_id' => 'hijacked_login',
            'password' => 'Brand@New123',
        ])->assertStatus(403);

        $this->assertSame($ctx['member']->login_id, $ctx['member']->fresh()->login_id);
        $this->assertFalse($ctx['member']->fresh()->must_change_credentials);
    }

    public function test_the_admin_module_is_gated_by_the_mandatory_setup(): void
    {
        $canteen = $this->makeCanteen(['setup_completed' => false]);
        $admin = $this->makeUser($canteen, Role::ORG_ADMIN);

        $this->actingAsUser($admin);

        $this->getJson('/api/admin/users')->assertStatus(403)->assertJson(['redirect' => '/admin/setup']);
        $this->getJson('/api/admin/setup')->assertOk();

        $before = $this->postJson('/api/auth/login', [
            'login_id' => $admin->login_id,
            'password' => 'Password@123',
        ])->assertOk();

        $this->assertFalse($before->json('setup_completed'));
        $this->assertSame('/admin/setup', $before->json('dashboard'));

        $this->putJson('/api/admin/setup', [
            'name' => 'Green Valley Canteen',
            'address' => '12 Dhanmondi',
            'phone' => '+8801700000000',
            'breakfast_enabled' => true,
            'lunch_enabled' => true,
            'dinner_enabled' => false,
            'month_year' => now()->format('Y-m'),
            'breakfast_rate' => 40,
            'lunch_rate' => 75,
            'dinner_rate' => 0,
            'cutoffs_json' => ['lunch' => ['time' => '09:00', 'offset_days' => 0]],
        ])->assertOk();

        $canteen->refresh();
        $this->assertTrue($canteen->setup_completed);
        $this->assertFalse($canteen->dinner_enabled);

        $session = CanteenSession::query()->where('canteen_id', $canteen->id)->firstOrFail();
        $this->assertSame(75.0, (float) $session->lunch_rate);
        $this->assertSame(now()->format('Y-m'), $session->month_year);

        $this->getJson('/api/admin/users')->assertOk();

        $after = $this->postJson('/api/auth/login', [
            'login_id' => $admin->login_id,
            'password' => 'Password@123',
        ])->assertOk();

        $this->assertTrue($after->json('setup_completed'));
        $this->assertSame('/admin/dashboard', $after->json('dashboard'));
    }

    public function test_the_role_matrix_blocks_cross_module_access(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['member']);
        $this->getJson('/api/member/ledger')->assertOk();
        $this->getJson('/api/admin/users')->assertStatus(403);
        $this->getJson('/api/manager/meals')->assertStatus(403);
        $this->getJson('/api/super-admin/canteens')->assertStatus(403);

        $this->actingAsUser($ctx['manager']);
        $this->getJson('/api/manager/meals')->assertOk();
        $this->getJson('/api/member/ledger')->assertOk();
        $this->getJson('/api/admin/users')->assertStatus(403);

        $this->actingAsUser($ctx['admin']);
        $this->getJson('/api/admin/users')->assertOk();
        $this->getJson('/api/manager/meals')->assertStatus(403);
        $this->getJson('/api/member/ledger')->assertStatus(403);

        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);
        $this->actingAsUser($superAdmin);
        $this->getJson('/api/super-admin/canteens')->assertOk();
        $this->getJson('/api/admin/users')->assertStatus(403);
        $this->getJson('/api/member/ledger')->assertStatus(403);
    }

    public function test_another_organizations_records_are_invisible(): void
    {
        $a = $this->makeLiveCanteen();
        $b = $this->makeLiveCanteen();

        $bookingInA = MealBooking::query()->create([
            'session_id' => $a['session']->id,
            'user_id' => $a['member']->id,
            'meal_date' => now()->addDay()->toDateString(),
            'breakfast_qty' => 1,
            'lunch_qty' => 1,
            'dinner_qty' => 1,
            'status' => 'PENDING',
        ]);

        $this->actingAsUser($b['admin']);
        $this->getJson('/api/admin/sessions/'.$a['session']->id)->assertStatus(404);
        $this->patchJson('/api/admin/users/'.$a['member']->id, ['name' => 'Hacked'])->assertStatus(404);

        $fixed = FixedCost::query()->create([
            'session_id' => $a['session']->id,
            'title' => 'Cook',
            'monthly_amount' => 3000,
        ]);

        $this->deleteJson('/api/fixed-costs/'.$fixed->id)->assertStatus(404);

        $this->actingAsUser($b['manager']);
        $this->postJson('/api/manager/bookings/'.$bookingInA->id.'/cancel')->assertStatus(404);

        // The other canteen can still see its own records.
        $this->getJson('/api/manager/meals')->assertOk();
    }

    public function test_member_module_reports_a_missing_session_clearly(): void
    {
        $canteen = $this->makeCanteen();
        $member = $this->makeUser($canteen, Role::MEMBER);

        $this->actingAsUser($member);
        $this->getJson('/api/member/ledger')->assertStatus(409);
    }
}
