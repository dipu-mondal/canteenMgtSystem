<?php

namespace App\Enums;

/** BR-23 / BR-24: the four platform roles and their module allocation. */
enum Role: string
{
    case SUPER_ADMIN = 'SUPER_ADMIN';
    case ORG_ADMIN = 'ORG_ADMIN';
    case MANAGER = 'MANAGER';
    case MEMBER = 'MEMBER';

    /** BR-23: Super Admin 1 module, Org Admin 1 (non-member), Manager 2, G.Mem 1. */
    public function modules(): array
    {
        return match ($this) {
            self::SUPER_ADMIN => ['SUPER_ADMIN'],
            self::ORG_ADMIN => ['ORG_ADMIN'],
            self::MANAGER => ['MANAGER', 'MEMBER'],
            self::MEMBER => ['MEMBER'],
        };
    }

    /** Default landing route for the role (BR-23 routing column). */
    public function dashboardPath(bool $setupCompleted = true): string
    {
        return match ($this) {
            self::SUPER_ADMIN => '/super-admin/dashboard',
            self::ORG_ADMIN => $setupCompleted ? '/admin/dashboard' : '/admin/setup',
            self::MANAGER => '/manager/dashboard',
            self::MEMBER => '/member/dashboard',
        };
    }

    public function label(): string
    {
        return match ($this) {
            self::SUPER_ADMIN => 'Super Admin',
            self::ORG_ADMIN => 'Organization Admin',
            self::MANAGER => 'Manager',
            self::MEMBER => 'General Member',
        };
    }
}
