<?php

namespace App\Enums;

/** BR-19 / BR-20 subscription settlement channels. */
enum PaymentMethod: string
{
    case ONLINE = 'ONLINE';
    case CASH = 'CASH';
}
