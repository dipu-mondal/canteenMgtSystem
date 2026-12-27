<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * A future start schedules the next manager. Nothing changes until the start day: the current
 * manager keeps the role and the picked member stays a member. On the start day the handover
 * happens on its own (on the next request in that canteen, at sign-in, or by the nightly run):
 * the picked member becomes manager for the scheduled term and the old manager goes back to
 * member from that day, so the canteen still has one manager at a time. A canteen has one
 * upcoming handover; scheduling another replaces it, and the Org Admin can cancel it.
 */
class ScheduledHandoverTest extends TestCase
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

    private function schedule(array $ctx, User $user, string $from, ?string $to = '2027-01-31')
    {
        return $this->actingAsUser($ctx['admin'])->patchJson('/api/admin/users/'.$user->id, array_filter([
            'role' => 'MANAGER', 'role_started_on' => $from, 'role_ends_on' => $to,
        ], fn ($value) => $value !== null));
    }

    private function rosterRow(array $ctx, User $user): array
    {
        return collect($this->actingAsUser($ctx['admin'])->getJson('/api/admin/users')->assertOk()->json('users'))
            ->firstWhere('id', $user->id);
    }

    public function test_a_future_start_schedules_the_handover_and_changes_no_role_yet(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->schedule($ctx, $ctx['member'], '2027-01-01')
            ->assertOk()
            ->assertJsonPath('scheduled', true)
            ->assertJsonPath('user.role', 'MEMBER')
            ->assertJsonPath('user.scheduled_role_starts_on', '2027-01-01')
            ->assertJsonPath('user.scheduled_role_ends_on', '2027-01-31');

        $this->assertSame(Role::MEMBER, $ctx['member']->fresh()->role);
        $this->assertSame(Role::MANAGER, $ctx['manager']->fresh()->role, 'The current manager lost the role before the start day.');

        $row = $this->rosterRow($ctx, $ctx['member']);
        $this->assertSame(['MEMBER', '2027-01-01', '2027-01-31'], [$row['role'], $row['scheduled_role_starts_on'], $row['scheduled_role_ends_on']]);
    }

    public function test_the_current_managers_role_ends_the_day_before_the_handover(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['manager']->forceFill(['role_ends_on' => '2027-03-31'])->save();

        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();
        $this->assertSame('2026-12-31', $this->rosterRow($ctx, $ctx['manager'])['role_ends_on'], 'The manager hands over on the 1st.');

        // a term that ends before the handover keeps its own end
        $ctx['manager']->forceFill(['role_ends_on' => '2026-12-28'])->save();
        $this->assertSame('2026-12-28', $this->rosterRow($ctx, $ctx['manager'])['role_ends_on']);
    }

    public function test_on_the_start_day_the_handover_happens_and_one_manager_remains(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();

        Carbon::setTestNow('2026-12-31 23:00:00');
        $this->assertSame('MANAGER', $this->rosterRow($ctx, $ctx['manager'])['role'], 'The handover came a day early.');

        Carbon::setTestNow('2027-01-01 08:00:00');
        $new = $this->rosterRow($ctx, $ctx['member']);
        $old = $this->rosterRow($ctx, $ctx['manager']);

        $this->assertSame(['MANAGER', '2027-01-01', '2027-01-31', null], [$new['role'], $new['role_started_on'], $new['role_ends_on'], $new['scheduled_role_starts_on']]);
        $this->assertSame(['MEMBER', '2027-01-01'], [$old['role'], $old['role_started_on']]);
        $this->assertSame(1, User::query()->where('canteen_id', $ctx['canteen']->id)->where('role', 'MANAGER')->count());
    }

    public function test_the_old_manager_loses_the_manager_module_on_the_start_day(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();

        $this->actingAsUser($ctx['manager'])->getJson('/api/manager/members')->assertOk();

        Carbon::setTestNow('2027-01-01 08:00:00');
        $this->actingAsUser($ctx['manager'])->getJson('/api/manager/members')->assertForbidden();
        $this->actingAsUser($ctx['member'])->getJson('/api/manager/members')->assertOk();
    }

    public function test_the_new_manager_signs_in_as_manager_on_the_start_day(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();

        Carbon::setTestNow('2027-01-01 08:00:00');
        $this->postJson('/api/auth/login', ['login_id' => $ctx['member']->login_id, 'password' => 'Password@123'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MANAGER');
    }

    public function test_the_nightly_run_applies_every_canteens_due_handovers(): void
    {
        $first = $this->makeLiveCanteen();
        $second = $this->makeLiveCanteen();
        $this->schedule($first, $first['member'], '2027-01-01')->assertOk();
        $this->schedule($second, $second['member'], '2027-01-05')->assertOk();

        Carbon::setTestNow('2027-01-01 00:01:00');
        $this->artisan('roles:expire')->assertSuccessful();

        $this->assertSame(Role::MANAGER, $first['member']->fresh()->role, 'A due handover was not applied.');
        $this->assertSame(Role::MEMBER, $first['manager']->fresh()->role);
        $this->assertSame(Role::MEMBER, $second['member']->fresh()->role, 'A handover was applied before its day.');
    }

    public function test_a_handover_whose_term_has_also_run_out_ends_at_once(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01', '2027-01-03')->assertOk();

        Carbon::setTestNow('2027-01-10 08:00:00');
        $this->artisan('roles:expire')->assertSuccessful();

        $member = $ctx['member']->fresh();
        $this->assertSame(Role::MEMBER, $member->role, 'The term ended on the 3rd, so the role ended too.');
        $this->assertSame('2027-01-04', $member->role_started_on->toDateString());
        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role, 'The old manager handed over on the 1st.');
    }

    public function test_a_canteen_has_one_upcoming_handover_and_a_new_one_replaces_it(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();
        $this->schedule($ctx, $ctx['other'], '2027-02-01', '2027-02-28')->assertOk();

        $this->assertNull($this->rosterRow($ctx, $ctx['member'])['scheduled_role_starts_on'], 'The first handover was not replaced.');
        $this->assertSame('2027-02-01', $this->rosterRow($ctx, $ctx['other'])['scheduled_role_starts_on']);
    }

    public function test_the_end_of_a_scheduled_term_comes_after_its_start(): void
    {
        $ctx = $this->makeLiveCanteen();

        foreach (['2027-01-05', '2027-01-10'] as $end) {
            $this->schedule($ctx, $ctx['member'], '2027-01-10', $end)
                ->assertStatus(422)
                ->assertJsonValidationErrors(['role_ends_on' => 'The role must end after it starts.']);
        }

        $this->assertNull($ctx['member']->fresh()->scheduled_role_starts_on);
    }

    public function test_a_past_start_is_still_refused(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->schedule($ctx, $ctx['member'], '2026-12-25')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role_started_on' => 'The role cannot start in the past.']);
    }

    public function test_the_current_manager_cannot_be_scheduled_again(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->schedule($ctx, $ctx['manager'], '2027-01-01')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role_started_on' => 'This account is already the manager.']);
    }

    public function test_the_admin_can_cancel_the_upcoming_handover(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();

        $this->actingAsUser($ctx['admin'])
            ->deleteJson('/api/admin/users/'.$ctx['member']->id.'/scheduled-role')
            ->assertOk()
            ->assertJsonPath('user.scheduled_role_starts_on', null);

        Carbon::setTestNow('2027-01-01 08:00:00');
        $this->assertSame('MEMBER', $this->rosterRow($ctx, $ctx['member'])['role'], 'A cancelled handover still happened.');
        $this->assertSame('MANAGER', $this->rosterRow($ctx, $ctx['manager'])['role']);
    }

    public function test_another_canteens_admin_cannot_cancel_it(): void
    {
        $ctx = $this->makeLiveCanteen();
        $stranger = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();

        $this->actingAsUser($stranger['admin'])
            ->deleteJson('/api/admin/users/'.$ctx['member']->id.'/scheduled-role')
            ->assertStatus(404);

        $this->assertSame('2027-01-01', $ctx['member']->fresh()->scheduled_role_starts_on?->toDateString());
    }

    public function test_deactivating_the_next_manager_cancels_the_handover(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['status' => 'INACTIVE'])
            ->assertOk()
            ->assertJsonPath('user.scheduled_role_starts_on', null);

        Carbon::setTestNow('2027-01-01 08:00:00');
        $this->assertSame('MANAGER', $this->rosterRow($ctx, $ctx['manager'])['role']);
    }

    public function test_delegating_today_clears_that_accounts_own_schedule(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->schedule($ctx, $ctx['member'], '2027-01-01')->assertOk();
        $this->schedule($ctx, $ctx['member'], '2026-12-26')->assertOk()->assertJsonPath('user.role', 'MANAGER');

        $this->assertNull($ctx['member']->fresh()->scheduled_role_starts_on);
    }
}
