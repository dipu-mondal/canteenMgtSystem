<?php

namespace App\Enums;

/** BR-20: Super Admin tenant lifecycle override states. */
enum AccountState: string
{
    case ACTIVE = 'ACTIVE';
    case DISABLED = 'DISABLED';
    case DEACTIVATED = 'DEACTIVATED';
    case BLOCKED = 'BLOCKED';

    /** DISABLED / DEACTIVATED tenants cannot log in at all. */
    public function blocksLogin(): bool
    {
        return $this === self::DISABLED || $this === self::DEACTIVATED || $this === self::BLOCKED;
    }

    /** BLOCKED behaves like a suspension (renewal notice screen). */
    public function isSuspension(): bool
    {
        return $this === self::BLOCKED;
    }
}
