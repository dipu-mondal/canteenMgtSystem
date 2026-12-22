<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** BR-13, BR-18, BR-19, BR-20, BR-21, BR-22 tables. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notices', function (Blueprint $table) {
            $table->id();
            // null for PLATFORM_GLOBAL super admin notices
            $table->foreignId('canteen_id')->nullable()->constrained('canteens')->cascadeOnDelete();
            $table->foreignId('posted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('poster_role');
            // PLATFORM_GLOBAL | PLATFORM_TARGETED | CANTEEN_INTERNAL
            $table->string('scope');
            $table->string('title');
            $table->text('body');
            $table->timestamps();
        });

        Schema::create('subscription_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('canteen_id')->constrained('canteens')->cascadeOnDelete();
            $table->foreignId('paid_by_admin_id')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('amount', 12, 2);
            // ONLINE | CASH
            $table->string('method');
            $table->string('transaction_ref')->nullable();
            $table->timestamp('paid_at');
            $table->date('period_start');
            $table->date('period_end');
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('advertisements', function (Blueprint $table) {
            $table->id();
            // PLATFORM (super admin) | ORGANIZATION (org admin, canteen scoped)
            $table->string('scope');
            $table->foreignId('canteen_id')->nullable()->constrained('canteens')->cascadeOnDelete();
            $table->string('title');
            $table->text('body')->nullable();
            $table->string('image_url')->nullable();
            $table->string('target_url')->nullable();
            $table->integer('priority')->default(0);
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();
            $table->boolean('is_active')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('advertisements');
        Schema::dropIfExists('subscription_payments');
        Schema::dropIfExists('notices');
    }
};
