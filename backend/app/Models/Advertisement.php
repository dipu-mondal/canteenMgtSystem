<?php

namespace App\Models;

use App\Enums\AdScope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

/** BR-21 / BR-22: platform-wide or canteen-scoped overlay advertisement. */
class Advertisement extends Model
{
    use HasFactory;

    protected $fillable = [
        'scope', 'canteen_id', 'title', 'body', 'image_url', 'image_path', 'target_url',
        'priority', 'starts_at', 'ends_at', 'is_active', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'scope' => AdScope::class,
            'priority' => 'integer',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'is_active' => 'boolean',
        ];
    }

    /** The picture to show: the uploaded image when there is one, otherwise the linked image. */
    public function imageUrl(): ?string
    {
        return $this->image_path === null ? $this->image_url : Storage::disk('public')->url($this->image_path);
    }

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }

    /** Ads that are inside their scheduling window right now. */
    public function scopeCurrentlyActive(Builder $query, ?Carbon $now = null): Builder
    {
        $now ??= Carbon::now();

        return $query->where('is_active', true)
            ->where(fn (Builder $q) => $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
            ->where(fn (Builder $q) => $q->whereNull('ends_at')->orWhere('ends_at', '>=', $now));
    }

    /** BR-22 queue order: PLATFORM first, then priority desc, then oldest first. */
    public function scopeQueueOrder(Builder $query): Builder
    {
        return $query->orderByRaw("case when scope = 'PLATFORM' then 0 else 1 end")
            ->orderByDesc('priority')
            ->orderBy('id');
    }
}
