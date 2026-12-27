<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * Every roster role has a term: the day it started and, for a manager, the day it ends.
 * The Org Admin delegates the manager role from today (never a past day) to a future To date. One manager
 * at a time: the old manager goes back to member from today; a member's role runs to the end of the canteen's subscription. The day after
 * a manager's To date they go back to member on their own and lose the manager module, on
 * their next request, on anyone's request in that canteen, or by the nightly roles:expire run.
 */
class RoleTermTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-26 10:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function rosterRow(array $ctx, User $user): array
    {
        return collect($this->actingAsUser($ctx['admin'])->getJson('/api/admin/users')->assertOk()->json('users'))
            ->firstWhere('id', $user->id);
    }

    public function test_delegating_stores_the_term_and_the_old_manager_starts_a_member_term_today(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, [
                'role' => 'MANAGER', 'role_started_on' => '2026-12-26', 'role_ends_on' => '2027-01-31',
            ])
            ->assertOk()
            ->assertJsonPath('user.role', 'MANAGER')
            ->assertJsonPath('user.role_started_on', '2026-12-26')
            ->assertJsonPath('user.role_ends_on', '2027-01-31');

        $new = $this->rosterRow($ctx, $ctx['member']);
        $this->assertSame(['MANAGER', '2026-12-26', '2027-01-31'], [$new['role'], $new['role_started_on'], $new['role_ends_on']]);

        $old = $this->rosterRow($ctx, $ctx['manager']);
        $this->assertSame(['MEMBER', '2026-12-26', '2027-12-26'], [$old['role'], $old['role_started_on'], $old['role_ends_on']]);

        $this->assertSame(1, User::query()->where('canteen_id', $ctx['canteen']->id)->where('role', 'MANAGER')->count());
    }

    public function test_a_term_that_starts_in_the_past_is_refused(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, [
                'role' => 'MANAGER', 'role_started_on' => '2026-12-25', 'role_ends_on' => '2026-12-31',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role_started_on' => 'The role cannot start in the past.']);

        $this->assertSame(Role::MEMBER, $ctx['member']->fresh()->role);
        $this->assertSame(Role::MANAGER, $ctx['manager']->fresh()->role, 'A refused delegation demoted the manager.');
    }

    public function test_a_term_must_end_on_a_future_day(): void
    {
        $ctx = $this->makeLiveCanteen();

        // in the past, and today itself: the To date is always a day still to come
        foreach (['2026-12-25', '2026-12-26'] as $end) {
            $this->actingAsUser($ctx['admin'])
                ->patchJson('/api/admin/users/'.$ctx['member']->id, [
                    'role' => 'MANAGER', 'role_started_on' => '2026-12-26', 'role_ends_on' => $end,
                ])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['role_ends_on' => 'The role must end on a future day.']);
        }

        $this->assertSame(Role::MEMBER, $ctx['member']->fresh()->role);

        // tomorrow is the first day the role may end on
        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, [
                'role' => 'MANAGER', 'role_started_on' => '2026-12-26', 'role_ends_on' => '2026-12-27',
            ])
            ->assertOk()
            ->assertJsonPath('user.role_ends_on', '2026-12-27');
    }

    public function test_dates_are_only_taken_with_the_manager_role(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['other']->id, ['role_ends_on' => '2027-01-31'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role_ends_on']);
    }

    public function test_delegating_without_dates_starts_today_with_an_open_end(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER'])
            ->assertOk()
            ->assertJsonPath('user.role_started_on', '2026-12-26')
            ->assertJsonPath('user.role_ends_on', null);
    }

    public function test_removing_the_manager_starts_a_member_term_today(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['manager']->forceFill(['role_started_on' => '2026-12-01', 'role_ends_on' => '2027-01-31'])->save();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['manager']->id, ['role' => 'MEMBER'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MEMBER')
            ->assertJsonPath('user.role_started_on', '2026-12-26')
            ->assertJsonPath('user.role_ends_on', '2027-12-26');
    }

    public function test_a_new_account_starts_its_member_term_today(): void
    {
        $ctx = $this->makeLiveCanteen();

        $id = $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/users', [
                'first_name' => 'Hero', 'last_name' => 'Honda', 'role' => 'MEMBER',
                'phone' => '01700000099', 'short_address' => 'House 9',
            ])
            ->assertCreated()
            ->json('user.id');

        $row = $this->rosterRow($ctx, User::query()->findOrFail($id));
        $this->assertSame(['2026-12-26', '2027-12-26'], [$row['role_started_on'], $row['role_ends_on']]);
    }

    public function test_the_day_after_the_to_date_the_manager_is_a_member_and_loses_the_manager_module(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['manager']->forceFill(['role_started_on' => '2026-12-01', 'role_ends_on' => '2026-12-26'])->save();

        // the To date itself is still inside the term
        $this->actingAsUser($ctx['manager'])->getJson('/api/manager/members')->assertOk();

        Carbon::setTestNow('2026-12-27 00:30:00');

        $this->actingAsUser($ctx['manager'])->getJson('/api/manager/members')->assertForbidden();
        $this->actingAsUser($ctx['manager'])->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.role', 'MEMBER');

        $fresh = $ctx['manager']->fresh();
        $this->assertSame(Role::MEMBER, $fresh->role);
        $this->assertSame('2026-12-27', $fresh->role_started_on?->toDateString(), 'The member term starts the day after the To date.');
        $this->assertNull($fresh->role_ends_on);
    }

    public function test_the_admins_roster_shows_an_ended_term_as_member(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['manager']->forceFill(['role_started_on' => '2026-12-01', 'role_ends_on' => '2026-12-25'])->save();

        $row = $this->rosterRow($ctx, $ctx['manager']);
        $this->assertSame(['MEMBER', '2026-12-26', '2027-12-26'], [$row['role'], $row['role_started_on'], $row['role_ends_on']]);
    }

    public function test_an_ended_term_cannot_sign_in_as_manager(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['manager']->forceFill(['role_started_on' => '2026-12-01', 'role_ends_on' => '2026-12-25'])->save();

        $this->postJson('/api/auth/login', ['login_id' => $ctx['manager']->login_id, 'password' => 'Password@123'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MEMBER');
    }

    public function test_the_nightly_run_ends_every_canteens_lapsed_terms(): void
    {
        $first = $this->makeLiveCanteen();
        $second = $this->makeLiveCanteen();
        $first['manager']->forceFill(['role_started_on' => '2026-12-01', 'role_ends_on' => '2026-12-25'])->save();
        $second['manager']->forceFill(['role_started_on' => '2026-12-01', 'role_ends_on' => '2026-12-31'])->save();

        $this->artisan('roles:expire')->assertSuccessful();

        $this->assertSame(Role::MEMBER, $first['manager']->fresh()->role, 'The lapsed term was not ended.');
        $this->assertSame(Role::MANAGER, $second['manager']->fresh()->role, 'A running term was ended.');
    }
}
