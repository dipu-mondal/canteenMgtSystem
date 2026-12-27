<?php

namespace Tests\Feature;

use App\Models\MealBooking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** Meal Management: the Org Admin's max meals per slot, cut-offs and advance booking window. */
class MealManagementTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** Session for 2026-06, "now" = 2026-06-10 08:00 (before the 09:00 lunch cut-off). */
    private function scenario(array $canteenRules = []): array
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
        $ctx = $this->makeLiveCanteen();

        if ($canteenRules !== []) {
            $ctx['canteen']->forceFill($canteenRules)->save();
        }

        return $ctx;
    }

    public function test_quantity_above_admin_max_is_rejected(): void
    {
        $ctx = $this->scenario(['max_meals_per_slot' => ['breakfast' => 3, 'lunch' => 2, 'dinner' => 3]]);
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 3])
            ->assertStatus(422)
            ->assertJsonValidationErrors('lunch');

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 2])
            ->assertStatus(201);
    }

    public function test_admin_can_raise_max_above_three(): void
    {
        $ctx = $this->scenario(['max_meals_per_slot' => ['breakfast' => 3, 'lunch' => 5, 'dinner' => 3]]);
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 5])
            ->assertStatus(201);
    }

    public function test_advance_zero_allows_today_only(): void
    {
        $ctx = $this->scenario(['advance_booking_days' => 0]);
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-10', 'lunch' => 1])
            ->assertStatus(201);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'lunch' => 1])
            ->assertStatus(422)
            ->assertJsonValidationErrors('meal_date');
    }

    public function test_advance_window_is_inclusive(): void
    {
        $ctx = $this->scenario(['advance_booking_days' => 2]);
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 1])
            ->assertStatus(201);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 1])
            ->assertStatus(422)
            ->assertJsonValidationErrors('meal_date');
    }

    public function test_past_dates_stay_locked(): void
    {
        $ctx = $this->scenario(['advance_booking_days' => 5]);
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-09', 'lunch' => 1])
            ->assertStatus(422)
            ->assertJsonValidationErrors('meal_date');
    }

    public function test_date_after_month_end_reports_the_session_month(): void
    {
        $this->travelTo(Carbon::parse('2026-06-29 08:00:00'));
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['member']);

        $response = $this->postJson('/api/member/bookings', ['meal_date' => '2026-07-01', 'lunch' => 1])
            ->assertStatus(422);

        $this->assertStringContainsString('session month', $response->json('errors.meal_date.0'));
    }

    public function test_lowered_max_does_not_block_editing_other_slots(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 3, 'dinner' => 1])
            ->assertStatus(201);

        $ctx['canteen']->forceFill(['max_meals_per_slot' => ['breakfast' => 3, 'lunch' => 2, 'dinner' => 3]])->save();

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 3, 'dinner' => 2])
            ->assertStatus(200);

        $booking = MealBooking::query()->where('user_id', $ctx['member']->id)->firstOrFail();
        $this->assertSame(3, (int) $booking->lunch_qty);
        $this->assertSame(2, (int) $booking->dinner_qty);
    }

    public function test_member_session_reports_rules(): void
    {
        $ctx = $this->scenario(['max_meals_per_slot' => ['breakfast' => 1, 'lunch' => 4, 'dinner' => 2]]);
        $this->actingAsUser($ctx['member']);

        $this->getJson('/api/member/session')
            ->assertOk()
            ->assertJsonPath('rules.max_meals.breakfast', 1)
            ->assertJsonPath('rules.max_meals.lunch', 4)
            ->assertJsonPath('rules.max_meals.dinner', 2)
            ->assertJsonPath('rules.advance_booking_days', 7)
            ->assertJsonPath('rules.last_bookable_date', '2026-06-17');
    }

    public function test_admin_reads_defaults(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $this->getJson('/api/admin/meal-settings')
            ->assertOk()
            ->assertJsonPath('advance_booking_days', 7)
            ->assertJsonPath('slots.lunch.enabled', true)
            ->assertJsonPath('slots.lunch.max_meals', 3)
            ->assertJsonPath('slots.lunch.cutoff.time', '09:00')
            ->assertJsonPath('slots.lunch.cutoff.offset_days', 0)
            ->assertJsonPath('slots.breakfast.cutoff.offset_days', -1)
            ->assertJsonPath('session.month_year', '2026-06');
    }

    public function test_admin_saves_rules_and_cutoffs(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $this->putJson('/api/admin/meal-settings', [
            'advance_booking_days' => 0,
            'max_meals' => ['breakfast' => 1, 'lunch' => 6, 'dinner' => 2],
            'cutoffs' => [
                'breakfast' => ['time' => '21:30', 'offset_days' => -1],
                'lunch' => ['time' => '10:30', 'offset_days' => 0],
                'dinner' => ['time' => '16:00', 'offset_days' => 0],
            ],
        ])->assertOk()
            ->assertJsonPath('advance_booking_days', 0)
            ->assertJsonPath('slots.lunch.max_meals', 6)
            ->assertJsonPath('slots.lunch.cutoff.time', '10:30');

        $canteen = $ctx['canteen']->fresh();
        $this->assertSame(0, $canteen->advance_booking_days);
        $this->assertSame(6, $canteen->maxMealsFor(\App\Enums\MealSlot::LUNCH));
        $this->assertSame('10:30', $ctx['session']->fresh()->cutoffs_json['lunch']['time']);
        $this->assertSame(-1, (int) $ctx['session']->fresh()->cutoffs_json['breakfast']['offset_days']);
    }

    public function test_invalid_values_are_rejected(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $bad = [
            ['max_meals' => ['lunch' => 0]],
            ['max_meals' => ['lunch' => 11]],
            ['advance_booking_days' => 32],
            ['advance_booking_days' => -1],
            ['cutoffs' => ['lunch' => ['time' => '25:00', 'offset_days' => 0]]],
            ['cutoffs' => ['lunch' => ['time' => '09:00', 'offset_days' => 1]]],
        ];

        foreach ($bad as $body) {
            $this->putJson('/api/admin/meal-settings', array_merge(['advance_booking_days' => 3], $body))
                ->assertStatus(422);
        }

        $this->assertSame(7, $ctx['canteen']->fresh()->advanceBookingDays());
    }

    public function test_booking_window_saves_on_its_own(): void
    {
        $ctx = $this->scenario(['max_meals_per_slot' => ['breakfast' => 2, 'lunch' => 4, 'dinner' => 1]]);
        $this->actingAsUser($ctx['admin']);

        $this->putJson('/api/admin/meal-settings', ['advance_booking_days' => 2])
            ->assertOk()
            ->assertJsonPath('advance_booking_days', 2)
            ->assertJsonPath('slots.lunch.max_meals', 4)
            ->assertJsonPath('slots.lunch.cutoff.time', '09:00');

        $canteen = $ctx['canteen']->fresh();
        $this->assertSame(['breakfast' => 2, 'lunch' => 4, 'dinner' => 1], $canteen->max_meals_per_slot);
        $this->assertTrue($canteen->breakfast_enabled);
    }

    public function test_meal_slots_save_on_their_own_and_turn_slots_off(): void
    {
        $ctx = $this->scenario(['advance_booking_days' => 4]);
        $this->actingAsUser($ctx['admin']);

        $this->putJson('/api/admin/meal-settings', [
            'enabled' => ['breakfast' => false, 'lunch' => true, 'dinner' => true],
            'max_meals' => ['breakfast' => 3, 'lunch' => 2, 'dinner' => 3],
        ])->assertOk()
            ->assertJsonPath('slots.breakfast.enabled', false)
            ->assertJsonPath('slots.lunch.enabled', true)
            ->assertJsonPath('slots.lunch.max_meals', 2)
            ->assertJsonPath('advance_booking_days', 4);

        $canteen = $ctx['canteen']->fresh();
        $this->assertFalse($canteen->breakfast_enabled);
        $this->assertTrue($canteen->dinner_enabled);
        $this->assertSame(4, $canteen->advance_booking_days);

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'breakfast' => 1])
            ->assertStatus(422)
            ->assertJsonValidationErrors('breakfast');
        $this->getJson('/api/member/session')->assertJsonPath('enabled_slots', ['lunch', 'dinner']);
    }

    public function test_at_least_one_meal_slot_stays_on(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $this->putJson('/api/admin/meal-settings', [
            'enabled' => ['breakfast' => false, 'lunch' => false, 'dinner' => false],
        ])->assertStatus(422)
            ->assertJsonValidationErrors('enabled');

        $this->assertTrue($ctx['canteen']->fresh()->lunch_enabled);
    }

    public function test_member_and_manager_cannot_use_meal_settings(): void
    {
        $ctx = $this->scenario();

        foreach (['member', 'manager'] as $who) {
            $this->actingAsUser($ctx[$who]);
            $this->getJson('/api/admin/meal-settings')->assertStatus(403);
            $this->putJson('/api/admin/meal-settings', ['advance_booking_days' => 1])->assertStatus(403);
        }
    }

    public function test_read_without_open_session(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
        $canteen = $this->makeCanteen();
        $admin = $this->makeUser($canteen, \App\Enums\Role::ORG_ADMIN);
        $this->actingAsUser($admin);

        $this->getJson('/api/admin/meal-settings')
            ->assertOk()
            ->assertJsonPath('session', null)
            ->assertJsonPath('slots.lunch.cutoff', null);

        $this->putJson('/api/admin/meal-settings', ['advance_booking_days' => 2])
            ->assertOk();

        $this->assertSame(2, $canteen->fresh()->advance_booking_days);
    }

    /** The setup form no longer sends cut-offs: re-saving it keeps Meal Management's, a first setup gets defaults. */
    public function test_setup_without_cutoffs_keeps_meal_management_cutoffs(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $this->putJson('/api/admin/meal-settings', [
            'advance_booking_days' => 3,
            'cutoffs' => ['lunch' => ['time' => '10:30', 'offset_days' => 0]],
        ])->assertOk();

        $setup = [
            '_method' => 'PUT',
            'name' => 'Test Canteen',
            'phone' => '01700000000',
            'address' => 'Mirpur 10, Mirpur, Dhaka, Dhaka',
            'division' => 'Dhaka', 'district' => 'Dhaka', 'thana' => 'Mirpur', 'area' => 'Mirpur 10',
            'breakfast_rate' => '40', 'lunch_rate' => '70', 'dinner_rate' => '65',
        ];

        $this->post('/api/admin/setup', $setup + ['month_year' => '2026-06'])->assertOk();
        $this->assertSame('10:30', $ctx['session']->fresh()->cutoffs_json['lunch']['time']);

        $fresh = $this->makeCanteen(['setup_completed' => false]);
        $this->actingAsUser($this->makeUser($fresh, \App\Enums\Role::ORG_ADMIN));
        $this->post('/api/admin/setup', $setup + ['month_year' => '2026-06'])->assertOk();

        $session = $fresh->sessions()->firstOrFail();
        $this->assertSame('09:00', $session->cutoffs_json['lunch']['time']);
        $this->assertSame('22:00', $session->cutoffs_json['breakfast']['time']);
    }

    public function test_last_bookable_date_stops_at_month_end(): void
    {
        $this->travelTo(Carbon::parse('2026-06-28 08:00:00'));
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['member']);

        $this->getJson('/api/member/session')
            ->assertOk()
            ->assertJsonPath('rules.last_bookable_date', '2026-06-30');
    }
}
