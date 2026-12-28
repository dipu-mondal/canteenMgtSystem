<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The first-login credential reset (BR-25) is gone: a member signs in with the login id and
 * password the Org Admin handed over and goes straight to Account Settings. The flag that held
 * every module shut until that reset has nothing left to guard.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('must_change_credentials');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('must_change_credentials')->default(false);
        });
    }
};
