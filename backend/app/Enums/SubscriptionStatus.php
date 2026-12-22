<?php

namespace App\Enums;

/**
 * BR-17 lifecycle phases.
 * FREE_WINDOW  : inside the first free year (fully unrestricted)
 * ACTIVE       : paid subscription covering "today"
 * GRACE_PERIOD : days 1-7 after the paid/free period ends
 * REPORT_RESTRICTED : days 8-14 after it ends (reports blocked)
 * SUSPENDED    : after day 14 (login blocked, renewal screen)
 */
enum SubscriptionStatus: string
{
    case FREE_WINDOW = 'FREE_WINDOW';
    case ACTIVE = 'ACTIVE';
    case GRACE_PERIOD = 'GRACE_PERIOD';
    case REPORT_RESTRICTED = 'REPORT_RESTRICTED';
    case SUSPENDED = 'SUSPENDED';

    /** BR-14 / BR-17: report routes answer 403 Payment Required here. */
    public function blocksReports(): bool
    {
        return $this === self::REPORT_RESTRICTED || $this === self::SUSPENDED;
    }

    /** BR-17 phase 4: all canteen logins are blocked. */
    public function blocksLogin(): bool
    {
        return $this === self::SUSPENDED;
    }

    public function phaseNumber(): int
    {
        return match ($this) {
            self::FREE_WINDOW => 1,
            self::ACTIVE => 1,
            self::GRACE_PERIOD => 2,
            self::REPORT_RESTRICTED => 3,
            self::SUSPENDED => 4,
        };
    }
}
