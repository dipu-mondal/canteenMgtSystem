<?php

namespace App\Models;

use App\Enums\NoticeScope;
use App\Enums\Role;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

/** BR-13 / BR-18: platform + canteen internal notice board. */
class Notice extends Model
{
    use HasFactory;

    protected $fillable = ['canteen_id', 'posted_by', 'recipient_user_id', 'poster_role', 'scope', 'title', 'body'];

    protected function casts(): array
    {
        return [
            'scope' => NoticeScope::class,
            'poster_role' => Role::class,
        ];
    }

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }

    public function poster(): BelongsTo
    {
        return $this->belongsTo(User::class, 'posted_by');
    }

    /** The one person a canteen notice went to; none when it went to everyone. */
    public function recipient(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recipient_user_id');
    }

    /** Who has opened this notice, and when. */
    public function reads(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(NoticeRead::class);
    }

    /** The member's message this personal notice answered, when it answered one. */
    public function answers(): HasOne
    {
        return $this->hasOne(ManagerMessage::class, 'reply_notice_id');
    }
}
