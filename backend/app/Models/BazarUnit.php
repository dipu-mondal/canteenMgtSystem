<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Bazar Management: one measurement unit on a canteen's unit list (kg, litre, hali...). */
class BazarUnit extends Model
{
    protected $fillable = ['canteen_id', 'name'];

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }
}
