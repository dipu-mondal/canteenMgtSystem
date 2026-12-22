<?php

namespace App\Models;

use App\Enums\MealSlot;
use App\Enums\SessionStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/** BR-02 / BR-04 / BR-05: one monthly session with rates and cut-offs. */
class CanteenSession extends Model
{
    use HasFactory;

    protected $fillable = [
        'canteen_id', 'month_year', 'manager_user_id',
        'breakfast_rate', 'lunch_rate', 'dinner_rate',
        'cutoffs_json', 'status', 'closed_at',
    ];

    protected function casts(): array
    {
        return [
            'breakfast_rate' => 'float',
            'lunch_rate' => 'float',
            'dinner_rate' => 'float',
            'cutoffs_json' => 'array',
            'status' => SessionStatus::class,
            'closed_at' => 'datetime',
        ];
    }

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }

    public function manager(): BelongsTo
    {
        return $this->belongsTo(User::class, 'manager_user_id');
    }

    public function sessionMembers(): HasMany
    {
        return $this->hasMany(SessionMember::class, 'session_id');
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(MealBooking::class, 'session_id');
    }

    public function deposits(): HasMany
    {
        return $this->hasMany(MemberDeposit::class, 'session_id');
    }

    public function bazarExpenses(): HasMany
    {
        return $this->hasMany(BazarExpense::class, 'session_id');
    }

    public function fixedCosts(): HasMany
    {
        return $this->hasMany(FixedCost::class, 'session_id');
    }

    public function balances(): HasMany
    {
        return $this->hasMany(SessionBalance::class, 'session_id');
    }

    public function isOpen(): bool
    {
        return $this->status === SessionStatus::OPEN;
    }

    /** BR-15: a closed session keeps its ledger read-only. */
    public function ensureOpen(): void
    {
        if (! $this->isOpen()) {
            abort(409, 'This monthly session is closed. Its ledgers are read-only.');
        }
    }

    public function monthStart(): Carbon
    {
        return Carbon::createFromFormat('Y-m', $this->month_year)->startOfMonth();
    }

    public function monthEnd(): Carbon
    {
        return $this->monthStart()->copy()->endOfMonth();
    }

    /** BR-09 formula denominator: "Days in Session". */
    public function daysInSession(): int
    {
        return $this->monthStart()->daysInMonth;
    }

    /** BR-09 numerator: Cook salary + utilities + extras. */
    public function totalMonthlyFixedCosts(): float
    {
        return (float) $this->fixedCosts()->sum('monthly_amount');
    }

    /** BR-05: cut-off timestamp for a slot on a given meal date. */
    public function cutoffFor(MealSlot $slot, Carbon $mealDate): ?Carbon
    {
        $config = $this->cutoffs_json[$slot->value] ?? null;

        if (! is_array($config) || empty($config['time'])) {
            return null;
        }

        return $mealDate->copy()->startOfDay()
            ->addDays((int) ($config['offset_days'] ?? 0))
            ->setTimeFromTimeString($config['time']);
    }
}
