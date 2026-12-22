<?php

namespace App\Enums;

/** BR-11 deposit channels. */
enum DepositMethod: string
{
    case ONLINE_MFS = 'ONLINE_MFS';
    case CASH = 'CASH';
}
