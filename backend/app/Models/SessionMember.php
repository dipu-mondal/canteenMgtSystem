<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/** BR-02 / BR-10: membership of a monthly session (mid-month joins/leaves). */
class SessionMember extends Model
{
    protected $fillable = ['session_id', 'user_id', 'joined_on', 'left_on', 'is_active'];

    protected function casts(): array
    {
        return [
            'joined_on' => 'date',
            'left_on' => 'date',
            'is_active' => 'boolean',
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

    /** Was this member counted on the given date? */
    public function activeOn(Carbon $date): bool
    {
        $day = $date->copy()->startOfDay();

        // BR-10: the join/leave window decides history. `is_active` only says whether the
        // member is on the roster today, it must never erase days already served.
        if ($this->joined_on !== null && $this->joined_on->copy()->startOfDay()->greaterThan($day)) {
            return false;
        }

        return $this->left_on === null || $this->left_on->copy()->startOfDay()->greaterThanOrEqualTo($day);
    }
}
