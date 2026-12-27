<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Role delegation: every roster role has a term. `role_started_on` is the day the account took
 * its current role; `role_ends_on` is the last day of a manager's term (a member's term is open,
 * so it stays null). Accounts that already exist start their term on the day they were created.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->date('role_started_on')->nullable()->after('role');
            $table->date('role_ends_on')->nullable()->after('role_started_on');
            $table->index(['role', 'role_ends_on']);
        });

        DB::table('users')->whereNull('role_started_on')->update(['role_started_on' => DB::raw('DATE(created_at)')]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['role', 'role_ends_on']);
            $table->dropColumn(['role_started_on', 'role_ends_on']);
        });
    }
};
