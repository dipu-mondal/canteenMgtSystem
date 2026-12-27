<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Bazar Management: one category on a canteen's bazar category list (vegetables, fish...). */
class BazarCategory extends Model
{
    protected $fillable = ['canteen_id', 'name'];

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }
}
