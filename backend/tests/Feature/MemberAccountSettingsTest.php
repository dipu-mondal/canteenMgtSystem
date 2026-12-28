<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * Account Settings: after the first-login reset a Member (or a Manager, who also dines) lands on
 * their own Account Settings page. Every other member and manager route stays closed until they
 * confirm the admin's details and fill their personal fields once.
 */
class MemberAccountSettingsTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function form(array $overrides = []): array
    {
        return array_merge([
            'phone' => '+8801711111111',
            'email' => 'rahim@example.com',
            'short_address' => 'House 4, Lake Road',
            'date_of_birth' => '1998-05-14',
            'blood_group' => 'B+',
            'emergency_contact_name' => 'Karim Uddin',
            'emergency_contact_phone' => '+8801722222222',
            'emergency_contact_relation' => 'Brother',
            'profession' => 'Student, Dhaka University',
            'room_no' => 'B-12',
        ], $overrides);
    }

    /** A member who never saved Account Settings; by default their photo is already up. */
    private function newMember(Role $role = Role::MEMBER, bool $withPhoto = true): User
    {
        $canteen = $this->makeCanteen();
        $this->makeSession($canteen);

        return $this->makeUser($canteen, $role, [
            'profile_completed_at' => null,
            'nid' => '1990123456789',
            'email' => 'admin-set@example.com',
            'short_address' => 'Set by the admin',
            'photo_path' => $withPhoto ? 'member-photos/1/seed.jpg' : null,
        ]);
    }

    public function test_a_member_without_a_profile_lands_on_account_settings_and_nothing_else_opens(): void
    {
        $member = $this->newMember();
        $token = $this->apiLogin($member);

        $me = $this->authAs($token)->getJson('/api/auth/me')->assertOk();
        $this->assertSame('/member/account', $me->json('dashboard'));
        $this->assertFalse($me->json('profile_completed'));

        $this->authAs($token)->getJson('/api/member/bookings')
            ->assertForbidden()
            ->assertJsonPath('redirect', '/member/account');
        $this->authAs($token)->getJson('/api/dashboard')->assertForbidden();

        $this->authAs($token)->getJson('/api/member/profile')
            ->assertOk()
            ->assertJsonPath('profile.nid', '1990123456789')
            ->assertJsonPath('profile.profile_completed', false);
    }

    public function test_a_manager_without_a_profile_is_held_at_account_settings_too(): void
    {
        $manager = $this->newMember(Role::MANAGER);
        $token = $this->apiLogin($manager);

        $this->assertSame('/member/account', $this->authAs($token)->getJson('/api/auth/me')->json('dashboard'));
        $this->authAs($token)->getJson('/api/manager/meals')->assertForbidden();
        $this->authAs($token)->getJson('/api/member/profile')->assertOk();
    }

    public function test_saving_the_profile_unlocks_the_menus_and_keeps_the_locked_fields(): void
    {
        $member = $this->newMember();
        $token = $this->apiLogin($member);
        $name = $member->name;

        $saved = $this->authAs($token)->putJson('/api/member/profile', $this->form([
            // locked fields are ignored even when sent
            'name' => 'Someone Else',
            'nid' => '000',
            'login_id' => 'hijack',
        ]))->assertOk();

        $this->assertTrue($saved->json('profile.profile_completed'));
        $this->assertSame('/member/dashboard', $saved->json('session.dashboard'));

        $row = $member->refresh();
        $this->assertSame('B+', $row->blood_group);
        $this->assertSame('1998-05-14', $row->date_of_birth->toDateString());
        $this->assertSame('Brother', $row->emergency_contact_relation);
        $this->assertSame($name, $row->name, 'The name is locked.');
        $this->assertSame('1990123456789', $row->nid, 'The NID is locked.');
        $this->assertNotSame('hijack', $row->login_id, 'The login id is locked.');
        $this->assertSame('admin-set@example.com', $row->email, 'The email is the Org Admin\'s.');
        $this->assertSame('Set by the admin', $row->short_address, 'The address is the Org Admin\'s.');
        $this->assertSame('+8801711111111', $row->phone, 'The phone is the member\'s to correct.');

        $this->authAs($token)->getJson('/api/member/bookings')->assertOk();
    }

    /** Everything but room and profession is required, the photo too. */
    public function test_a_save_without_a_photo_is_refused_and_room_and_profession_stay_optional(): void
    {
        $member = $this->newMember(Role::MEMBER, false);
        $token = $this->apiLogin($member);

        $this->authAs($token)->putJson('/api/member/profile', $this->form())
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['photo']);
        $this->assertNull($member->refresh()->profile_completed_at, 'No photo, no unlock.');

        // with a photo, room and profession may be left empty
        $member->forceFill(['photo_path' => 'member-photos/1/seed.jpg'])->save();
        $this->authAs($token)->putJson('/api/member/profile', $this->form(['room_no' => '', 'profession' => '']))
            ->assertOk();
        $this->assertNotNull($member->refresh()->profile_completed_at);
    }

    /** The photo goes up on its own the moment it is picked, like the canteen logo does. */
    public function test_the_photo_uploads_on_its_own_and_replaces_the_old_one(): void
    {
        Storage::fake('public');
        $member = $this->newMember(Role::MEMBER, false);
        $token = $this->apiLogin($member);

        // a photo may go up before the profile is ever saved: it is part of Account Settings
        $this->authAs($token)->post('/api/member/photo', ['photo' => UploadedFile::fake()->image('one.jpg', 200, 200)], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('photo', fn ($url) => is_string($url) && $url !== '');
        $first = $member->refresh()->photo_path;
        Storage::disk('public')->assertExists($first);

        $this->authAs($token)->post('/api/member/photo', ['photo' => UploadedFile::fake()->image('two.jpg', 200, 200)], ['Accept' => 'application/json'])
            ->assertOk();
        $second = $member->refresh()->photo_path;
        Storage::disk('public')->assertExists($second);
        Storage::disk('public')->assertMissing($first);

        // the session payload carries it, so the page can show it after a reload
        $this->assertNotNull($this->authAs($token)->getJson('/api/auth/me')->json('user.photo'));

        // only an image is taken
        $this->authAs($token)->post('/api/member/photo', ['photo' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertUnprocessable();
    }

    public function test_the_required_fields_are_enforced_and_no_confirm_tick_is_asked(): void
    {
        $member = $this->newMember();
        $token = $this->apiLogin($member);

        $this->authAs($token)->putJson('/api/member/profile', $this->form([
            'date_of_birth' => '',
            'blood_group' => 'Z+',
            'emergency_contact_phone' => '',
        ]))->assertUnprocessable()
            ->assertJsonValidationErrors(['date_of_birth', 'blood_group', 'emergency_contact_phone'])
            ->assertJsonMissingValidationErrors(['confirmed']);

        $this->assertNull($member->refresh()->profile_completed_at, 'A refused save unlocks nothing.');
    }

    /** A member sets their own password: current one first, a new one that keeps the policy, twice. */
    public function test_a_member_changes_their_own_password(): void
    {
        $member = $this->newMember();
        $token = $this->apiLogin($member);
        $other = $this->apiLogin($member); // a second signed-in device

        // the current password has to be right, the new one has to keep the policy and match
        $this->authAs($token)->putJson('/api/member/password', [
            'current_password' => 'Wrong@123',
            'password' => 'weak',
            'password_confirmation' => 'other',
        ])->assertUnprocessable()->assertJsonValidationErrors(['current_password', 'password', 'password_confirmation']);

        $this->authAs($token)->putJson('/api/member/password', [
            'current_password' => 'Password@123',
            'password' => 'Password@123',
            'password_confirmation' => 'Password@123',
        ])->assertUnprocessable()->assertJsonValidationErrors(['password']);

        $this->authAs($token)->putJson('/api/member/password', [
            'current_password' => 'Password@123',
            'password' => 'Fresh#2027',
            'password_confirmation' => 'Fresh#2027',
        ])->assertOk();

        // the new password signs in, the old one no longer does
        $this->postJson('/api/auth/login', ['login_id' => $member->login_id, 'password' => 'Fresh#2027'])->assertOk();
        $this->postJson('/api/auth/login', ['login_id' => $member->login_id, 'password' => 'Password@123'])->assertStatus(422);

        // this device stays signed in, the other one is signed out
        $this->authAs($token)->getJson('/api/auth/me')->assertOk();
        $this->authAs($other)->getJson('/api/auth/me')->assertUnauthorized();
    }

    public function test_the_org_admin_is_not_a_dining_member_and_never_sees_the_gate(): void
    {
        $canteen = $this->makeCanteen();
        $admin = $this->makeUser($canteen, Role::ORG_ADMIN, ['profile_completed_at' => null]);
        $token = $this->apiLogin($admin);

        $me = $this->authAs($token)->getJson('/api/auth/me')->assertOk();
        $this->assertTrue($me->json('profile_completed'));
        $this->assertSame('/admin/dashboard', $me->json('dashboard'));
        $this->authAs($token)->getJson('/api/member/profile')->assertForbidden();
    }
}
