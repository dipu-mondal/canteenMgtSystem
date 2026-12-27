<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** BR-09 / BR-10: monthly fixed cost (cook salary, utilities, extras). */
class FixedCost extends Model
{
    use HasFactory;

    protected $fillable = ['session_id', 'title', 'monthly_amount', 'is_subscription', 'effective_from', 'daily_per_member_share'];

    protected function casts(): array
    {
        return [
            'monthly_amount' => 'float',
            'is_subscription' => 'boolean',
            'effective_from' => 'date',
            'daily_per_member_share' => 'float',
        ];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(CanteenSession::class, 'session_id');
    }
}
