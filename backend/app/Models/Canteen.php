<?php

namespace App\Models;

use App\Enums\AccountState;
use App\Enums\MealSlot;
use App\Enums\Role;
use App\Enums\SubscriptionStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Storage;

/** BR-16: a canteen/organization = a tenant. */
class Canteen extends Model
{
    use HasFactory;

    protected $fillable = [
        'name', 'address', 'phone', 'setup_completed',
        'slogan', 'logo_path', 'email',
        'division', 'district', 'thana', 'area',
        'breakfast_enabled', 'lunch_enabled', 'dinner_enabled',
        'max_meals_per_slot', 'advance_booking_days',
        'free_until', 'subscription_status', 'subscription_expires_at', 'account_state',
    ];

    protected function casts(): array
    {
        return [
            'setup_completed' => 'boolean',
            'breakfast_enabled' => 'boolean',
            'lunch_enabled' => 'boolean',
            'dinner_enabled' => 'boolean',
            'max_meals_per_slot' => 'array',
            'advance_booking_days' => 'integer',
            'free_until' => 'datetime',
            'subscription_expires_at' => 'datetime',
            'subscription_status' => SubscriptionStatus::class,
            'account_state' => AccountState::class,
        ];
    }

    /** Meal Management: meals a member may book in one slot on one day, unless the admin says otherwise. */
    public const DEFAULT_MAX_MEALS = 3;

    /** Meal Management: days ahead of today a member may book (0 = today only), unless the admin says otherwise. */
    public const DEFAULT_ADVANCE_DAYS = 7;

    public function maxMealsFor(MealSlot $slot): int
    {
        $value = $this->max_meals_per_slot[$slot->value] ?? null;

        return is_numeric($value) ? (int) $value : self::DEFAULT_MAX_MEALS;
    }

    public function advanceBookingDays(): int
    {
        return $this->advance_booking_days ?? self::DEFAULT_ADVANCE_DAYS;
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(CanteenSession::class);
    }

    public function advertisements(): HasMany
    {
        return $this->hasMany(Advertisement::class);
    }

    public function subscriptionPayments(): HasMany
    {
        return $this->hasMany(SubscriptionPayment::class);
    }

    public function orgAdmin(): ?User
    {
        return $this->users()->where('role', Role::ORG_ADMIN->value)->first();
    }

    /** The uploaded logo as a browser URL, or null while the canteen still has none. */
    public function logoUrl(): ?string
    {
        return $this->logo_path === null ? null : Storage::disk('public')->url($this->logo_path);
    }

    /** What a drawing of the canteen starts with: the first letter of its name, or a dot. */
    public function initial(): string
    {
        $letter = mb_substr(trim((string) $this->name), 0, 1);

        return $letter === '' ? '.' : mb_strtoupper($letter);
    }

    /** The date the paid/free coverage ends. */
    public function coverageEndsAt(): ?\Illuminate\Support\Carbon
    {
        $dates = array_filter([$this->free_until, $this->subscription_expires_at]);

        return $dates === [] ? null : collect($dates)->sort()->last();
    }
}
