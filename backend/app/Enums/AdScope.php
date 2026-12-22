<?php

namespace App\Enums;

/** BR-21 / BR-22 two-tier advertising. */
enum AdScope: string
{
    case PLATFORM = 'PLATFORM';
    case ORGANIZATION = 'ORGANIZATION';

    /** BR-22: Super Admin (PLATFORM) pop-ups always queue first. */
    public function queueWeight(): int
    {
        return $this === self::PLATFORM ? 0 : 1;
    }
}
