<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The canteen's own contact mailbox, kept on the tenant so the organization profile on the
 * setup screen can carry it next to the phone number.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->string('email', 190)->nullable()->after('slogan');
        });
    }

    public function down(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->dropColumn('email');
        });
    }
};
