<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The canteen's own tagline: typed on the create-canteen page, edited on the setup screen,
 * and shown in the sidebar in place of the app slogan when it is set.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->string('slogan', 120)->nullable()->after('name');
        });
    }

    public function down(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->dropColumn('slogan');
        });
    }
};
