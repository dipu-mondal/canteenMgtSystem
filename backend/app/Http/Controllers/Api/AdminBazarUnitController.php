<?php

namespace App\Http\Controllers\Api;

use App\Models\BazarUnit;

/** Bazar Management: the canteen's list of measurement units. */
class AdminBazarUnitController extends AdminBazarListController
{
    protected function model(): string
    {
        return BazarUnit::class;
    }
}
