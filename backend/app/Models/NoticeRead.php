<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** BR-13: one reader opened one notice. */
class NoticeRead extends Model
{
    public $timestamps = false;

    protected $fillable = ['notice_id', 'user_id', 'seen_at'];

    protected function casts(): array
    {
        return ['seen_at' => 'datetime'];
    }
}
