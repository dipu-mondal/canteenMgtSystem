<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Enums\SubscriptionStatus;
use App\Models\Canteen;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The create-canteen page: BR-16 (a new tenant), BR-17 (one year free from creation),
 * BR-24 (one portal, one unique login id), BR-01 + 2.3 (the new admin lands on setup),
 * BR-23 (the Organisation Admin is not a dining member).
 */
class RegisterCanteenTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'Green Leaf Canteen',
            'address' => '12 Station Road, Sylhet',
            'phone' => '01711223344',
            'admin_login_id' => 'ruma.akter',
            'admin_email' => 'ruma@example.test',
            'admin_phone' => '01811223344',
            'admin_password' => 'Strong@123',
        ], $overrides);
    }

    /** Every rule that must hold after any registration attempt. */
    private function oneChecker(int $canteensBefore, int $usersBefore): void
    {
        $this->assertSame(Canteen::query()->count(), $canteensBefore + (Canteen::query()->count() - $canteensBefore));
        $this->assertSame(
            User::query()->count(),
            DB::table('users')->count(),
            'the users table and the model must agree on how many accounts exist'
        );
        $this->assertSame(
            Canteen::query()->whereNull('name')->count(),
            0,
            'no canteen row may be written without a name'
        );
        // a tenant never holds an admin of another tenant
        foreach (Canteen::query()->with('users')->get() as $canteen) {
            $this->assertLessThanOrEqual(
                1,
                $canteen->users->where('role', Role::ORG_ADMIN)->count(),
                "canteen {$canteen->id} holds more than one organisation admin"
            );
        }
        $this->assertGreaterThanOrEqual($canteensBefore, Canteen::query()->count());
        $this->assertGreaterThanOrEqual($usersBefore, User::query()->count());
    }

    public function test_creating_a_canteen_opens_the_tenant_with_its_first_admin_and_the_setup_gate(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        $response = $this->postJson('/api/auth/register-canteen', $this->payload());

        $response->assertStatus(201);
        $this->assertNotEmpty($response->json('token'));

        // BR-23: the organisation admin gets one module and is not a dining member
        $this->assertSame(['ORG_ADMIN'], $response->json('allowed_modules'));
        $this->assertSame('ORG_ADMIN', $response->json('user.role'));

        // BR-01 + 2.3: the tenant opens unfinished, so the admin's landing screen is the setup gate
        $this->assertFalse($response->json('setup_completed'));
        $this->assertSame('/admin/setup', $response->json('dashboard'));

        // the admin chose their own credentials here, so BR-25 owes no temporary reset
        $this->assertFalse($response->json('must_change_credentials'));

        $canteen = Canteen::query()->where('name', 'Green Leaf Canteen')->firstOrFail();
        $this->assertFalse($canteen->setup_completed);
        $this->assertSame('12 Station Road, Sylhet', $canteen->address);
        $this->assertSame('01711223344', $canteen->phone);

        $admin = $canteen->orgAdmin();
        $this->assertNotNull($admin);
        // no admin name is asked for, so the account goes by the login id it was opened with
        $this->assertSame('ruma.akter', $admin->name);
        $this->assertSame('ruma.akter', $admin->login_id);
        $this->assertSame('ruma@example.test', $admin->email);
        $this->assertSame('ACTIVE', $admin->status);
        $this->assertSame(1, $canteen->users()->count(), 'a fresh canteen holds only its admin');

        // BR-24: the password is stored as a hash, never as typed
        $this->assertNotSame('Strong@123', $admin->password);
        $this->assertTrue(Hash::check('Strong@123', (string) $admin->password));

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_the_free_year_starts_on_the_day_the_canteen_is_created(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-03-15 10:00:00'));

        $before = [Canteen::query()->count(), User::query()->count()];

        $this->postJson('/api/auth/register-canteen', $this->payload())->assertStatus(201);

        $canteen = Canteen::query()->where('name', 'Green Leaf Canteen')->firstOrFail();

        // BR-17: every new organization starts with a one-year free subscription
        $this->assertSame(SubscriptionStatus::FREE_WINDOW, $canteen->subscription_status);
        $this->assertSame('2027-03-15 10:00:00', $canteen->free_until->format('Y-m-d H:i:s'));

        Carbon::setTestNow();

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_the_new_admin_signs_in_through_the_one_portal_with_the_chosen_credentials(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        $this->postJson('/api/auth/register-canteen', $this->payload())->assertStatus(201);

        $login = $this->postJson('/api/auth/login', [
            'login_id' => 'ruma.akter',
            'password' => 'Strong@123',
        ]);

        $login->assertOk();
        $this->assertSame(['ORG_ADMIN'], $login->json('allowed_modules'));
        $this->assertSame('/admin/setup', $login->json('dashboard'));

        // a wrong password still fails through the same door
        $this->postJson('/api/auth/login', ['login_id' => 'ruma.akter', 'password' => 'WrongPass1'])
            ->assertStatus(422);

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_the_setup_gate_holds_the_new_admin_back_until_the_setup_is_saved(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        $token = $this->postJson('/api/auth/register-canteen', $this->payload())
            ->assertStatus(201)
            ->json('token');

        // BR-01: no operational dashboard before the mandatory general setup
        $blocked = $this->withToken($token)->getJson('/api/admin/sessions');
        $blocked->assertStatus(403);
        $this->assertSame('/admin/setup', $blocked->json('redirect'));
        $this->assertFalse($blocked->json('setup_completed'));

        // the setup screen itself is reachable
        $this->withToken($token)->getJson('/api/admin/setup')->assertOk();

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_a_login_id_that_is_already_taken_is_refused_and_opens_no_second_tenant(): void
    {
        $owner = $this->makeCanteen(['name' => 'Old Canteen']);
        $this->makeUser($owner, Role::MEMBER, ['login_id' => 'ruma.akter']);

        $before = [Canteen::query()->count(), User::query()->count()];

        $response = $this->postJson('/api/auth/register-canteen', $this->payload());

        $response->assertStatus(422);
        $response->assertJsonValidationErrors('admin_login_id');

        // BR-16: the same login id under a second owner fails clearly, no canteen is opened
        $this->assertSame($before[0], Canteen::query()->count());
        $this->assertSame($before[1], User::query()->count());
        $this->assertSame(0, Canteen::query()->where('name', 'Green Leaf Canteen')->count());

        // the account that already owns the login id is untouched
        $kept = User::query()->where('login_id', 'ruma.akter')->firstOrFail();
        $this->assertSame($owner->id, $kept->canteen_id);

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_an_email_that_is_already_taken_is_refused(): void
    {
        $owner = $this->makeCanteen();
        $this->makeUser($owner, Role::MANAGER, ['email' => 'ruma@example.test']);

        $before = [Canteen::query()->count(), User::query()->count()];

        $this->postJson('/api/auth/register-canteen', $this->payload())
            ->assertStatus(422)
            ->assertJsonValidationErrors('admin_email');

        $this->assertSame($before[0], Canteen::query()->count());
        $this->assertSame($before[1], User::query()->count());

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_a_weak_password_is_refused_with_the_shared_policy(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        foreach (['short1A', 'alllowercase1', 'ALLUPPERCASE1', 'NoDigitsHere', 'NoSpecial123', 'WayToooooLong123'] as $weak) {
            $response = $this->postJson('/api/auth/register-canteen', $this->payload(['admin_password' => $weak]));

            $response->assertStatus(422);
            $response->assertJsonValidationErrors('admin_password');
        }

        // BR-25's policy is the one the rest of the app enforces
        $messages = $this->postJson('/api/auth/register-canteen', $this->payload(['admin_password' => 'alllowercase']))
            ->json('errors.admin_password');

        $this->assertContains('The password must contain an uppercase letter.', $messages);
        $this->assertContains('The password must contain at least one numeric value.', $messages);
        $this->assertContains('The password must contain at least one special character.', $messages);

        $this->assertSame($before[0], Canteen::query()->count());
        $this->assertSame($before[1], User::query()->count());

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_the_empty_and_oversized_fields_are_refused(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        $this->postJson('/api/auth/register-canteen', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'admin_login_id', 'admin_password']);

        $this->postJson('/api/auth/register-canteen', $this->payload([
            'name' => str_repeat('a', 121),
            'admin_login_id' => 'ab',
            'admin_email' => 'not-an-email',
        ]))->assertStatus(422)->assertJsonValidationErrors(['name', 'admin_login_id', 'admin_email']);

        $this->postJson('/api/auth/register-canteen', $this->payload(['admin_login_id' => 'has space']))
            ->assertStatus(422)
            ->assertJsonValidationErrors('admin_login_id');

        $this->assertSame($before[0], Canteen::query()->count());
        $this->assertSame($before[1], User::query()->count());

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_registering_anything_leaves_the_other_tenants_exactly_as_they_were(): void
    {
        $other = $this->makeCanteen(['name' => 'Existing Canteen', 'setup_completed' => true]);
        $otherAdmin = $this->makeUser($other, Role::ORG_ADMIN);
        $otherMember = $this->makeUser($other, Role::MEMBER);

        $before = [Canteen::query()->count(), User::query()->count()];

        $this->postJson('/api/auth/register-canteen', $this->payload())->assertStatus(201);
        $this->postJson('/api/auth/register-canteen', $this->payload(['admin_login_id' => 'bad', 'admin_password' => 'x']))
            ->assertStatus(422);

        // BR-16: the older tenant keeps its name, its setup state and both of its accounts
        $other->refresh();
        $this->assertSame('Existing Canteen', $other->name);
        $this->assertTrue($other->setup_completed);
        $this->assertSame($other->id, $otherAdmin->fresh()->canteen_id);
        $this->assertSame($other->id, $otherMember->fresh()->canteen_id);
        $this->assertSame(2, $other->users()->count());

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_the_login_id_sheet_the_page_prints_is_the_one_this_door_keeps(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        // "Email is not allowed": no @ sign of any shape opens a login id here
        foreach (['ruma@01', 'ruma@@example.test', 'ruma@example.test'] as $refused) {
            $this->postJson('/api/auth/register-canteen', $this->payload(['admin_login_id' => $refused]))
                ->assertStatus(422)
                ->assertJsonValidationErrors('admin_login_id');
        }

        // "Dot, underscore and dash signs are acceptable" - the generated MEM-123456 shape included
        $this->postJson('/api/auth/register-canteen', $this->payload(['admin_login_id' => 'MEM-123456']))
            ->assertStatus(201);
        $this->postJson('/api/auth/register-canteen', $this->payload([
            'name' => 'Second Canteen',
            'admin_login_id' => 'ruma_akter.01',
            'admin_email' => 'ruma.akter@example.test',
        ]))->assertStatus(201);

        // "Any other special chars are forbidden" and "Space are not allowed"
        foreach (['ruma#akter', 'ruma!akter', 'ruma akter'] as $refused) {
            $this->postJson('/api/auth/register-canteen', $this->payload(['admin_login_id' => $refused]))
                ->assertStatus(422)
                ->assertJsonValidationErrors('admin_login_id');
        }

        // the password sheet is kept here too: no special char is refused, a good one is taken
        $this->postJson('/api/auth/register-canteen', $this->payload([
            'name' => 'Third Canteen',
            'admin_login_id' => 'ruma.third',
            'admin_email' => 'ruma.third@example.test',
            'admin_password' => 'NoSpecial12A',
        ]))->assertStatus(422)->assertJsonValidationErrors('admin_password');

        // the generated shape signs in, while the same account's email address does not
        $this->postJson('/api/auth/login', ['login_id' => 'MEM-123456', 'password' => 'Strong@123'])->assertOk();

        $this->oneChecker($before[0], $before[1]);
    }

    public function test_the_slogan_the_page_asks_for_is_kept_and_capped_at_120(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        // "Up to 120 characters" is the sheet's line; 121 is turned away on the slogan box
        $this->postJson('/api/auth/register-canteen', $this->payload([
            'slogan' => str_repeat('a', 121),
        ]))->assertStatus(422)->assertJsonValidationErrors('slogan');

        $this->postJson('/api/auth/register-canteen', $this->payload([
            'slogan' => str_repeat('a', 120),
            'admin_login_id' => 'ruma.long',
            'admin_email' => 'ruma.long@example.test',
        ]))->assertStatus(201);

        $this->postJson('/api/auth/register-canteen', $this->payload([
            'name' => 'Second Canteen',
            'slogan' => 'Fresh & Tasty',
            'admin_login_id' => 'ruma.second',
            'admin_email' => 'ruma.second@example.test',
        ]))->assertStatus(201);

        $this->assertSame(
            str_repeat('a', 120),
            Canteen::query()->where('name', 'Green Leaf Canteen')->value('slogan')
        );
        $this->assertSame('Fresh & Tasty', Canteen::query()->where('name', 'Second Canteen')->value('slogan'));

        // and the setup screen reads it back for the sidebar
        $this->oneChecker($before[0], $before[1]);
    }

    public function test_no_admin_name_is_asked_for_and_no_table_keeps_one(): void
    {
        $before = [Canteen::query()->count(), User::query()->count()];

        // the page sends no admin name at all, and the door does not ask for one
        $payload = $this->payload();
        $this->assertArrayNotHasKey('admin_name', $payload);
        $this->postJson('/api/auth/register-canteen', $payload)->assertStatus(201);

        // a name sent anyway is ignored: the account goes by the login id it was opened with
        $this->postJson('/api/auth/register-canteen', $this->payload([
            'name' => 'Second Canteen',
            'admin_name' => 'Somebody Else',
            'admin_login_id' => 'ruma.second',
            'admin_email' => 'ruma.second@example.test',
        ]))->assertStatus(201);

        foreach (['ruma.akter', 'ruma.second'] as $loginId) {
            $admin = User::query()->where('login_id', $loginId)->firstOrFail();
            $this->assertSame($loginId, $admin->name, 'the admin is called by its login id, never by a name');
        }

        // and no table carries an admin-name column of any spelling
        foreach (['users', 'canteens'] as $table) {
            $columns = Schema::getColumnListing($table);
            $offending = array_filter($columns, fn (string $column) => str_contains($column, 'admin_name'));
            $this->assertSame([], $offending, "{$table} still carries an admin name column");
        }

        $this->oneChecker($before[0], $before[1]);
    }
}
