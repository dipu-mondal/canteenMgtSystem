<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Bazar Management: the third list the Org Admin keeps for the canteen, the bazar categories
 * (vegetables, fish, spices...), each a name written in on its own, like the items and the units.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bazar_categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('canteen_id')->constrained('canteens')->cascadeOnDelete();
            $table->string('name', 60);
            $table->timestamps();
            $table->unique(['canteen_id', 'name']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bazar_categories');
    }
};
