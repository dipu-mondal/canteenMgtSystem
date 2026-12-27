<?php

namespace App\Http\Controllers\Api;

use App\Enums\MealSlot;
use App\Models\Canteen;
use App\Models\CanteenSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Meal Management: the Org Admin predefines the booking rules every member follows - which meals the
 * canteen offers, the most meals per slot per day, each slot's cut-off, and how many days ahead
 * booking is open (0 = today only). The page saves the booking window and the meal slots apart.
 * Slots on/off, max meals and advance days live on the canteen; cut-offs live on the open monthly
 * session, which the settlement copies into the next month.
 */
class AdminMealSettingsController extends ApiController
{
    private const SLOTS = [MealSlot::BREAKFAST, MealSlot::LUNCH, MealSlot::DINNER];

    public function show(Request $request): JsonResponse
    {
        $canteen = $request->user()->canteen;
        abort_if($canteen === null, 403, 'This account has no organization attached.');

        return response()->json($this->payload($canteen, $this->openSession($canteen)));
    }

    public function update(Request $request): JsonResponse
    {
        $canteen = $request->user()->canteen;
        abort_if($canteen === null, 403, 'This account has no organization attached.');

        $slotKeys = implode(',', array_map(fn (MealSlot $s) => $s->value, self::SLOTS));

        // the page saves its two parts apart: the booking window alone, or the meal slots alone
        $data = $request->validate([
            'advance_booking_days' => ['sometimes', 'integer', 'min:0', 'max:31'],
            'enabled' => ['sometimes', 'array:'.$slotKeys, function (string $attribute, mixed $value, \Closure $fail) use ($canteen) {
                $on = array_filter(self::SLOTS, fn (MealSlot $slot) => (bool) ($value[$slot->value] ?? $canteen->{$slot->enabledColumn()}));

                if ($on === []) {
                    $fail('Keep at least one meal on: members need something to book.');
                }
            }],
            'enabled.*' => ['required', 'boolean'],
            'max_meals' => ['sometimes', 'array:'.$slotKeys],
            'max_meals.*' => ['required', 'integer', 'min:1', 'max:10'],
            'cutoffs' => ['sometimes', 'array:'.$slotKeys],
            'cutoffs.*' => ['required', 'array'],
            'cutoffs.*.time' => ['required', 'date_format:H:i'],
            'cutoffs.*.offset_days' => ['required', 'integer', 'in:0,-1'],
        ]);

        $session = $this->openSession($canteen);

        DB::transaction(function () use ($canteen, $session, $data) {
            $maxMeals = [];

            foreach (self::SLOTS as $slot) {
                $maxMeals[$slot->value] = (int) ($data['max_meals'][$slot->value] ?? $canteen->maxMealsFor($slot));
            }

            $changes = ['max_meals_per_slot' => $maxMeals];

            if (array_key_exists('advance_booking_days', $data)) {
                $changes['advance_booking_days'] = (int) $data['advance_booking_days'];
            }

            foreach ($data['enabled'] ?? [] as $slot => $on) {
                $changes[MealSlot::from($slot)->enabledColumn()] = (bool) $on;
            }

            $canteen->forceFill($changes)->save();

            if ($session !== null && ! empty($data['cutoffs'])) {
                $cutoffs = $session->cutoffs_json ?? [];

                foreach ($data['cutoffs'] as $slot => $cutoff) {
                    $cutoffs[$slot] = ['time' => $cutoff['time'], 'offset_days' => (int) $cutoff['offset_days']];
                }

                $session->forceFill(['cutoffs_json' => $cutoffs])->save();
            }
        });

        return response()->json($this->payload($canteen->fresh(), $session?->fresh()));
    }

    /** The newest monthly session, only while it is still open: a closed month's cut-offs are history. */
    private function openSession(Canteen $canteen): ?CanteenSession
    {
        $session = $canteen->sessions()->orderByDesc('month_year')->first();

        return $session !== null && $session->isOpen() ? $session : null;
    }

    private function payload(Canteen $canteen, ?CanteenSession $session): array
    {
        $slots = [];

        foreach (self::SLOTS as $slot) {
            $cutoff = $session?->cutoffs_json[$slot->value] ?? null;

            $slots[$slot->value] = [
                'enabled' => (bool) $canteen->{$slot->enabledColumn()},
                'max_meals' => $canteen->maxMealsFor($slot),
                'cutoff' => is_array($cutoff) && ! empty($cutoff['time'])
                    ? ['time' => $cutoff['time'], 'offset_days' => (int) ($cutoff['offset_days'] ?? 0)]
                    : null,
            ];
        }

        return [
            'slots' => $slots,
            'advance_booking_days' => $canteen->advanceBookingDays(),
            'session' => $session === null ? null : ['id' => $session->id, 'month_year' => $session->month_year],
        ];
    }
}
