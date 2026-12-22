<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** BR-02 / BR-04 / BR-05: monthly session with rates, manager and cut-offs. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('canteen_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('canteen_id')->constrained('canteens')->cascadeOnDelete();
            // "YYYY-MM"
            $table->string('month_year', 7);
            $table->foreignId('manager_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('breakfast_rate', 10, 2)->default(0);
            $table->decimal('lunch_rate', 10, 2)->default(0);
            $table->decimal('dinner_rate', 10, 2)->default(0);
            // {"breakfast":{"time":"22:00","offset_days":-1}, ...}
            $table->json('cutoffs_json')->nullable();
            $table->string('status')->default('OPEN');
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();

            $table->unique(['canteen_id', 'month_year']);
        });

        Schema::create('session_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('canteen_sessions')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->date('joined_on');
            // BR-10: mid-month removals stop the fixed-cost share from left_on onwards
            $table->date('left_on')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['session_id', 'user_id']);
        });

        Schema::create('session_balances', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('canteen_sessions')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            // BR-12 opening carry-forward, BR-15 closing carry-forward
            $table->decimal('opening_balance', 12, 2)->default(0);
            $table->decimal('closing_balance', 12, 2)->nullable();
            $table->timestamps();

            $table->unique(['session_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('session_balances');
        Schema::dropIfExists('session_members');
        Schema::dropIfExists('canteen_sessions');
    }
};
