<?php

namespace App\Models;

use App\Enums\Role;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = [
        'canteen_id', 'name', 'first_name', 'last_name', 'login_id', 'email', 'phone',
        'nid', 'short_address',
        'photo_path', 'date_of_birth', 'blood_group', 'emergency_contact_name', 'emergency_contact_phone',
        'emergency_contact_relation', 'profession', 'room_no', 'profile_completed_at',
        'password', 'role', 'role_started_on', 'role_ends_on', 'scheduled_role_starts_on', 'scheduled_role_ends_on', 'status', 'deactivated_on',
    ];

    protected $hidden = ['password', 'remember_token'];

    /** Every save writes the role history, so a handed-over role is never lost (Manager History). */
    protected static function booted(): void
    {
        static::saved(fn (User $user) => app(\App\Services\RoleHistoryService::class)->track($user));
    }

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'role' => Role::class,
            'role_started_on' => 'date',
            'role_ends_on' => 'date',
            'scheduled_role_starts_on' => 'date',
            'scheduled_role_ends_on' => 'date',
            'deactivated_on' => 'date',
            'date_of_birth' => 'date',
            'profile_completed_at' => 'datetime',
        ];
    }

    /** A Member or a Manager eats in the canteen, so they keep a personal profile. */
    public function isDiningMember(): bool
    {
        return $this->role === Role::MEMBER || $this->role === Role::MANAGER;
    }

    /** Account Settings gate: a dining member whose profile was never saved. */
    public function needsProfile(): bool
    {
        return $this->isDiningMember() && $this->profile_completed_at === null;
    }

    public function photoUrl(): ?string
    {
        return $this->photo_path === null ? null : \Illuminate\Support\Facades\Storage::disk('public')->url($this->photo_path);
    }

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }

    public function isSuperAdmin(): bool
    {
        return $this->role === Role::SUPER_ADMIN;
    }

    public function isOrgAdmin(): bool
    {
        return $this->role === Role::ORG_ADMIN;
    }

    public function isManager(): bool
    {
        return $this->role === Role::MANAGER;
    }

    public function isMember(): bool
    {
        return $this->role === Role::MEMBER;
    }

    /** BR-23 module allocation. */
    public function modules(): array
    {
        return $this->role->modules();
    }

    public function dashboardPath(): string
    {
        $setupCompleted = $this->canteen?->setup_completed ?? true;

        return $this->role->dashboardPath($setupCompleted);
    }
}
