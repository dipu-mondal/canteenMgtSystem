<?php

namespace App\Http\Controllers\Api;

use App\Models\BazarItem;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Bazar Management: the canteen's list of bazar items, each under one of its categories. */
class AdminBazarItemController extends AdminBazarListController
{
    protected function model(): string
    {
        return BazarItem::class;
    }

    protected function query(Builder $query): Builder
    {
        return $query->with('category');
    }

    protected function extra(Request $request, int $canteenId): array
    {
        return $request->validate([
            'bazar_category_id' => ['required', 'integer', Rule::exists('bazar_categories', 'id')->where('canteen_id', $canteenId)],
        ], [
            'bazar_category_id.required' => 'Pick a category for the item.',
            'bazar_category_id.exists' => 'Pick a category from this canteen\'s list.',
        ]);
    }

    protected function row(Model $entry): array
    {
        return [
            ...parent::row($entry),
            'category_id' => $entry->bazar_category_id,
            'category' => $entry->category?->name,
        ];
    }
}
