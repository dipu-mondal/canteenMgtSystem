<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\BazarCategory;
use App\Models\StaffMember;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The Org Admin's Overview: besides the month's money and the subscription, the dashboard carries
 * the canteen at a glance: the active and inactive members, who manages it and until when, how
 * many staff work there, and how long the bazar lists are. Each count is the admin's own canteen.
 */
class OrgAdminOverviewTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
    }

    public function test_the_overview_counts_the_canteen_at_a_glance(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['manager']->forceFill(['name' => 'Karim Mia', 'role_started_on' => '2026-06-01', 'role_ends_on' => '2026-12-31'])->save();
        $this->makeUser($ctx['canteen'], Role::MEMBER, ['status' => 'INACTIVE']);

        foreach (['ACTIVE', 'ACTIVE', 'INACTIVE'] as $index => $status) {
            StaffMember::query()->create([
                'canteen_id' => $ctx['canteen']->id, 'first_name' => 'Staff', 'last_name' => (string) $index, 'job' => 'CLEANER',
                'phone' => '0171', 'short_address' => 'Road', 'joined_on' => '2026-06-01', 'status' => $status,
            ]);
        }
        $grocery = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Grocery']);
        $this->bazarItem($ctx['canteen'])->forceFill(['bazar_category_id' => $grocery->id])->save();
        $this->bazarItem($ctx['canteen'], 'Eggs');
        $this->bazarUnit($ctx['canteen']);

        // another canteen's people and lists stay out of the counts
        $other = $this->makeLiveCanteen();
        $this->bazarItem($other['canteen'], 'Fish');

        $this->actingAsUser($ctx['admin'])->getJson('/api/dashboard')
            ->assertOk()
            ->assertJsonPath('overview.members.active', 3)
            ->assertJsonPath('overview.members.inactive', 1)
            ->assertJsonPath('overview.manager.name', 'Karim Mia')
            ->assertJsonPath('overview.manager.since', '2026-06-01')
            ->assertJsonPath('overview.manager.until', '2026-12-31')
            ->assertJsonPath('overview.staff.active', 2)
            ->assertJsonPath('overview.staff.inactive', 1)
            ->assertJsonPath('overview.bazar.items', 2)
            ->assertJsonPath('overview.bazar.categories', 1)
            ->assertJsonPath('overview.bazar.units', 1);
    }

    public function test_a_canteen_with_no_manager_says_so(): void
    {
        $canteen = $this->makeCanteen();
        $admin = $this->makeUser($canteen, Role::ORG_ADMIN);

        $this->actingAsUser($admin)->getJson('/api/dashboard')
            ->assertOk()
            ->assertJsonPath('overview.manager', null)
            ->assertJsonPath('overview.members.active', 0)
            ->assertJsonPath('overview.staff.active', 0)
            ->assertJsonPath('overview.bazar.items', 0);
    }

    public function test_the_overview_splits_staff_by_job_and_items_by_category(): void
    {
        $ctx = $this->makeLiveCanteen();
        $staff = fn (string $job, string $status = 'ACTIVE', ?string $title = null) => StaffMember::query()->create([
            'canteen_id' => $ctx['canteen']->id, 'first_name' => 'Staff', 'last_name' => $job, 'job' => $job, 'job_title' => $title,
            'phone' => '0171', 'short_address' => 'Road', 'joined_on' => '2026-06-01', 'status' => $status,
        ]);
        $staff('CLEANER');
        $staff('MAIN_CHEF');
        $staff('CLEANER');
        $staff('OTHER', 'ACTIVE', 'Guard');
        $staff('HELPER_CHEF', 'INACTIVE');

        $grocery = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Grocery']);
        $fish = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Fish']);
        $this->bazarItem($ctx['canteen'], 'Rice')->forceFill(['bazar_category_id' => $grocery->id])->save();
        $this->bazarItem($ctx['canteen'], 'Dal')->forceFill(['bazar_category_id' => $grocery->id])->save();
        $this->bazarItem($ctx['canteen'], 'Rui')->forceFill(['bazar_category_id' => $fish->id])->save();
        $this->bazarItem($ctx['canteen'], 'Salt');

        // active staff only, in the form's job order, an Other job by its own name
        $this->actingAsUser($ctx['admin'])->getJson('/api/dashboard')
            ->assertOk()
            ->assertJsonPath('overview.staff.jobs', [
                ['label' => 'Main chef', 'count' => 1],
                ['label' => 'Cleaner', 'count' => 2],
                ['label' => 'Guard', 'count' => 1],
            ])
            // most items first, the uncategorised last
            ->assertJsonPath('overview.bazar.by_category', [
                ['label' => 'Grocery', 'count' => 2],
                ['label' => 'Fish', 'count' => 1],
                ['label' => 'No category', 'count' => 1],
            ]);
    }

    public function test_the_overview_gives_the_free_year_as_the_subscription_period(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ctx['canteen']->forceFill(['free_until' => '2027-01-15 09:00:00', 'subscription_expires_at' => null])->save();

        $this->actingAsUser($ctx['admin'])->getJson('/api/dashboard')
            ->assertOk()
            ->assertJsonPath('overview.subscription.starts_on', '2026-01-15')
            ->assertJsonPath('overview.subscription.ends_on', '2027-01-15');
    }
}
