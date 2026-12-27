<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Bazar Management: one item on a canteen's bazar item list, under one of its categories. */
class BazarItem extends Model
{
    protected $fillable = ['canteen_id', 'bazar_category_id', 'name'];

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(BazarCategory::class, 'bazar_category_id');
    }
}
