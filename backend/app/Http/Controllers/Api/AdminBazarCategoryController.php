<?php

namespace App\Http\Controllers\Api;

use App\Models\BazarCategory;

/** Bazar Management: the canteen's list of bazar categories. */
class AdminBazarCategoryController extends AdminBazarListController
{
    protected function model(): string
    {
        return BazarCategory::class;
    }
}
