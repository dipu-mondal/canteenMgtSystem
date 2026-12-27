<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The edit sheet shows the name parts, the user id, the password and the NID as disabled lines.
 * A value typed into one of them — even after the browser's disabled attribute is removed — is
 * stripped before validation and never reaches the query, so the account keeps what it was born
 * with. Phone, email, short address and role stay editable.
 */
class MemberLockedFieldsTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** The one checker: the account kept everything it was created with and no password leaks. */
    private function assertLocksHold(User $member, array $before, User $admin): void
    {
        $row = User::query()->findOrFail($member->id);

        foreach (['name', 'first_name', 'last_name', 'login_id', 'nid'] as $field) {
            $this->assertSame($before[$field], $row->{$field}, "The locked field {$field} was written.");
        }

        $this->assertSame($before['password'], $row->password, 'The stored password hash was rewritten.');
        $this->assertTrue(
            Hash::check('Password@123', $row->password),
            'The original password stopped opening the account.'
        );

        $listed = collect(
            $this->actingAsUser($admin)->getJson('/api/admin/users')->assertOk()->json('users')
        );
        $found = $listed->firstWhere('id', $row->id);
        $this->assertNotNull($found, 'The account vanished from the roster.');
        $this->assertArrayNotHasKey('password', $found, 'The roster payload leaks a password.');
        $this->assertSame(
            $listed->count(),
            $listed->pluck('id')->unique()->count(),
            'The same account appears twice in the roster.'
        );
        $this->assertSame($before['first_name'], $found['first_name'], 'The roster shows another first name.');
        $this->assertSame($before['last_name'], $found['last_name'], 'The roster shows another last name.');
        $this->assertSame($before['login_id'], $found['login_id'], 'The roster shows another user id.');
        $this->assertSame($before['nid'], $found['nid'], 'The roster shows another NID.');
    }

    /** @return array<string, mixed> */
    private function remember(User $member): array
    {
        $fresh = User::query()->findOrFail($member->id);

        return [
            'name' => $fresh->name,
            'first_name' => $fresh->first_name,
            'last_name' => $fresh->last_name,
            'login_id' => $fresh->login_id,
            'nid' => $fresh->nid,
            'password' => $fresh->password,
            'phone' => $fresh->phone,
            'email' => $fresh->email,
            'short_address' => $fresh->short_address,
            'role' => $fresh->role->value,
        ];
    }

    public function test_the_locked_fields_travel_in_the_payload_and_are_dropped_before_the_query(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $member = $ctx['member'];
        $before = $this->remember($member);

        $this->actingAsUser($ctx['admin'])
            ->patchJson("/api/admin/users/{$member->id}", [
                'first_name' => 'Hacked',
                'last_name' => 'Name',
                'name' => 'Hacked Name',
                'login_id' => 'stolen.id',
                'password' => 'Injected@1234',
                'nid' => '9999999999999',
                'phone' => '01711111111',
                'email' => 'renamed@test.local',
                'short_address' => 'New Road 9',
                'role' => Role::MANAGER->value,
            ])
            ->assertOk();

        $this->assertLocksHold($member, $before, $ctx['admin']);

        $row = User::query()->findOrFail($member->id);
        $this->assertSame('01711111111', $row->phone, 'The phone was not saved.');
        $this->assertSame('renamed@test.local', $row->email, 'The email was not saved.');
        $this->assertSame('New Road 9', $row->short_address, 'The short address was not saved.');
        $this->assertSame(Role::MANAGER, $row->role, 'The role was not saved.');
    }

    public function test_a_bogus_locked_value_is_not_even_validated(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $member = $ctx['member'];
        $before = $this->remember($member);

        // a user id with a space and a one letter password would both be refused by the sign-in
        // door's own policy; they are stripped before validation, so they cannot refuse the save
        $this->actingAsUser($ctx['admin'])
            ->patchJson("/api/admin/users/{$member->id}", [
                'login_id' => 'has space',
                'password' => 'x',
                'first_name' => '',
                'name' => '',
                'phone' => '01722222222',
            ])
            ->assertOk();

        $this->assertLocksHold($member, $before, $ctx['admin']);
        $this->assertSame('01722222222', User::query()->findOrFail($member->id)->phone, 'The phone was not saved.');
        $this->assertFalse(
            Hash::check('x', User::query()->findOrFail($member->id)->password),
            'The bogus password was stored.'
        );
    }

    public function test_an_editable_field_still_answers_a_bad_value_with_422_and_writes_nothing(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $member = $ctx['member'];
        $before = $this->remember($member);

        $this->actingAsUser($ctx['admin'])
            ->patchJson("/api/admin/users/{$member->id}", [
                'first_name' => 'Hacked',
                'email' => 'not-an-email',
                'phone' => '01733333333',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('email');

        $this->assertLocksHold($member, $before, $ctx['admin']);
        $this->assertSame($before['phone'], User::query()->findOrFail($member->id)->phone, 'A refused save still wrote the phone.');
        $this->assertSame($before['email'], User::query()->findOrFail($member->id)->email, 'A refused save still wrote the email.');
    }

    public function test_the_reply_carries_the_locked_fields_and_never_the_password(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $member = $ctx['member'];
        $before = $this->remember($member);

        $reply = $this->actingAsUser($ctx['admin'])
            ->patchJson("/api/admin/users/{$member->id}", ['login_id' => 'stolen.id', 'password' => 'Injected@1234'])
            ->assertOk()
            ->json('user');

        $this->assertSame($before['first_name'], $reply['first_name'], 'The reply shows another first name.');
        $this->assertSame($before['last_name'], $reply['last_name'], 'The reply shows another last name.');
        $this->assertSame($before['login_id'], $reply['login_id'], 'The reply shows another user id.');
        $this->assertArrayNotHasKey('password', $reply, 'The reply leaks a password.');
        $this->assertStringNotContainsString('Injected@1234', json_encode($reply), 'The reply echoes the typed password.');

        $this->assertLocksHold($member, $before, $ctx['admin']);
    }
}
