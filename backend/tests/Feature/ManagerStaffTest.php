<?php

namespace Tests\Feature;

use App\Models\Canteen;
use App\Models\StaffMember;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * Staff salary: the Org Admin adds the staff, the manager sets what each active staff member is
 * paid a month. The manager sees the active staff only, changes the salary and nothing else, and
 * only within the manager's own canteen.
 */
class ManagerStaffTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
    }

    private function staff(Canteen $canteen, array $overrides = []): StaffMember
    {
        return StaffMember::query()->create(array_merge([
            'canteen_id' => $canteen->id,
            'first_name' => 'Abdul',
            'last_name' => 'Karim',
            'job' => 'MAIN_CHEF',
            'phone' => '01711111111',
            'short_address' => 'House 3, Station Road',
            'joined_on' => '2026-06-01',
            'status' => 'ACTIVE',
        ], $overrides));
    }

    public function test_the_manager_sees_the_active_staff_with_their_salary(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->staff($ctx['canteen'], ['monthly_salary' => 15000]);
        $this->staff($ctx['canteen'], ['first_name' => 'Rahim', 'job' => 'CLEANER']);
        $this->staff($ctx['canteen'], ['first_name' => 'Gone', 'status' => 'INACTIVE', 'monthly_salary' => 9000]);
        $this->staff($this->makeLiveCanteen()['canteen'], ['first_name' => 'Stranger']);

        $this->actingAsUser($ctx['manager']);
        $this->getJson('/api/manager/staff')
            ->assertOk()
            ->assertJsonCount(2, 'staff')
            ->assertJsonPath('staff.0.name', 'Abdul Karim')
            ->assertJsonPath('staff.0.job_label', 'Main chef')
            ->assertJsonPath('staff.0.monthly_salary', 15000)
            ->assertJsonPath('staff.1.name', 'Rahim Karim')
            ->assertJsonPath('staff.1.monthly_salary', null);
    }

    public function test_the_manager_sets_and_clears_a_salary_and_nothing_else(): void
    {
        $ctx = $this->makeLiveCanteen();
        $member = $this->staff($ctx['canteen']);

        $this->actingAsUser($ctx['manager']);
        $this->patchJson("/api/manager/staff/{$member->id}", [
            'monthly_salary' => 12000,
            'phone' => '000',
            'status' => 'INACTIVE',
            'job' => 'CLEANER',
        ])
            ->assertOk()
            ->assertJsonPath('staff.monthly_salary', 12000)
            ->assertJsonPath('staff.phone', '01711111111')
            ->assertJsonPath('staff.job_label', 'Main chef');
        $this->assertSame('ACTIVE', $member->refresh()->status);

        $this->patchJson("/api/manager/staff/{$member->id}", ['monthly_salary' => null])
            ->assertOk()
            ->assertJsonPath('staff.monthly_salary', null);
    }

    public function test_a_salary_is_a_sum_of_taka_not_below_zero(): void
    {
        $ctx = $this->makeLiveCanteen();
        $member = $this->staff($ctx['canteen']);

        $this->actingAsUser($ctx['manager']);
        foreach ([-1, 'abc'] as $bad) {
            $this->patchJson("/api/manager/staff/{$member->id}", ['monthly_salary' => $bad])
                ->assertStatus(422)->assertJsonValidationErrors(['monthly_salary']);
        }
    }

    public function test_an_inactive_staff_members_salary_is_not_the_managers_to_change(): void
    {
        $ctx = $this->makeLiveCanteen();
        $member = $this->staff($ctx['canteen'], ['status' => 'INACTIVE']);

        $this->actingAsUser($ctx['manager']);
        $this->patchJson("/api/manager/staff/{$member->id}", ['monthly_salary' => 5000])->assertStatus(404);
        $this->assertNull($member->refresh()->monthly_salary);
    }

    public function test_another_canteens_manager_cannot_change_a_salary(): void
    {
        $ctx = $this->makeLiveCanteen();
        $member = $this->staff($ctx['canteen']);

        $this->actingAsUser($this->makeLiveCanteen()['manager']);
        $this->patchJson("/api/manager/staff/{$member->id}", ['monthly_salary' => 5000])->assertStatus(404);
        $this->assertNull($member->refresh()->monthly_salary);
    }

    public function test_only_the_manager_sets_salaries(): void
    {
        $ctx = $this->makeLiveCanteen();
        $member = $this->staff($ctx['canteen']);

        foreach (['admin', 'member'] as $who) {
            $this->actingAsUser($ctx[$who]);
            $this->getJson('/api/manager/staff')->assertForbidden();
            $this->patchJson("/api/manager/staff/{$member->id}", ['monthly_salary' => 5000])->assertForbidden();
        }
        $this->assertNull($member->refresh()->monthly_salary);
    }
}
