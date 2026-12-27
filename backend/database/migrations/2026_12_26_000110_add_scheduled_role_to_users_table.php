<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Role delegation with a future start: the next manager's term is kept on their row until its
 * start day, when the handover happens. A canteen has one upcoming handover at a time.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->date('scheduled_role_starts_on')->nullable()->after('role_ends_on');
            $table->date('scheduled_role_ends_on')->nullable()->after('scheduled_role_starts_on');
            $table->index('scheduled_role_starts_on');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['scheduled_role_starts_on']);
            $table->dropColumn(['scheduled_role_starts_on', 'scheduled_role_ends_on']);
        });
    }
};
