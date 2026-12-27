<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * A canteen's roster carries one Manager. Handing the role to one account — from the add sheet or
 * from the update sheet — takes it away from whoever held it before: every other manager of that
 * canteen falls back to a plain Member. Another canteen's manager is never touched, and demoting
 * the manager leaves the roster with none at all.
 */
class SingleManagerRuleTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /**
     * The one checker: one manager at most on this canteen's roster, every other account is a
     * member or the admin, and no row was lost on the way.
     */
    private function assertOneManager(array $ctx): void
    {
        $managers = User::query()
            ->where('canteen_id', $ctx['canteen']->id)
            ->where('role', Role::MANAGER->value)
            ->get();

        $this->assertLessThanOrEqual(1, $managers->count(), 'More than one manager stands on the roster.');
        $this->assertSame(
            $managers->count(),
            $managers->whereIn('id', [
                $ctx['manager']->id,
                $ctx['member']->id,
                $ctx['other']->id,
                $ctx['admin']->id,
            ])->count(),
            'A manager appeared out of nowhere: the roster gained an account.'
        );

        $roster = collect($this->actingAsUser($ctx['admin'])->getJson('/api/admin/users')->assertOk()->json('users'))
            ->where('role', '!=', 'ORG_ADMIN');

        $this->assertSame(
            $roster->where('role', 'MANAGER')->count(),
            $managers->count(),
            'The roster the api lists does not agree with the stored managers.'
        );
        $this->assertSame(
            $roster->count(),
            $roster->pluck('id')->unique()->count(),
            'The same account appears twice in the roster.'
        );
    }

    public function test_promoting_a_member_to_manager_drops_the_old_manager_to_member(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MANAGER');

        $this->assertSame(Role::MANAGER, $ctx['member']->fresh()->role, 'The picked member did not become manager.');
        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role, 'The old manager kept the role.');
        $this->assertSame(Role::MEMBER, $ctx['other']->fresh()->role, 'An untouched member changed role.');
        $this->assertSame(Role::ORG_ADMIN, $ctx['admin']->fresh()->role, 'The admin changed role.');

        $this->assertOneManager($ctx);
    }

    public function test_another_canteens_manager_is_never_touched(): void
    {
        $ctx = $this->makeLiveCanteen();

        $neighbour = $this->makeCanteen(['name' => 'Other Canteen']);
        $theirManager = $this->makeUser($neighbour, Role::MANAGER);
        $theirMember = $this->makeUser($neighbour, Role::MEMBER);

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER'])
            ->assertOk();

        $this->assertSame(Role::MANAGER, $theirManager->fresh()->role, 'A neighbour canteen lost its manager.');
        $this->assertSame(Role::MEMBER, $theirMember->fresh()->role, 'A neighbour canteen member changed role.');
        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role, 'The old manager kept the role.');

        $this->assertOneManager($ctx);
        $this->assertSame(
            1,
            User::query()->where('canteen_id', $neighbour->id)->where('role', Role::MANAGER->value)->count(),
            'The neighbour canteen no longer has its one manager.'
        );
    }

    public function test_adding_an_account_as_manager_also_leaves_one_manager(): void
    {
        $ctx = $this->makeLiveCanteen();

        $created = $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/users', [
                'first_name' => 'Hero',
                'last_name' => 'Honda',
                'phone' => '+8801700000009',
                'short_address' => 'House 9, Road 9',
                'login_id' => '',
                'password' => '',
                'role' => 'MANAGER',
                'status' => 'ACTIVE',
            ])
            ->assertCreated()
            ->assertJsonPath('user.role', 'MANAGER')
            ->json('user');

        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role, 'The manager on the roster kept the role.');
        $this->assertSame(
            1,
            User::query()->where('canteen_id', $ctx['canteen']->id)->where('role', Role::MANAGER->value)->count(),
            'The roster stands with two managers.'
        );
        $this->assertSame(Role::MANAGER, User::query()->findOrFail($created['id'])->role, 'The new account is no manager.');
    }

    public function test_promoting_the_manager_again_changes_nobody(): void
    {
        $ctx = $this->makeLiveCanteen();

        $before = User::query()->orderBy('id')->pluck('role', 'id');

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['manager']->id, ['role' => 'MANAGER'])
            ->assertOk();

        $this->assertEquals($before, User::query()->orderBy('id')->pluck('role', 'id'), 'A repeated promotion moved a role.');
        $this->assertOneManager($ctx);
    }

    public function test_demoting_the_manager_leaves_no_manager_and_touches_nobody_else(): void
    {
        $ctx = $this->makeLiveCanteen();

        $other = $ctx['other']->fresh();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['manager']->id, ['role' => 'MEMBER'])
            ->assertOk()
            ->assertJsonPath('user.role', 'MEMBER');

        $this->assertSame(0, User::query()->where('canteen_id', $ctx['canteen']->id)->where('role', Role::MANAGER->value)->count(), 'A manager stands where none was asked for.');

        $after = $ctx['other']->fresh();
        $this->assertSame($other->role, $after->role, 'A member changed role.');
        $this->assertSame($other->phone, $after->phone, 'A member changed phone.');
        $this->assertSame($other->email, $after->email, 'A member changed email.');
        $this->assertSame($other->status, $after->status, 'A member changed status.');

        $this->assertOneManager($ctx);
    }

    public function test_the_update_sheet_still_keeps_its_own_fields_when_it_promotes(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->patchJson('/api/admin/users/'.$ctx['member']->id, [
                'role' => 'MANAGER',
                'phone' => '+8801711111111',
                'email' => 'promoted@test.local',
                'short_address' => 'House 4, Road 4',
            ])
            ->assertOk();

        $promoted = $ctx['member']->fresh();
        $this->assertSame(Role::MANAGER, $promoted->role, 'The promoted member is no manager.');
        $this->assertSame('+8801711111111', $promoted->phone, 'The phone did not travel with the promotion.');
        $this->assertSame('promoted@test.local', $promoted->email, 'The email did not travel with the promotion.');
        $this->assertSame('House 4, Road 4', $promoted->short_address, 'The address did not travel with the promotion.');
        $this->assertSame(Role::MEMBER, $ctx['manager']->fresh()->role, 'The old manager kept the role.');

        $this->assertOneManager($ctx);
    }
}
