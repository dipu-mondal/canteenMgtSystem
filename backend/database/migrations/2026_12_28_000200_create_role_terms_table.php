<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Role history: one row per role an account held, from its first day to its last. The users table
 * keeps only the role an account holds now, so without this a manager's term is gone the moment
 * the role is handed over. The Manager History report reads it.
 *
 * Accounts that already exist start with the term they hold today; earlier terms were never kept.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('role_terms', function (Blueprint $table) {
            $table->id();
            $table->foreignId('canteen_id')->constrained('canteens')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            // MANAGER | MEMBER
            $table->string('role', 20);
            $table->date('started_on');
            // null while the term is still running
            $table->date('ended_on')->nullable();
            // a manager's set last day, while the term runs
            $table->date('planned_end_on')->nullable();
            $table->timestamps();

            $table->index(['canteen_id', 'role', 'started_on']);
            $table->index(['user_id', 'ended_on']);
        });

        $now = Carbon::now();
        $rows = DB::table('users')
            ->whereNotNull('canteen_id')
            ->whereIn('role', ['MANAGER', 'MEMBER'])
            ->get()
            ->map(function ($user) use ($now) {
                $started = $user->role_started_on ?? substr((string) $user->created_at, 0, 10) ?: $now->toDateString();
                $ended = $user->status === 'INACTIVE' ? ($user->deactivated_on ?? $started) : null;

                return [
                    'canteen_id' => $user->canteen_id,
                    'user_id' => $user->id,
                    'role' => $user->role,
                    'started_on' => $started,
                    'ended_on' => $ended !== null && $ended < $started ? $started : $ended,
                    'planned_end_on' => $user->role === 'MANAGER' ? $user->role_ends_on : null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            })
            ->all();

        foreach (array_chunk($rows, 200) as $chunk) {
            DB::table('role_terms')->insert($chunk);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('role_terms');
    }
};
