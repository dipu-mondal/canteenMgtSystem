<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Staff Management: the canteen's staff (main chef, helper chef, bazarkari, cleaner, or another
 * job named in words). A staff member is a record kept by the Org Admin, not a sign-in account.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('staff_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('canteen_id')->constrained('canteens')->cascadeOnDelete();
            $table->string('first_name', 80);
            $table->string('last_name', 80);
            $table->string('job', 20);
            $table->string('job_title', 60)->nullable();
            $table->string('phone', 40);
            $table->string('short_address', 190);
            $table->string('nid', 40)->nullable();
            $table->date('joined_on');
            $table->decimal('monthly_salary', 12, 2)->nullable();
            $table->string('status', 10)->default('ACTIVE');
            $table->date('deactivated_on')->nullable();
            $table->timestamps();
            $table->index(['canteen_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_members');
    }
};
