<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * BR-13: a member cannot post a notice, but can write to the manager. The message lands in the
 * manager's message box; the manager answers it with a personal notice to that member, which the
 * message then points at.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('manager_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('canteen_id')->constrained()->cascadeOnDelete();
            $table->foreignId('sender_id')->constrained('users')->cascadeOnDelete();
            $table->string('subject', 160);
            $table->text('body');
            $table->foreignId('reply_notice_id')->nullable()->constrained('notices')->nullOnDelete();
            $table->timestamp('read_at')->nullable();
            $table->timestamps();

            $table->index(['canteen_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('manager_messages');
    }
};
