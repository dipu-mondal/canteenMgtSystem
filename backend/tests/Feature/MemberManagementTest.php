<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * Members Management: the add form (two-part name, phone and short address required, email and
 * NID optional, temporary password on creation), the inline role switch, and the edit sheet that
 * may only touch phone, email, address and role.
 */
class MemberManagementTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** The one checker: the roster the api hands over agrees with the stored rows, and no password leaks. */
    private function assertRosterAgrees(User $admin): void
    {
        $rows = collect($this->actingAsUser($admin)->getJson('/api/admin/users')->assertOk()->json('users'));

        foreach ($rows as $row) {
            $user = User::query()->find($row['id']);
            $this->assertNotNull($user, 'A roster row has no stored account.');
            $this->assertSame($user->role->value, $row['role'], 'The row role disagrees with the stored role.');
            $this->assertSame($user->status, $row['status'], 'The row status disagrees with the stored status.');
            $this->assertArrayNotHasKey('password', $row, 'The roster payload leaks a password.');

            if ($user->first_name !== null || $user->last_name !== null) {
                $this->assertSame(
                    trim(($user->first_name ?? '').' '.($user->last_name ?? '')),
                    $user->name,
                    'The displayed name is not the two parts joined.'
                );
            }

            $this->assertNotSame('', trim((string) $user->name), 'A roster account lost its display name.');
        }

        $this->assertSame(
            $rows->count(),
            $rows->pluck('id')->unique()->count(),
            'The same account appears twice in the roster.'
        );
    }

    public function test_the_add_form_stores_both_name_parts_the_id_and_the_short_address(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $created = $this->postJson('/api/admin/users', [
            'first_name' => 'Ruma',
            'last_name' => 'Akter',
            'phone' => '+8801711111111',
            'short_address' => 'House 4, Station Road',
            'email' => 'ruma.akter@test.local',
            'nid' => '1990123456789',
            'role' => 'MEMBER',
        ])->assertStatus(201);

        $member = User::query()->findOrFail($created->json('user.id'));
        $this->assertSame('Ruma', $member->first_name);
        $this->assertSame('Akter', $member->last_name);
        $this->assertSame('Ruma Akter', $member->name);
        $this->assertSame('House 4, Station Road', $member->short_address);
        $this->assertSame('1990123456789', $member->nid);
        $this->assertSame('ruma.akter@test.local', $member->email);
        $this->assertSame('+8801711111111', $member->phone);

        // BR-25: the account is born with a temporary password and is locked until it is replaced.
        $this->assertTrue($member->must_change_credentials);
        $this->assertNotEmpty($created->json('temporary_credentials.login_id'));
        $this->assertNotEmpty($created->json('temporary_credentials.password'));
        $this->assertNotSame(
            $created->json('temporary_credentials.password'),
            $member->password,
            'The temporary password is stored in the clear.'
        );

        $row = collect($this->actingAsUser($ctx['admin'])->getJson('/api/admin/users')->json('users'))
            ->firstWhere('id', $member->id);
        $this->assertSame('Ruma', $row['first_name']);
        $this->assertSame('Akter', $row['last_name']);
        $this->assertSame('1990123456789', $row['nid']);
        $this->assertSame('House 4, Station Road', $row['short_address']);

        $this->assertRosterAgrees($ctx['admin']);
    }

    public function test_the_add_form_asks_for_the_name_parts_phone_and_short_address(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $complete = [
            'first_name' => 'Ruma',
            'last_name' => 'Akter',
            'phone' => '+8801711111111',
            'short_address' => 'House 4, Station Road',
            'role' => 'MEMBER',
        ];

        foreach (['first_name', 'last_name', 'phone', 'short_address'] as $field) {
            $payload = $complete;
            unset($payload[$field]);

            $this->postJson('/api/admin/users', $payload)
                ->assertStatus(422)
                ->assertJsonValidationErrors([$field]);
        }

        // email and NID are the two the Org Admin may leave out
        $this->postJson('/api/admin/users', $complete)->assertStatus(201);
        $this->assertRosterAgrees($ctx['admin']);
    }

    public function test_the_older_single_name_payload_still_creates_an_account(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $created = $this->postJson('/api/admin/users', ['name' => 'Single Name', 'role' => 'MEMBER'])
            ->assertStatus(201);

        $member = User::query()->findOrFail($created->json('user.id'));
        $this->assertSame('Single Name', $member->name);
        $this->assertNull($member->first_name);
        $this->assertTrue($member->must_change_credentials);

        $this->assertRosterAgrees($ctx['admin']);
    }

    public function test_two_accounts_cannot_share_one_email(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $this->postJson('/api/admin/users', [
            'first_name' => 'Ruma',
            'last_name' => 'Akter',
            'phone' => '+8801711111111',
            'short_address' => 'House 4, Station Road',
            'email' => 'ruma.akter@test.local',
            'role' => 'MEMBER',
        ])->assertStatus(201);

        $this->postJson('/api/admin/users', [
            'first_name' => 'Ruma',
            'last_name' => 'Akter',
            'phone' => '+8801711111112',
            'short_address' => 'House 5, Station Road',
            'email' => 'ruma.akter@test.local',
            'role' => 'MEMBER',
        ])->assertStatus(422)->assertJsonValidationErrors(['email']);

        $this->assertSame(1, User::query()->where('email', 'ruma.akter@test.local')->count());
        $this->assertRosterAgrees($ctx['admin']);
    }

    public function test_the_role_switches_between_member_and_manager_on_the_row(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $this->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER'])
            ->assertOk()
            ->assertJson(['user' => ['role' => 'MANAGER']]);
        $this->assertSame(Role::MANAGER, $ctx['member']->fresh()->role);

        $this->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MEMBER'])
            ->assertOk()
            ->assertJson(['user' => ['role' => 'MEMBER']]);
        $this->assertSame(Role::MEMBER, $ctx['member']->fresh()->role);

        // a role switch never steals the monthly session's manager seat
        $this->assertSame($ctx['manager']->id, $ctx['session']->fresh()->manager_user_id);

        $this->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'SUPER_ADMIN'])->assertStatus(422);
        $this->patchJson('/api/admin/users/'.$ctx['admin']->id, ['role' => 'MEMBER'])->assertStatus(403);

        $other = $this->makeLiveCanteen();
        $this->patchJson('/api/admin/users/'.$other['member']->id, ['role' => 'MANAGER'])->assertStatus(404);

        $this->assertRosterAgrees($ctx['admin']);
    }

    public function test_the_edit_sheet_changes_only_phone_email_address_and_role(): void
    {
        $this->travelTo(Carbon::parse('2026-06-05 09:00:00'));

        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $created = $this->postJson('/api/admin/users', [
            'first_name' => 'Ruma',
            'last_name' => 'Akter',
            'phone' => '+8801711111111',
            'short_address' => 'House 4, Station Road',
            'nid' => '1990123456789',
            'role' => 'MEMBER',
        ])->assertStatus(201);

        $id = $created->json('user.id');

        // the locked three travel along in the payload and must be dropped, not written
        $this->patchJson('/api/admin/users/'.$id, [
            'phone' => '+8801799999999',
            'email' => 'ruma.new@test.local',
            'short_address' => 'House 9, Lake Road',
            'role' => 'MANAGER',
            'first_name' => 'Changed',
            'last_name' => 'Changed',
            'nid' => '9999999999999',
        ])->assertOk();

        $member = User::query()->findOrFail($id);
        $this->assertSame('+8801799999999', $member->phone);
        $this->assertSame('ruma.new@test.local', $member->email);
        $this->assertSame('House 9, Lake Road', $member->short_address);
        $this->assertSame(Role::MANAGER, $member->role);

        $this->assertSame('Ruma', $member->first_name, 'The edit sheet changed the first name.');
        $this->assertSame('Akter', $member->last_name, 'The edit sheet changed the last name.');
        $this->assertSame('Ruma Akter', $member->name, 'The edit sheet changed the display name.');
        $this->assertSame('1990123456789', $member->nid, 'The edit sheet changed the NID.');

        // keeping its own email is not a clash
        $this->patchJson('/api/admin/users/'.$id, ['email' => 'ruma.new@test.local'])->assertOk();

        // taking the email of the account next to it is
        $this->patchJson('/api/admin/users/'.$id, ['email' => $ctx['member']->email])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
        $this->assertSame('ruma.new@test.local', $member->fresh()->email);

        $this->assertRosterAgrees($ctx['admin']);
    }
}
