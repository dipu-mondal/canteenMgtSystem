<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** BR-03, BR-06, BR-07, BR-08, BR-09, BR-11 tables. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('meal_bookings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('canteen_sessions')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->date('meal_date');
            // BR-03: 0..3 meals per slot
            $table->unsignedTinyInteger('breakfast_qty')->default(0);
            $table->unsignedTinyInteger('lunch_qty')->default(0);
            $table->unsignedTinyInteger('dinner_qty')->default(0);
            // PENDING | ACCEPTED | CANCELLED
            $table->string('status')->default('PENDING');
            // BR-07: value of an approved post-acceptance cancellation
            $table->decimal('carry_over_amount', 12, 2)->default(0);
            $table->timestamp('accepted_at')->nullable();
            $table->foreignId('accepted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();

            $table->unique(['session_id', 'user_id', 'meal_date']);
        });

        Schema::create('bazar_expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('canteen_sessions')->cascadeOnDelete();
            $table->foreignId('recorded_by')->constrained('users')->cascadeOnDelete();
            $table->date('expense_date');
            $table->text('items_summary');
            $table->decimal('total_amount', 12, 2);
            $table->text('note')->nullable();
            $table->timestamps();
        });

        Schema::create('fixed_costs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('canteen_sessions')->cascadeOnDelete();
            $table->string('title');
            $table->decimal('monthly_amount', 12, 2);
            $table->date('effective_from')->nullable();
            // BR-09 / BR-10: amortised daily per-member share (kept in sync)
            $table->decimal('daily_per_member_share', 12, 4)->default(0);
            $table->timestamps();
        });

        Schema::create('member_deposits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('canteen_sessions')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->decimal('amount', 12, 2);
            // ONLINE_MFS | CASH
            $table->string('method');
            $table->string('transaction_ref')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('deposited_at');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('member_deposits');
        Schema::dropIfExists('fixed_costs');
        Schema::dropIfExists('bazar_expenses');
        Schema::dropIfExists('meal_bookings');
    }
};
