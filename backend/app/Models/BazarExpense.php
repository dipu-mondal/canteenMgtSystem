<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** BR-08: daily bazar (grocery) expense. */
class BazarExpense extends Model
{
    use HasFactory;

    protected $fillable = ['session_id', 'recorded_by', 'expense_date', 'items_summary', 'total_amount', 'note'];

    protected function casts(): array
    {
        return [
            'expense_date' => 'date',
            'total_amount' => 'float',
        ];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(CanteenSession::class, 'session_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
