<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Meal Management: the Org Admin's booking rules - the most meals a member may book per slot
 * per day, and how many days ahead booking is open (0 = today only).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->json('max_meals_per_slot')->nullable()->after('dinner_enabled');
            $table->unsignedTinyInteger('advance_booking_days')->default(7)->after('max_meals_per_slot');
        });
    }

    public function down(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->dropColumn(['max_meals_per_slot', 'advance_booking_days']);
        });
    }
};
