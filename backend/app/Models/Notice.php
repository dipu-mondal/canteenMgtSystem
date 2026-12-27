<?php

namespace App\Models;

use App\Enums\NoticeScope;
use App\Enums\Role;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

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
}
