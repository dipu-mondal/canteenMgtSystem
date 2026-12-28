<?php

namespace Tests\Feature;

use App\Models\Notice;
use App\Models\SessionMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The add form now lets the Org Admin type the User id, the Password and the Status of the new
 * account. Left empty, the generated pair the roster has always handed over is used instead; a
 * taken user id or a password that breaks the sign-in policy is refused before anything is stored;
 * and an account born Disable stays off the open session roster.
 */
class MemberCredentialsTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** The one checker: the payload the api returned agrees with the stored row and no password leaks. */
    private function assertAccountAgrees(array $created, User $admin): User
    {
        $row = User::query()->findOrFail($created['user']['id']);

        $this->assertSame($row->login_id, $created['user']['login_id'], 'The returned user id is not the stored one.');
        $this->assertSame($row->status, $created['user']['status'], 'The returned status is not the stored one.');
        $this->assertSame(
            $row->login_id,
            $created['temporary_credentials']['login_id'],
            'The handed over user id is not the stored one.'
        );

        $listed = collect($this->actingAsUser($admin)->getJson('/api/admin/users')->assertOk()->json('users'));
        $found = $listed->firstWhere('id', $row->id);
        $this->assertNotNull($found, 'The new account is missing from the roster.');
        $this->assertSame($row->login_id, $found['login_id'], 'The roster shows another user id.');
        $this->assertSame($row->status, $found['status'], 'The roster shows another status.');
        $this->assertArrayNotHasKey('password', $found, 'The roster payload leaks a password.');
        $this->assertSame(
            $listed->count(),
            $listed->pluck('id')->unique()->count(),
            'The same account appears twice in the roster.'
        );

        return $row;
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'first_name' => 'Nadia',
            'last_name' => 'Islam',
            'phone' => '+8801733333333',
            'short_address' => 'House 7, College Road',
            'role' => 'MEMBER',
        ], $overrides);
    }

    /**
     * The bug behind "Add new member operation failed, nothing is saved": the migration
     * 2026_12_23_000080_add_member_profile_to_users_table was still pending on the live database,
     * so the users table had none of the profile columns the add form writes and every insert died
     * on an unknown column. This guards the schema the add flow needs.
     */
    public function test_the_member_profile_columns_the_add_form_writes_are_in_place(): void
    {
        $this->assertDatabaseHas('migrations', [
            'migration' => '2026_12_23_000080_add_member_profile_to_users_table',
        ]);

        foreach (['first_name', 'last_name', 'nid', 'short_address'] as $column) {
            $this->assertTrue(Schema::hasColumn('users', $column), 'The users table is missing '.$column.'.');
        }

        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        // the very next add proves the columns are writable, not merely present
        $created = $this->postJson('/api/admin/users', $this->payload([
            'login_id' => 'nadia01',
            'password' => 'Nadia@1234',
        ]))->assertStatus(201);

        $member = User::query()->findOrFail($created->json('user.id'));
        $this->assertSame('Nadia', $member->first_name);
        $this->assertSame('Islam', $member->last_name);
        $this->assertSame('House 7, College Road', $member->short_address);
    }

    public function test_the_add_form_stores_the_typed_user_id_the_password_and_the_status(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $created = $this->postJson('/api/admin/users', $this->payload([
            'login_id' => 'nadia01',
            'password' => 'Nadia@1234',
            'status' => 'INACTIVE',
        ]))->assertStatus(201);

        $this->assertSame('nadia01', $created->json('temporary_credentials.login_id'));
        $this->assertSame('Nadia@1234', $created->json('temporary_credentials.password'));

        $member = $this->assertAccountAgrees($created->json(), $ctx['admin']);
        $this->assertSame('nadia01', $member->login_id, 'The typed user id was not stored.');
        $this->assertSame('INACTIVE', $member->status, 'The typed status was not stored.');
        $this->assertTrue(Hash::check('Nadia@1234', $member->password), 'The typed password was not stored hashed.');
        $this->assertNotSame('Nadia@1234', $member->password, 'The password is stored in the clear.');

        // the handed over pair is the member's to keep; Account Settings is what meets them first
        $this->assertTrue($member->needsProfile());

        // a disabled account stays off the open session roster
        $this->assertSame(
            0,
            SessionMember::query()->where('session_id', $ctx['session']->id)->where('user_id', $member->id)->count(),
            'A disabled account was put on the open session roster.'
        );
    }

    public function test_an_active_account_joins_the_open_session_roster_and_can_sign_in(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $created = $this->postJson('/api/admin/users', $this->payload([
            'login_id' => 'nadia01',
            'password' => 'Nadia@1234',
            'status' => 'ACTIVE',
        ]))->assertStatus(201);

        $member = $this->assertAccountAgrees($created->json(), $ctx['admin']);
        $this->assertSame('ACTIVE', $member->status, 'Active is the status that was asked for.');

        $this->assertSame(
            1,
            SessionMember::query()->where('session_id', $ctx['session']->id)->where('user_id', $member->id)->count(),
            'An active account was kept off the open session roster.'
        );

        // the typed pair is the pair the sign-in door accepts
        $token = $this->apiLogin($member, 'Nadia@1234');
        $this->assertNotSame('', $token, 'The typed password does not open the sign-in door.');
    }

    public function test_left_empty_the_user_id_and_the_password_are_generated_and_the_status_opens_active(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $created = $this->postJson('/api/admin/users', $this->payload([
            'login_id' => '',
            'password' => '',
        ]))->assertStatus(201);

        $member = $this->assertAccountAgrees($created->json(), $ctx['admin']);
        $this->assertSame('ACTIVE', $member->status, 'An account with no status picked must open Active.');
        $this->assertNotSame('', $member->login_id, 'No user id was generated.');
        $this->assertTrue(
            Hash::check($created->json('temporary_credentials.password'), $member->password),
            'The generated password was not stored.'
        );
    }

    public function test_a_taken_user_id_is_refused_and_nothing_is_stored(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $taken = $ctx['member']->login_id;
        $before = User::query()->count();

        $this->postJson('/api/admin/users', $this->payload(['login_id' => $taken]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['login_id']);

        $this->assertSame($before, User::query()->count(), 'A refused add still created an account.');
    }

    public function test_a_password_that_breaks_the_sign_in_policy_is_refused_before_it_is_stored(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $before = User::query()->count();

        $this->postJson('/api/admin/users', $this->payload(['login_id' => 'nadia01', 'password' => 'short']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password']);

        // a user id that cannot sign in is refused the same way
        $this->postJson('/api/admin/users', $this->payload(['login_id' => 'na dia', 'password' => 'Nadia@1234']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['login_id']);

        $this->assertSame($before, User::query()->count(), 'A refused add still created an account.');
        $this->assertSame(0, User::query()->where('login_id', 'nadia01')->count());
    }

    public function test_one_canteen_cannot_write_the_status_into_another_canteens_account(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        // the edit sheet never took a status; nor does the add form reach across tenants
        $this->patchJson('/api/admin/users/'.$other['member']->id, ['status' => 'INACTIVE'])->assertStatus(404);
        $this->assertSame($other['member']->status, $other['member']->fresh()->status);

        // a disabled account of my own canteen can be turned back on, and nothing else moves
        $this->patchJson('/api/admin/users/'.$ctx['member']->id, ['status' => 'INACTIVE'])->assertOk();
        $this->assertSame('INACTIVE', $ctx['member']->fresh()->status);
        $this->assertSame($ctx['manager']->fresh()->status, $ctx['manager']->status);
    }

    public function test_the_org_admin_notices_board_answers_for_the_setup_page(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $response = $this->getJson('/api/admin/notices')->assertOk();
        $this->assertIsArray($response->json('notices'), 'The notices endpoint answers with a notices list.');

        // the remove button on that board reaches a route: my own canteen notice goes, a platform
        // notice and another canteen's notice stay
        $mine = $this->postJson('/api/admin/notices', ['title' => 'Roster', 'body' => 'Fixed cost share is set.'])
            ->assertStatus(201)->json('notice.id');

        $other = $this->makeLiveCanteen();
        $this->assertNotSame($ctx['canteen']->id, $other['canteen']->id, 'the two rosters are separate canteens');

        $theirs = Notice::query()->create([
            'canteen_id' => $other['canteen']->id,
            'posted_by' => $other['admin']->id,
            'poster_role' => 'ORG_ADMIN',
            'scope' => 'CANTEEN_INTERNAL',
            'title' => 'Theirs',
            'body' => 'Not yours.',
        ]);
        $platform = Notice::query()->create([
            'canteen_id' => $ctx['canteen']->id,
            'posted_by' => $ctx['admin']->id,
            'poster_role' => 'SUPER_ADMIN',
            'scope' => 'PLATFORM_TARGETED',
            'title' => 'Platform',
            'body' => 'Posted by the platform.',
        ]);

        $this->deleteJson('/api/admin/notices/'.$theirs->id)->assertStatus(404);
        $this->deleteJson('/api/admin/notices/'.$platform->id)->assertStatus(403);

        $this->deleteJson('/api/admin/notices/'.$mine)->assertOk();
        $this->assertDatabaseMissing('notices', ['id' => $mine]);
        $this->assertDatabaseHas('notices', ['id' => $theirs->id]);
        $this->assertDatabaseHas('notices', ['id' => $platform->id]);
    }
}
