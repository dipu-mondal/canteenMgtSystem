<?php

namespace App\Enums;

/** BR-03 active meal slots. */
enum MealSlot: string
{
    case BREAKFAST = 'breakfast';
    case LUNCH = 'lunch';
    case DINNER = 'dinner';

    public function qtyColumn(): string
    {
        return $this->value.'_qty';
    }

    public function rateColumn(): string
    {
        return $this->value.'_rate';
    }

    public function enabledColumn(): string
    {
        return $this->value.'_enabled';
    }
}
