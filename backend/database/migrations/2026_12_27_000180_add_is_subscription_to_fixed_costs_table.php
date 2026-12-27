<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Subscription fund: a fixed cost the manager marks as the subscription share is split across the
 * members like any other, and its amount goes into the Org Admin's subscription fund.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fixed_costs', function (Blueprint $table) {
            $table->boolean('is_subscription')->default(false)->after('monthly_amount');
        });
    }

    public function down(): void
    {
        Schema::table('fixed_costs', function (Blueprint $table) {
            $table->dropColumn('is_subscription');
        });
    }
};
