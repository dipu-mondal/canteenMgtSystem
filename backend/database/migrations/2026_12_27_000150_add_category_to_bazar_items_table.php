<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Bazar Management: a bazar item sits under one of the canteen's bazar categories, picked when the
 * Org Admin adds it. Taking a category off the list keeps its items, without a category.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bazar_items', function (Blueprint $table) {
            $table->foreignId('bazar_category_id')->nullable()->after('canteen_id')->constrained('bazar_categories')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('bazar_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('bazar_category_id');
        });
    }
};
