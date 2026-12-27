<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * A member's role end: an active member's role runs as long as the canteen's subscription does,
 * so its end is the canteen's paid-through date (the later of the free year's end and the paid
 * expiry). An inactive member's role ended the day the account was deactivated. A manager's role
 * end stays the To date the Org Admin set on the Role delegation sheet.
 */
class MemberRoleEndTest extends TestCase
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

    public function test_an_active_members_role_ends_with_the_canteens_subscription(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => '2027-12-21 09:32:26', 'subscription_expires_at' => null])->save();

        $row = $this->rosterRow($ctx, $ctx['member']);
        $this->assertSame(['ACTIVE', '2027-12-21', null], [$row['status'], $row['role_ends_on'], $row['deactivated_on']]);
    }

    public function test_a_paid_expiry_later_than_the_free_year_is_the_end(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => '2027-01-31 00:00:00', 'subscription_expires_at' => '2028-01-31 00:00:00'])->save();

        $this->assertSame('2028-01-31', $this->rosterRow($ctx, $ctx['member'])['role_ends_on']);
    }

    public function test_deactivating_a_member_ends_the_role_that_day_and_reactivating_clears_it(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => '2027-12-21 09:32:26'])->save();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['status' => 'INACTIVE'])
            ->assertOk()
            ->assertJsonPath('user.deactivated_on', '2026-12-26')
            ->assertJsonPath('user.role_ends_on', '2026-12-26');

        $row = $this->rosterRow($ctx, $ctx['member']);
        $this->assertSame(['INACTIVE', '2026-12-26', '2026-12-26'], [$row['status'], $row['role_ends_on'], $row['deactivated_on']]);

        // saving the same inactive account again on a later day keeps the day it was deactivated
        Carbon::setTestNow('2026-12-28 10:00:00');
        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['status' => 'INACTIVE', 'phone' => '01700000077'])
            ->assertOk()
            ->assertJsonPath('user.deactivated_on', '2026-12-26');

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['status' => 'ACTIVE'])
            ->assertOk()
            ->assertJsonPath('user.deactivated_on', null)
            ->assertJsonPath('user.role_ends_on', '2027-12-21');
    }

    public function test_an_account_created_inactive_is_deactivated_the_day_it_is_created(): void
    {
        $ctx = $this->makeLiveCanteen();

        $id = $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/users', [
                'first_name' => 'Hero', 'last_name' => 'Honda', 'role' => 'MEMBER', 'status' => 'INACTIVE',
                'phone' => '01700000099', 'short_address' => 'House 9',
            ])
            ->assertCreated()
            ->json('user.id');

        $row = $this->rosterRow($ctx, User::query()->findOrFail($id));
        $this->assertSame(['2026-12-26', '2026-12-26'], [$row['role_ends_on'], $row['deactivated_on']]);
    }

    public function test_a_managers_role_end_stays_the_to_date(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, [
                'role' => 'MANAGER', 'role_started_on' => '2026-12-26', 'role_ends_on' => '2027-01-31',
            ])
            ->assertOk()
            ->assertJsonPath('user.role_ends_on', '2027-01-31');

        $this->assertSame('2027-01-31', $this->rosterRow($ctx, $ctx['member'])['role_ends_on']);
    }
}
