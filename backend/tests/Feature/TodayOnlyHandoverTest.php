<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * A manager term starts today and on no other day: the Org Admin cannot set a handover for a later
 * day, so nothing waits to happen and there is nothing to cancel. Handing the role over today makes
 * the picked member manager at once and moves the old manager back to member.
 */
class TodayOnlyHandoverTest extends TestCase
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

    private function delegate(array $ctx, User $user, string $from)
    {
        return $this->actingAsUser($ctx['admin'])->patchJson('/api/admin/users/'.$user->id, [
            'role' => 'MANAGER', 'role_started_on' => $from, 'role_ends_on' => '2027-01-31',
        ]);
    }

    public function test_a_later_start_is_refused_and_nothing_is_scheduled(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->delegate($ctx, $ctx['member'], '2027-01-01')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role_started_on' => 'The role starts today.']);

        $member = $ctx['member']->fresh();
        $this->assertSame(Role::MEMBER, $member->role);
        $this->assertNull($member->scheduled_role_starts_on, 'A later start was kept as a scheduled handover.');
        $this->assertSame(Role::MANAGER, $ctx['manager']->fresh()->role);
    }

    public function test_a_past_start_is_refused(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->delegate($ctx, $ctx['member'], '2026-12-25')->assertStatus(422)->assertJsonValidationErrors(['role_started_on']);
        $this->assertSame(Role::MEMBER, $ctx['member']->fresh()->role);
    }

    public function test_today_hands_the_role_over_at_once_and_the_old_manager_becomes_member(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->delegate($ctx, $ctx['member'], '2026-12-26')->assertOk();

        $this->assertSame(Role::MANAGER, $ctx['member']->fresh()->role);
        $this->assertSame('2027-01-31', $ctx['member']->fresh()->role_ends_on->toDateString());
        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role);
        $this->assertSame(1, User::query()->where('canteen_id', $ctx['canteen']->id)->where('role', Role::MANAGER->value)->count());
    }

    public function test_with_no_start_sent_the_role_moves_twice_in_one_day_on_the_servers_own_today(): void
    {
        // past midnight in Dhaka the server's UTC day is still the day before: the page sends no
        // start, so the server's own today is used and nothing waits for "tomorrow"
        Carbon::setTestNow('2026-12-27 18:30:00');
        $ctx = $this->makeLiveCanteen();
        $send = fn (User $user) => $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$user->id, ['role' => 'MANAGER', 'role_ends_on' => '2027-01-31']);

        $send($ctx['member'])->assertOk();
        $this->assertSame(Role::MANAGER, $ctx['member']->fresh()->role);
        $this->assertSame('2026-12-27', $ctx['member']->fresh()->role_started_on->toDateString());

        // a little later the same day the role moves on again
        $send($ctx['other'])->assertOk();
        $this->assertSame(Role::MANAGER, $ctx['other']->fresh()->role);
        $this->assertSame(Role::MEMBER, $ctx['member']->fresh()->role, 'This morning\'s manager kept the role.');
        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role);
        $this->assertSame(1, User::query()->where('canteen_id', $ctx['canteen']->id)->where('role', Role::MANAGER->value)->count());
    }

    public function test_there_is_no_route_to_cancel_a_handover(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->deleteJson('/api/admin/users/'.$ctx['member']->id.'/scheduled-role')
            ->assertNotFound();
    }
}
