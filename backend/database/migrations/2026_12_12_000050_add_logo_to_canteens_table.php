<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The tenant's own logo: uploaded by the org admin on the setup screen and shown at the top
 * of the sidebar. It belongs to the canteen, not to the product, so the company mark is never
 * swapped for it. When it is empty the sidebar draws the canteen's first letter instead.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->string('logo_path')->nullable()->after('slogan');
        });
    }

    public function down(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->dropColumn('logo_path');
        });
    }
};