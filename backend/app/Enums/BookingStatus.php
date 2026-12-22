<?php

namespace App\Enums;

/** BR-06 / BR-07 booking lifecycle. */
enum BookingStatus: string
{
    case PENDING = 'PENDING';
    case ACCEPTED = 'ACCEPTED';
    case CANCELLED = 'CANCELLED';
}
