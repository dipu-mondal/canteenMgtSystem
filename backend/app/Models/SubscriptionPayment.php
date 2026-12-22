<?php

namespace App\Models;

use App\Enums\PaymentMethod;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** BR-19 / BR-20: subscription ledger row (online or cash). */
class SubscriptionPayment extends Model
{
    use HasFactory;

    protected $fillable = [
        'canteen_id', 'paid_by_admin_id', 'amount', 'method', 'transaction_ref',
        'paid_at', 'period_start', 'period_end', 'recorded_by',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'float',
            'method' => PaymentMethod::class,
            'paid_at' => 'datetime',
            'period_start' => 'date',
            'period_end' => 'date',
        ];
    }

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }
}
