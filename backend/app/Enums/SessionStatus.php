<?php

namespace App\Enums;

enum SessionStatus: string
{
    case OPEN = 'OPEN';
    case CLOSED = 'CLOSED';
}
