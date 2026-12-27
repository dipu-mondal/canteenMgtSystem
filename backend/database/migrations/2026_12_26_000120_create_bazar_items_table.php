<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Bazar Management: the Org Admin keeps two lists for the canteen, the bazar items and the
 * measurement units, each a name written in on its own. A bazar expense points at the item and
 * the unit the manager picked and carries the quantity; its written line stays, so an item or unit
 * taken off a list leaves past expenses as they were.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['bazar_items', 'bazar_units'] as $list) {
            Schema::create($list, function (Blueprint $table) {
                $table->id();
                $table->foreignId('canteen_id')->constrained('canteens')->cascadeOnDelete();
                $table->string('name', 60);
                $table->timestamps();
                $table->unique(['canteen_id', 'name']);
            });
        }

        Schema::table('bazar_expenses', function (Blueprint $table) {
            $table->foreignId('bazar_item_id')->nullable()->after('recorded_by')->constrained('bazar_items')->nullOnDelete();
            $table->foreignId('bazar_unit_id')->nullable()->after('bazar_item_id')->constrained('bazar_units')->nullOnDelete();
            $table->decimal('quantity', 10, 2)->nullable()->after('bazar_unit_id');
        });
    }

    public function down(): void
    {
        Schema::table('bazar_expenses', function (Blueprint $table) {
            $table->dropConstrainedForeignId('bazar_item_id');
            $table->dropConstrainedForeignId('bazar_unit_id');
            $table->dropColumn('quantity');
        });

        Schema::dropIfExists('bazar_units');
        Schema::dropIfExists('bazar_items');
    }
};
