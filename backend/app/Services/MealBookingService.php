<?php

namespace App\Services;

use App\Enums\BookingStatus;
use App\Enums\MealSlot;
use App\Models\Canteen;
use App\Models\MealBooking;
use App\Models\CanteenSession;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * BR-03 scheduling, BR-05 cut-offs, BR-06 acceptance lock, BR-07 carry-over.
 */
class MealBookingService
{
    public function __construct(private readonly LedgerService $ledger) {}

    /** BR-03 / BR-05: create or update today's/future booking for a member. */
    public function store(
        CanteenSession $session,
        User $member,
        Carbon $mealDate,
        array $quantities,
        ?Carbon $now = null
    ): MealBooking {
        $now ??= Carbon::now();

        $this->assertSessionOpen($session);
        $this->assertDateInSession($session, $mealDate);
        $this->assertNotPast($mealDate, $now);
        $this->assertWithinAdvanceWindow($session, $mealDate, $now);

        $existing = $this->findBooking($session, $member, $mealDate);

        $quantities = $this->normaliseQuantities($session, $quantities, $existing);
        $this->assertSlotsEnabled($session, $quantities);

        if ($existing !== null) {
            $this->assertEditableByMember($existing, $quantities, $session, $mealDate, $now);
        } else {
            $this->assertBeforeCutoff($session, $mealDate, array_keys(array_filter($quantities)), $now);
        }

        return DB::transaction(function () use ($session, $member, $mealDate, $quantities, $existing) {
            if ($existing === null) {
                return $session->bookings()->create([
                    'user_id' => $member->id,
                    'meal_date' => $mealDate->toDateString(),
                    'breakfast_qty' => $quantities['breakfast'],
                    'lunch_qty' => $quantities['lunch'],
                    'dinner_qty' => $quantities['dinner'],
                    'status' => BookingStatus::PENDING->value,
                    'carry_over_amount' => 0,
                ]);
            }

            $existing->fill([
                'breakfast_qty' => $quantities['breakfast'],
                'lunch_qty' => $quantities['lunch'],
                'dinner_qty' => $quantities['dinner'],
            ])->save();

            return $existing->refresh();
        });
    }

    /** BR-06: manager confirms pending meals for the kitchen headcount. */
    public function accept(MealBooking $booking, User $manager): MealBooking
    {
        $this->assertSessionOpen($booking->session);

        if ($booking->status === BookingStatus::CANCELLED) {
            throw ValidationException::withMessages([
                'booking' => ['A cancelled booking cannot be accepted.'],
            ]);
        }

        $booking->forceFill([
            'status' => BookingStatus::ACCEPTED->value,
            'accepted_at' => Carbon::now(),
            'accepted_by' => $manager->id,
        ])->save();

        return $booking->refresh();
    }

    /** Bulk acceptance for a date: returns the accepted bookings. */
    public function acceptAllForDate(CanteenSession $session, Carbon $date, User $manager): array
    {
        return DB::transaction(function () use ($session, $date, $manager) {
            $pending = $session->bookings()
                ->whereDate('meal_date', $date->toDateString())
                ->where('status', BookingStatus::PENDING->value)
                ->lockForUpdate()
                ->get();

            return $pending->map(fn (MealBooking $b) => $this->accept($b, $manager))->all();
        });
    }

    /**
     * BR-06: accepted meals lock against member edits - the member may only
     * cancel a still-pending booking, and only before that slot's cut-off.
     */
    public function cancelByMember(MealBooking $booking, ?Carbon $now = null): MealBooking
    {
        $now ??= Carbon::now();

        $this->assertSessionOpen($booking->session);

        if ($booking->status === BookingStatus::ACCEPTED) {
            abort(423, 'This meal is already accepted and locked. Ask the Manager to approve a cancellation.');
        }

        $slots = $this->slotsWithQuantity($booking);
        $this->assertBeforeCutoff($booking->session, $booking->meal_date, $slots, $now);

        $booking->forceFill([
            'status' => BookingStatus::CANCELLED->value,
            'cancelled_at' => $now,
            'carry_over_amount' => 0,
        ])->save();

        return $booking->refresh();
    }

