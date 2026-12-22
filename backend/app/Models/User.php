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
        'canteen_id', 'name', 'login_id', 'email', 'phone',
        'password', 'role', 'status', 'must_change_credentials',
    ];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'must_change_credentials' => 'boolean',
            'role' => Role::class,
        ];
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

    /** BR-23 module allocation; BR-25 keeps everything locked until the reset. */
    public function modules(): array
    {
        if ($this->must_change_credentials) {
            return [];
        }

        return $this->role->modules();
    }

    public function dashboardPath(): string
    {
        $setupCompleted = $this->canteen?->setup_completed ?? true;

        return $this->role->dashboardPath($setupCompleted);
    }
}
