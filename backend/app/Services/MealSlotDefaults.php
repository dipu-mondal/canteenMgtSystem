<?php

namespace App\Services;

use App\Enums\MealSlot;

/** Default slot cut-off times, expressed relative to the meal date (BR-05). */
class MealSlotDefaults
{
    /**
     * breakfast is booked the night before, lunch and dinner on the same day.
     *
     * @return array<string, array{time: string, offset_days: int}>
     */
    public function cutoffs(): array
    {
        return [
            MealSlot::BREAKFAST->value => ['time' => '22:00', 'offset_days' => -1],
            MealSlot::LUNCH->value => ['time' => '09:00', 'offset_days' => 0],
            MealSlot::DINNER->value => ['time' => '15:00', 'offset_days' => 0],
        ];
    }
}
