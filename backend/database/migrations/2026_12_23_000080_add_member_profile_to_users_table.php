<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Members Management: a roster account carries its name in two parts, plus the id number
 * and the short address line the Org Admin fills on the add form. `name` stays the display
 * name built from the two parts, so every existing screen keeps reading one field.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('first_name', 80)->nullable()->after('name');
            $table->string('last_name', 80)->nullable()->after('first_name');
            $table->string('nid', 40)->nullable()->after('phone');
            $table->string('short_address', 190)->nullable()->after('nid');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['first_name', 'last_name', 'nid', 'short_address']);
        });
    }
};
