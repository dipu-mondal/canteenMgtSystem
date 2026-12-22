<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** BR-12 / BR-15: opening and closing carry-forward balance per member per session. */
class SessionBalance extends Model
{
    protected $fillable = ['session_id', 'user_id', 'opening_balance', 'closing_balance'];

    protected function casts(): array
    {
        return [
            'opening_balance' => 'float',
            'closing_balance' => 'float',
        ];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(CanteenSession::class, 'session_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
