<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\SessionMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The reset icon on the Added members table: the Org Admin hands one account a fresh temporary
 * password. The user id stays as it is, the account has to replace the password at the next
 * sign-in, the old password stops opening the door, and no other account is touched.
 */
class MemberPasswordResetTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** The one checker: the handed over pair is the stored pair, the roster agrees and shows no password. */
    private function assertResetAgrees(array $handed, User $member, User $admin): void
    {
        $row = User::query()->findOrFail($member->id);

        $this->assertSame($row->login_id, $handed['login_id'], 'The reset changed the user id.');
        $this->assertNotSame('', $handed['password'], 'No password was handed over.');
        $this->assertTrue(
            Hash::check($handed['password'], $row->password),
            'The handed over password is not the stored one.'
        );
        $this->assertNotSame($handed['password'], $row->password, 'The password is stored in the clear.');
        $this->assertTrue($row->must_change_credentials, 'BR-25: the account was not asked to replace the password.');

        $listed = collect(
            $this->actingAsUser($admin)->getJson('/api/admin/users')->assertOk()->json('users')
        );
        $found = $listed->firstWhere('id', $row->id);
        $this->assertNotNull($found, 'The account vanished from the roster.');
        $this->assertSame($row->login_id, $found['login_id'], 'The roster shows another user id.');
        $this->assertArrayNotHasKey('password', $found, 'The roster payload leaks a password.');
        $this->assertSame(
            $listed->count(),
            $listed->pluck('id')->unique()->count(),
            'The same account appears twice in the roster.'
        );
    }

    public function test_the_reset_hands_over_a_fresh_password_and_keeps_the_user_id(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $member = $ctx['member'];
        $before = $member->login_id;
        $otherHash = $ctx['other']->password;

        $this->actingAsUser($ctx['admin']);

        $handed = $this->postJson("/api/admin/users/{$member->id}/reset-password")
            ->assertOk()
            ->json('temporary_credentials');

        $this->assertResetAgrees($handed, $member, $ctx['admin']);
        $this->assertSame($before, $member->fresh()->login_id, 'The user id was rewritten.');
        $this->assertNotSame(
            'Password@123',
            $handed['password'],
            'The reset handed the old password back.'
        );
        $this->assertFalse(
            Hash::check('Password@123', $member->fresh()->password),
            'The old password still opens the account.'
        );

        // nothing else on the roster moved
        $this->assertSame($otherHash, $ctx['other']->fresh()->password, 'Another account was reset.');
        $this->assertFalse($ctx['other']->fresh()->must_change_credentials);
        $this->assertSame(
            1,
            SessionMember::query()->where('session_id', $ctx['session']->id)->where('user_id', $member->id)->count(),
            'The reset moved the account on the session roster.'
        );
    }

    public function test_the_new_password_opens_the_door_and_the_old_one_does_not(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $member = $ctx['member'];

        $this->actingAsUser($ctx['admin']);
        $handed = $this->postJson("/api/admin/users/{$member->id}/reset-password")
            ->assertOk()
            ->json('temporary_credentials');

        $this->assertResetAgrees($handed, $member, $ctx['admin']);

        // the old pair is refused
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/auth/login', ['login_id' => $member->login_id, 'password' => 'Password@123'])
            ->assertStatus(422);

        // the handed over pair is accepted
        $token = $this->apiLogin($member->fresh(), $handed['password']);
        $this->assertNotSame('', $token, 'The reset password does not open the sign-in door.');
    }

    public function test_two_resets_in_a_row_hand_over_two_different_passwords(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $member = $ctx['member'];

        $this->actingAsUser($ctx['admin']);
        $first = $this->postJson("/api/admin/users/{$member->id}/reset-password")
            ->assertOk()
            ->json('temporary_credentials.password');
        $second = $this->postJson("/api/admin/users/{$member->id}/reset-password")
            ->assertOk()
            ->json('temporary_credentials.password');

        $this->assertResetAgrees(
            ['login_id' => $member->fresh()->login_id, 'password' => $second],
            $member,
            $ctx['admin']
        );
        $this->assertNotSame($first, $second, 'The second reset handed the same password back.');
        $this->assertFalse(
            Hash::check($first, $member->fresh()->password),
            'The password handed over first still opens the account.'
        );
    }

    public function test_the_reset_reaches_no_account_outside_the_canteen(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $strangerCanteen = $this->makeCanteen(['name' => 'Another Canteen']);
        $stranger = $this->makeUser($strangerCanteen, Role::MEMBER, ['login_id' => 'stranger01']);
        $strangerHash = $stranger->password;

        $this->actingAsUser($ctx['admin']);

        $this->postJson("/api/admin/users/{$stranger->id}/reset-password")->assertStatus(404);

        $this->assertSame($strangerHash, $stranger->fresh()->password, 'Another canteen account was reset.');
        $this->assertFalse($stranger->fresh()->must_change_credentials);
    }

    public function test_a_manager_and_a_member_cannot_reset_a_password(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $target = $ctx['other'];
        $targetHash = $target->password;

        foreach ([$ctx['manager'], $target] as $actor) {
            $this->actingAsUser($actor);
            $this->postJson("/api/admin/users/{$target->id}/reset-password")->assertStatus(403);
        }

        $this->assertSame($targetHash, $target->fresh()->password, 'A non admin reset a password.');
    }

    public function test_the_admin_cannot_reset_its_own_password_through_the_roster(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $adminHash = $ctx['admin']->password;

        $this->actingAsUser($ctx['admin']);
        $this->postJson("/api/admin/users/{$ctx['admin']->id}/reset-password")->assertStatus(403);

        $this->assertSame($adminHash, $ctx['admin']->fresh()->password, 'The admin reset its own password.');
    }

    public function test_an_account_that_may_not_be_changed_here_cannot_be_reset(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser($ctx['canteen'], Role::SUPER_ADMIN, ['login_id' => 'root01']);
        $rootHash = $superAdmin->password;

        $this->actingAsUser($ctx['admin']);
        $this->postJson("/api/admin/users/{$superAdmin->id}/reset-password")->assertStatus(403);

        $this->assertSame($rootHash, $superAdmin->fresh()->password, 'A super admin was reset from the roster.');
    }
}
