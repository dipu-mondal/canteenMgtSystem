<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** BR-13: a member's message to the manager, and the personal notice that answered it. */
class ManagerMessage extends Model
{
    protected $fillable = ['canteen_id', 'sender_id', 'subject', 'body', 'reply_notice_id', 'read_at'];

    protected function casts(): array
    {
        return ['read_at' => 'datetime'];
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sender_id');
    }

    public function reply(): BelongsTo
    {
        return $this->belongsTo(Notice::class, 'reply_notice_id');
    }
}
