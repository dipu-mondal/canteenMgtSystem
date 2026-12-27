<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One role an account held, from its first day to its last (ended_on stays null while it runs). */
class RoleTerm extends Model
{
    protected $fillable = ['canteen_id', 'user_id', 'role', 'started_on', 'ended_on', 'planned_end_on'];

    protected function casts(): array
    {
        return [
            'started_on' => 'date',
            'ended_on' => 'date',
            'planned_end_on' => 'date',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
