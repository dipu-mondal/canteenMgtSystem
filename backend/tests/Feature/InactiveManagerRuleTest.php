<?php

namespace Tests\Feature;

use App\Enums\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * An inactive account cannot take the manager role. The Role delegation page offers no button for
 * one, and the api refuses it too: the account's status after the update is what counts, so a
 * request that activates the account and hands it the role in one go is fine, and one that hands
 * the role while switching the account off is refused. A refusal changes nobody's role.
 */
class InactiveManagerRuleTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    public function test_an_inactive_member_cannot_be_made_manager(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['member']->forceFill(['status' => 'INACTIVE'])->save();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role' => 'An inactive account cannot be the manager.']);

        $this->assertSame(Role::MEMBER, $ctx['member']->fresh()->role, 'The inactive member took the role.');
        $this->assertSame(Role::MANAGER, $ctx['manager']->fresh()->role, 'The manager lost the role on a refused change.');
    }

    public function test_the_role_cannot_be_handed_over_while_switching_the_account_off(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER', 'status' => 'INACTIVE'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['role']);

        $fresh = $ctx['member']->fresh();
        $this->assertSame(Role::MEMBER, $fresh->role, 'The member took the role.');
        $this->assertSame('ACTIVE', $fresh->status, 'A refused request still switched the account off.');
        $this->assertSame(Role::MANAGER, $ctx['manager']->fresh()->role, 'The manager lost the role on a refused change.');
    }

    public function test_activating_an_account_and_making_it_manager_in_one_request_is_allowed(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['member']->forceFill(['status' => 'INACTIVE'])->save();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER', 'status' => 'ACTIVE'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MANAGER');

        $this->assertSame(Role::MANAGER, $ctx['member']->fresh()->role);
        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role, 'The old manager kept the role.');
    }

    public function test_an_inactive_manager_can_still_be_moved_back_to_member(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['manager']->forceFill(['status' => 'INACTIVE'])->save();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['manager']->id, ['role' => 'MEMBER'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MEMBER');
    }

    public function test_an_active_member_can_still_be_made_manager(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MANAGER');
    }
}
