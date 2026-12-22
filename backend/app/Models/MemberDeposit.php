<?php

namespace App\Models;

use App\Enums\DepositMethod;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** BR-11: online MFS or manager-recorded cash deposit. */
class MemberDeposit extends Model
{
    use HasFactory;

    protected $fillable = ['session_id', 'user_id', 'amount', 'method', 'transaction_ref', 'recorded_by', 'deposited_at'];

    protected function casts(): array
    {
        return [
            'amount' => 'float',
            'method' => DepositMethod::class,
            'deposited_at' => 'datetime',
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
