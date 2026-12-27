<?php

namespace Tests\Feature;

use App\Models\StaffMember;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * Staff Management: the Org Admin keeps the canteen's staff (main chef, helper chef, bazarkari,
 * cleaner, or another job named in words). A staff member is a record, not a sign-in account: no
 * user id, no password. A new staff member joins active; the update sheet changes the job, phone,
 * address and status, while the name, NID and joining day stay as written. The salary is the
 * manager's (see ManagerStaffTest): the admin's add and update never touch it. Each canteen
 * sees and changes only its own staff.
 */
class StaffMemberTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'first_name' => 'Abdul',
            'last_name' => 'Karim',
            'job' => 'MAIN_CHEF',
            'phone' => '01711111111',
            'short_address' => 'House 3, Station Road',
            'nid' => '1990123456789',
            'joined_on' => '2026-06-01',
        ], $overrides);
    }

    public function test_the_admin_adds_a_staff_member_who_joins_active(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $this->postJson('/api/admin/staff', $this->payload())
            ->assertStatus(201)
            ->assertJsonPath('staff.name', 'Abdul Karim')
            ->assertJsonPath('staff.job', 'MAIN_CHEF')
            ->assertJsonPath('staff.job_label', 'Main chef')
            ->assertJsonPath('staff.status', 'ACTIVE')
            ->assertJsonPath('staff.joined_on', '2026-06-01')
            ->assertJsonMissingPath('staff.monthly_salary');

        $staff = StaffMember::query()->sole();
        $this->assertSame($ctx['canteen']->id, $staff->canteen_id);
        $this->assertNull($staff->deactivated_on);
    }

    public function test_the_list_holds_the_canteens_staff_newest_first_with_the_jobs_on_offer(): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/staff', $this->payload())->assertStatus(201);
        $this->postJson('/api/admin/staff', $this->payload(['first_name' => 'Rina', 'last_name' => 'Begum', 'job' => 'CLEANER']))
            ->assertStatus(201);

        $this->actingAsUser($other['admin']);
        $this->postJson('/api/admin/staff', $this->payload(['first_name' => 'Elsewhere']))->assertStatus(201);

        $this->actingAsUser($ctx['admin']);
        $list = $this->getJson('/api/admin/staff')->assertOk();
        $this->assertSame(['Rina Begum', 'Abdul Karim'], array_column($list->json('staff'), 'name'));
        $this->assertSame(
            [
                ['value' => 'MAIN_CHEF', 'label' => 'Main chef'],
                ['value' => 'HELPER_CHEF', 'label' => 'Helper chef'],
                ['value' => 'BAZARKARI', 'label' => 'Bazarkari'],
                ['value' => 'CLEANER', 'label' => 'Cleaner'],
                ['value' => 'OTHER', 'label' => 'Other'],
            ],
            $list->json('jobs'),
        );
    }

    public function test_another_job_is_named_in_words(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $this->postJson('/api/admin/staff', $this->payload(['job' => 'OTHER']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['job_title']);

        $this->postJson('/api/admin/staff', $this->payload(['job' => 'OTHER', 'job_title' => '  Guard ']))
            ->assertStatus(201)
            ->assertJsonPath('staff.job_label', 'Guard');

        // a named job drops any title sent with it
        $this->postJson('/api/admin/staff', $this->payload(['first_name' => 'Tuhin', 'job' => 'HELPER_CHEF', 'job_title' => 'Ignored']))
            ->assertStatus(201)
            ->assertJsonPath('staff.job_title', null)
            ->assertJsonPath('staff.job_label', 'Helper chef');
    }

    public function test_a_staff_member_needs_a_name_a_job_a_phone_and_an_address(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        foreach (['first_name', 'last_name', 'job', 'phone', 'short_address'] as $field) {
            $payload = $this->payload();
            unset($payload[$field]);
            $this->postJson('/api/admin/staff', $payload)->assertStatus(422)->assertJsonValidationErrors([$field]);
        }

        $this->postJson('/api/admin/staff', $this->payload(['job' => 'PILOT']))
            ->assertStatus(422)->assertJsonValidationErrors(['job']);
        $this->postJson('/api/admin/staff', $this->payload(['joined_on' => '2026-06-11']))
            ->assertStatus(422)->assertJsonValidationErrors(['joined_on' => 'The joining day cannot be in the future.']);

        $this->assertSame(0, StaffMember::query()->count());
    }

    public function test_the_joining_day_defaults_to_today_and_the_nid_is_optional(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $payload = $this->payload();
        unset($payload['joined_on'], $payload['nid']);
        $this->postJson('/api/admin/staff', $payload)
            ->assertStatus(201)
            ->assertJsonPath('staff.joined_on', '2026-06-10')
            ->assertJsonPath('staff.nid', null);
    }

    public function test_the_update_changes_the_job_phone_address_and_status_only(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);
        $id = $this->postJson('/api/admin/staff', $this->payload())->json('staff.id');

        $this->patchJson("/api/admin/staff/{$id}", [
            'job' => 'BAZARKARI',
            'phone' => '01799999999',
            'short_address' => 'Flat 2, Lake Road',
            'status' => 'INACTIVE',
            // written once: these never change on update
            'first_name' => 'Changed',
            'nid' => '000',
            'joined_on' => '2026-01-01',
        ])
            ->assertOk()
            ->assertJsonPath('staff.job_label', 'Bazarkari')
            ->assertJsonPath('staff.phone', '01799999999')
            ->assertJsonPath('staff.short_address', 'Flat 2, Lake Road')
            ->assertJsonMissingPath('staff.monthly_salary')
            ->assertJsonPath('staff.status', 'INACTIVE')
            ->assertJsonPath('staff.deactivated_on', '2026-06-10')
            ->assertJsonPath('staff.name', 'Abdul Karim')
            ->assertJsonPath('staff.nid', '1990123456789')
            ->assertJsonPath('staff.joined_on', '2026-06-01');

        // back to active: the deactivation day is cleared
        $this->patchJson("/api/admin/staff/{$id}", ['status' => 'ACTIVE'])
            ->assertOk()
            ->assertJsonPath('staff.status', 'ACTIVE')
            ->assertJsonPath('staff.deactivated_on', null);
    }

    public function test_another_canteens_admin_cannot_update_a_staff_member(): void
    {
        $ctx = $this->makeLiveCanteen();
        $stranger = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);
        $id = $this->postJson('/api/admin/staff', $this->payload())->json('staff.id');

        $this->actingAsUser($stranger['admin']);
        $this->patchJson("/api/admin/staff/{$id}", ['status' => 'INACTIVE'])->assertStatus(404);
        $this->assertSame('ACTIVE', StaffMember::query()->sole()->status);
    }

    public function test_only_the_admin_keeps_the_staff(): void
    {
        $ctx = $this->makeLiveCanteen();

        foreach (['manager', 'member'] as $who) {
            $this->actingAsUser($ctx[$who]);
            $this->getJson('/api/admin/staff')->assertForbidden();
            $this->postJson('/api/admin/staff', $this->payload())->assertForbidden();
        }
        $this->assertSame(0, StaffMember::query()->count());
    }
}
