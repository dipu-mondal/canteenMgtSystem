<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The day an account was deactivated: an inactive member's role ended that day, and the Role
 * delegation roster prints it as the role end. Accounts that are already inactive take the day
 * their row was last changed, the closest record of when they were switched off.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->date('deactivated_on')->nullable()->after('status');
        });

        DB::table('users')
            ->where('status', 'INACTIVE')
            ->whereNull('deactivated_on')
            ->update(['deactivated_on' => DB::raw('DATE(updated_at)')]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('deactivated_on');
        });
    }
};