    /**
     * BR-07: manager-approved post-acceptance cancellation carries the
     * unconsumed meal value forward as a credit on the member's ledger.
     */
    public function cancelByManager(MealBooking $booking, User $manager, ?Carbon $now = null): MealBooking
    {
        $now ??= Carbon::now();

        $this->assertSessionOpen($booking->session);

        if ($booking->status === BookingStatus::CANCELLED) {
            throw ValidationException::withMessages([
                'booking' => ['This booking is already cancelled.'],
            ]);
        }

        $wasAccepted = $booking->status === BookingStatus::ACCEPTED;
        $carryOver = $wasAccepted ? $booking->mealCost() : 0.0;

        $booking->forceFill([
            'status' => BookingStatus::CANCELLED->value,
            'cancelled_at' => $now,
            'carry_over_amount' => $carryOver,
        ])->save();

        return $booking->refresh();
    }

    public function findBooking(CanteenSession $session, User $member, Carbon $date): ?MealBooking
    {
        return $session->bookings()
            ->where('user_id', $member->id)
            ->whereDate('meal_date', $date->toDateString())
            ->first();
    }

    /** BR-05: all requested slots must still be before their cut-off. */
    public function assertBeforeCutoff(CanteenSession $session, Carbon $mealDate, array $slots, ?Carbon $now = null): void
    {
        $now ??= Carbon::now();
        $blocked = [];

        foreach ($slots as $slotKey) {
            $slot = MealSlot::tryFrom((string) $slotKey);

            if ($slot === null) {
                continue;
            }

            $cutoff = $session->cutoffFor($slot, $mealDate);

            if ($cutoff !== null && $now->greaterThanOrEqualTo($cutoff)) {
                $blocked[] = $slot->value;
            }
        }

        if ($blocked !== []) {
            throw ValidationException::withMessages([
                'meal_date' => ['The cut-off time has passed for: '.implode(', ', $blocked).'.'],
            ]);
        }
    }

    private function assertEditableByMember(
        MealBooking $booking,
        array $quantities,
        CanteenSession $session,
        Carbon $mealDate,
        Carbon $now
    ): void {
        if ($booking->status === BookingStatus::ACCEPTED) {
            abort(423, 'Accepted meals are locked; the Manager must approve any change.');
        }

        if ($booking->status === BookingStatus::CANCELLED) {
            throw ValidationException::withMessages([
                'booking' => ['This booking was cancelled. Ask the Manager to reopen it.'],
            ]);
        }

        $changed = [];

        foreach ([MealSlot::BREAKFAST, MealSlot::LUNCH, MealSlot::DINNER] as $slot) {
            $column = $slot->qtyColumn();

            if (($quantities[$slot->value] ?? 0) !== (int) $booking->{$column}) {
                $changed[] = $slot->value;
            }
        }

        if ($changed === []) {
            return;
        }

        $this->assertBeforeCutoff($session, $mealDate, $changed, $now);
    }

    /**
     * Meal Management: each slot is capped at the Org Admin's max meals per day. A slot the member
     * leaves unchanged on an existing booking is not re-checked, so lowering the max never blocks
     * editing the other slots of a booking made under the old rule.
     */
    private function normaliseQuantities(CanteenSession $session, array $input, ?MealBooking $existing = null): array
    {
        $canteen = $session->canteen;
        $quantities = [];

        foreach ([MealSlot::BREAKFAST, MealSlot::LUNCH, MealSlot::DINNER] as $slot) {
            $value = $input[$slot->value] ?? 0;

            if (! is_numeric($value) || (int) $value != $value) {
                throw ValidationException::withMessages([
                    $slot->value => ["{$slot->value} quantity must be a whole number."],
                ]);
            }

            $qty = (int) $value;
            $max = $canteen?->maxMealsFor($slot) ?? Canteen::DEFAULT_MAX_MEALS;
            $unchanged = $existing !== null && $qty === (int) $existing->{$slot->qtyColumn()};

            if ($qty < 0 || ($qty > $max && ! $unchanged)) {
                throw ValidationException::withMessages([
                    $slot->value => ["{$slot->value} quantity must be between 0 and {$max} meals."],
                ]);
            }

            $quantities[$slot->value] = $qty;
        }

        return $quantities;
    }

