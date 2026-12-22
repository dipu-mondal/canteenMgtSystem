<?php

namespace Tests\Feature;

use App\Enums\BookingStatus;
use App\Enums\SessionStatus;
use App\Models\MealBooking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** BR-03 booking, BR-04 pricing, BR-05 cut-offs, BR-06 acceptance lock, BR-07 carry-over. */
class MealBookingTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** Session for 2026-06, three members on the roster, "now" = 2026-06-10 08:00. */
    private function scenario(): array
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        return $this->makeLiveCanteen();
    }

    public function test_a_member_books_up_to_three_portions_per_slot(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        $response = $this->postJson('/api/member/bookings', [
            'meal_date' => '2026-06-12',
            'breakfast' => 2,
            'lunch' => 3,
            'dinner' => 0,
        ])->assertStatus(201);

        $booking = MealBooking::query()->where('user_id', $ctx['member']->id)->firstOrFail();
        $this->assertSame(2, (int) $booking->breakfast_qty);
        $this->assertSame(3, (int) $booking->lunch_qty);
        $this->assertSame(0, (int) $booking->dinner_qty);
        $this->assertSame(BookingStatus::PENDING, $booking->status);

        // 2 x 40 + 3 x 70 + 0 x 65 = 290
        $this->assertSame(290.0, (float) $response->json('daily_payable.meal_cost'));
        $this->assertSame(290.0, (float) $response->json('statement.meal_cost'));
        $this->assertSame(290.0, (float) $booking->fresh()->mealCost());

        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_more_than_three_portions_is_rejected(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 4])
            ->assertStatus(422);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => -1])
            ->assertStatus(422);

        $this->assertSame(0, MealBooking::query()->count());
    }

    public function test_a_disabled_slot_cannot_be_booked(): void
    {
        $ctx = $this->scenario();
        $ctx['canteen']->forceFill(['dinner_enabled' => false])->save();

        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'dinner' => 1])
            ->assertStatus(422);

        // The other slots still work.
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'lunch' => 1])
            ->assertStatus(201);
    }

    public function test_past_dates_and_dates_outside_the_session_are_locked(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-09', 'lunch' => 1])
            ->assertStatus(422);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-07-02', 'lunch' => 1])
            ->assertStatus(422);

        $this->assertSame(0, MealBooking::query()->count());
    }

    public function test_the_cutoff_locks_that_slot_only(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        // Dinner for the 12th closes at 15:00 on the 12th.
        $this->travelTo(Carbon::parse('2026-06-12 15:05:00'));

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'dinner' => 1])
            ->assertStatus(422);

        // Breakfast for the 13th closes at 22:00 on the 12th, so it is still open.
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'breakfast' => 1])
            ->assertStatus(201);

        $this->travelTo(Carbon::parse('2026-06-12 22:05:00'));
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'breakfast' => 2])
            ->assertStatus(422);
    }

    public function test_an_unlocked_slot_can_still_be_edited_after_another_slot_locks(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 1, 'dinner' => 1])
            ->assertStatus(201);

        $this->travelTo(Carbon::parse('2026-06-13 09:30:00'));

        // Lunch is locked (09:00), dinner is not (15:00).
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 2, 'dinner' => 1])
            ->assertStatus(422);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 1, 'dinner' => 2])
            ->assertStatus(200);

        $booking = MealBooking::query()->where('user_id', $ctx['member']->id)->firstOrFail();
        $this->assertSame(2, (int) $booking->dinner_qty);
        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_accepted_meals_lock_against_member_edits_and_cancellations(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 2])->assertStatus(201);
        $booking = MealBooking::query()->where('user_id', $ctx['member']->id)->firstOrFail();

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/meals/accept', ['date' => '2026-06-13'])->assertOk();
        $this->assertSame(BookingStatus::ACCEPTED, $booking->fresh()->status);

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 3])
            ->assertStatus(423);
        $this->deleteJson('/api/member/bookings/'.$booking->id)->assertStatus(423);

        $this->assertSame(2, (int) $booking->fresh()->lunch_qty);
        $this->assertSame(BookingStatus::ACCEPTED, $booking->fresh()->status);
    }

    public function test_a_manager_cancellation_carries_the_accepted_value_forward(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/fixed-costs', ['title' => 'Cook', 'monthly_amount' => 3000])
            ->assertStatus(201);

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 2])->assertStatus(201);
        $booking = MealBooking::query()->where('user_id', $ctx['member']->id)->firstOrFail();

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/meals/accept', ['date' => '2026-06-13'])->assertOk();
        $this->postJson('/api/manager/bookings/'.$booking->id.'/cancel')->assertOk();

        $booking->refresh();
        $this->assertSame(BookingStatus::CANCELLED, $booking->status);
        $this->assertSame(140.0, (float) $booking->carry_over_amount);

        $this->actingAsUser($ctx['member']);
        $statement = $this->getJson('/api/member/ledger')->assertOk()->json('statement');
        $this->assertSame(0.0, (float) $statement['meal_cost']);
        $this->assertSame(140.0, (float) $statement['carry_over_credit']);
        $this->assertSame(
            round((float) $statement['fixed_cost_share'] - 140, 2),
            round((float) $statement['total_payable'], 2)
        );

        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_a_member_can_cancel_a_pending_booking_before_the_cutoff_without_carry_over(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 1])->assertStatus(201);
        $booking = MealBooking::query()->where('user_id', $ctx['member']->id)->firstOrFail();

        $this->deleteJson('/api/member/bookings/'.$booking->id)->assertOk();

        $booking->refresh();
        $this->assertSame(BookingStatus::CANCELLED, $booking->status);
        $this->assertSame(0.0, (float) $booking->carry_over_amount);
        $this->assertSame(0.0, (float) $this->getJson('/api/member/ledger')->json('statement.meal_cost'));
    }

    public function test_a_member_cannot_touch_another_members_booking(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 1])->assertStatus(201);
        $booking = MealBooking::query()->where('user_id', $ctx['member']->id)->firstOrFail();

        $this->actingAsUser($ctx['other']);
        $this->deleteJson('/api/member/bookings/'.$booking->id)->assertStatus(404);

        $this->assertSame(BookingStatus::PENDING, $booking->fresh()->status);
    }

    public function test_a_closed_session_refuses_new_bookings(): void
    {
        $ctx = $this->scenario();
        $ctx['session']->forceFill(['status' => SessionStatus::CLOSED])->save();

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 1])
            ->assertStatus(409);
    }

    public function test_managers_see_pending_and_accepted_counts_for_a_day(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 2])->assertStatus(201);

        $this->actingAsUser($ctx['other']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-13', 'lunch' => 1, 'dinner' => 1])->assertStatus(201);

        $this->actingAsUser($ctx['manager']);
        $meals = $this->getJson('/api/manager/meals?date=2026-06-13')->assertOk();

        $rows = collect($meals->json('bookings'));
        $this->assertCount(2, $rows);
        $this->assertSame(2, (int) $meals->json('summary.pending'));
        $this->assertSame(0, (int) $meals->json('summary.lunch'));

        $this->postJson('/api/manager/meals/accept', ['date' => '2026-06-13'])->assertOk();

        $accepted = $this->getJson('/api/manager/meals?date=2026-06-13')->assertOk();
        $this->assertSame(0, (int) $accepted->json('summary.pending'));
        $this->assertSame(2, (int) $accepted->json('summary.accepted'));
        $this->assertSame(3, (int) $accepted->json('summary.lunch'));
        $this->assertSame(1, (int) $accepted->json('summary.dinner'));
    }
}
