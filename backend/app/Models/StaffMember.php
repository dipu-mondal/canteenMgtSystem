<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Staff Management: one person on the canteen staff, kept by the Org Admin (not a sign-in account). */
class StaffMember extends Model
{
    /** The jobs on offer, in the order the form lists them; OTHER is named in words (job_title). */
    public const JOBS = [
        'MAIN_CHEF' => 'Main chef',
        'HELPER_CHEF' => 'Helper chef',
        'BAZARKARI' => 'Bazarkari',
        'CLEANER' => 'Cleaner',
        'OTHER' => 'Other',
    ];

    protected $fillable = [
        'canteen_id', 'first_name', 'last_name', 'job', 'job_title', 'phone', 'short_address', 'nid',
        'joined_on', 'monthly_salary', 'status', 'deactivated_on',
    ];

    protected function casts(): array
    {
        return [
            'joined_on' => 'date',
            'deactivated_on' => 'date',
            'monthly_salary' => 'float',
        ];
    }

    public function canteen(): BelongsTo
    {
        return $this->belongsTo(Canteen::class);
    }

    /** The job as the table prints it: its own name, or the words typed for another job. */
    public function jobLabel(): string
    {
        return $this->job === 'OTHER' ? (string) $this->job_title : (self::JOBS[$this->job] ?? $this->job);
    }
}