    /**
     * Meal Management: the last date a member may book from $now - today plus the Org Admin's
     * advance days, never past the end of the session month.
     */
    public function lastBookableDate(CanteenSession $session, ?Carbon $now = null): Carbon
    {
        $now ??= Carbon::now();
        $days = $session->canteen?->advanceBookingDays() ?? Canteen::DEFAULT_ADVANCE_DAYS;
        $last = $now->copy()->startOfDay()->addDays($days);
        $monthEnd = $session->monthEnd()->copy()->startOfDay();

        return $last->greaterThan($monthEnd) ? $monthEnd : $last;
    }

    /** Meal Management: future dates open only as far ahead as the Org Admin allows (0 = today only). */
    private function assertWithinAdvanceWindow(CanteenSession $session, Carbon $mealDate, Carbon $now): void
    {
        $days = $session->canteen?->advanceBookingDays() ?? Canteen::DEFAULT_ADVANCE_DAYS;
        $last = $now->copy()->startOfDay()->addDays($days);

        if ($mealDate->copy()->startOfDay()->greaterThan($last)) {
            throw ValidationException::withMessages([
                'meal_date' => [$days === 0
                    ? 'Booking is open for today only.'
                    : "You can book up to {$days} days ahead (until {$last->toDateString()})."],
            ]);
        }
    }

    /** BR-03: a disabled meal slot cannot be booked. */
    private function assertSlotsEnabled(CanteenSession $session, array $quantities): void
    {
        $canteen = $session->canteen;

        if ($canteen === null) {
            return;
        }

        foreach ([MealSlot::BREAKFAST, MealSlot::LUNCH, MealSlot::DINNER] as $slot) {
            if (($quantities[$slot->value] ?? 0) > 0 && ! $canteen->{$slot->enabledColumn()}) {
                throw ValidationException::withMessages([
                    $slot->value => ["The {$slot->value} slot is disabled for this canteen."],
                ]);
            }
        }
    }

    private function assertSessionOpen(CanteenSession $session): void
    {
        if (! $session->isOpen()) {
            abort(409, 'This monthly session is closed and its ledgers are locked.');
        }
    }

    private function assertDateInSession(CanteenSession $session, Carbon $mealDate): void
    {
        $day = $mealDate->copy()->startOfDay();

        if ($day->lessThan($session->monthStart()) || $day->greaterThan($session->monthEnd())) {
            throw ValidationException::withMessages([
                'meal_date' => ['The meal date must fall inside the session month '.$session->month_year.'.'],
            ]);
        }
    }

    /** BR-03: past dates stay locked. */
    private function assertNotPast(Carbon $mealDate, Carbon $now): void
    {
        if ($mealDate->copy()->startOfDay()->lessThan($now->copy()->startOfDay())) {
            throw ValidationException::withMessages([
                'meal_date' => ['Past meal dates are locked.'],
            ]);
        }
    }

    private function slotsWithQuantity(MealBooking $booking): array
    {
        $slots = [];

        foreach ([MealSlot::BREAKFAST, MealSlot::LUNCH, MealSlot::DINNER] as $slot) {
            if ((int) $booking->{$slot->qtyColumn()} > 0) {
                $slots[] = $slot->value;
            }
        }

        return $slots;
    }
}
