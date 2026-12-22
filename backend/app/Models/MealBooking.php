<?php

namespace App\Models;

use App\Enums\BookingStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** BR-03 / BR-06 / BR-07: one row per member per date, 0-3 qty per slot. */
class MealBooking extends Model
{
    use HasFactory;

    protected $fillable = [
        'session_id', 'user_id', 'meal_date',
        'breakfast_qty', 'lunch_qty', 'dinner_qty',
        'status', 'carry_over_amount', 'accepted_at', 'accepted_by', 'cancelled_at',
    ];

    protected function casts(): array
    {
        return [
            'meal_date' => 'date',
            'breakfast_qty' => 'integer',
            'lunch_qty' => 'integer',
            'dinner_qty' => 'integer',
            'status' => BookingStatus::class,
            'carry_over_amount' => 'float',
            'accepted_at' => 'datetime',
            'cancelled_at' => 'datetime',
        ];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(CanteenSession::class, 'session_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function totalQty(): int
    {
        return $this->breakfast_qty + $this->lunch_qty + $this->dinner_qty;
    }

    /** BR-04 formula 1: daily meal cost. */
    public function mealCost(): float
    {
        $s = $this->session;

        if ($s === null) {
            return 0.0;
        }

        return round(
            ($this->breakfast_qty * $s->breakfast_rate)
            + ($this->lunch_qty * $s->lunch_rate)
            + ($this->dinner_qty * $s->dinner_rate),
            2
        );
    }

    public function isCancelled(): bool
    {
        return $this->status === BookingStatus::CANCELLED;
    }
}
