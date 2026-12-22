<?php

namespace App\Enums;

/** BR-13 / BR-18 notice board tiers. */
enum NoticeScope: string
{
    case PLATFORM_GLOBAL = 'PLATFORM_GLOBAL';
    case PLATFORM_TARGETED = 'PLATFORM_TARGETED';
    case CANTEEN_INTERNAL = 'CANTEEN_INTERNAL';
}
