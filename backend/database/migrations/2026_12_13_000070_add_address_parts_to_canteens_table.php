<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The address the setup form collects one unit at a time, kept apart so the form can fill itself again. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->string('division', 60)->nullable()->after('address');
            $table->string('district', 60)->nullable()->after('division');
            $table->string('thana', 60)->nullable()->after('district');
            $table->string('area', 120)->nullable()->after('thana');
        });
    }

    public function down(): void
    {
        Schema::table('canteens', function (Blueprint $table) {
            $table->dropColumn(['division', 'district', 'thana', 'area']);
        });
    }
};
