<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Account Settings: a dining member (Member or Manager) confirms the details the Org Admin
 * entered and adds their own. `profile_completed_at` stays empty until that first save, and
 * while it is empty every other member and manager page stays closed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('photo_path', 255)->nullable()->after('short_address');
            $table->date('date_of_birth')->nullable()->after('photo_path');
            $table->string('blood_group', 3)->nullable()->after('date_of_birth');
            $table->string('emergency_contact_name', 120)->nullable()->after('blood_group');
            $table->string('emergency_contact_phone', 40)->nullable()->after('emergency_contact_name');
            $table->string('emergency_contact_relation', 60)->nullable()->after('emergency_contact_phone');
            $table->string('profession', 120)->nullable()->after('emergency_contact_relation');
            $table->string('room_no', 40)->nullable()->after('profession');
            $table->timestamp('profile_completed_at')->nullable()->after('room_no');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'photo_path', 'date_of_birth', 'blood_group', 'emergency_contact_name',
                'emergency_contact_phone', 'emergency_contact_relation', 'profession', 'room_no',
                'profile_completed_at',
            ]);
        });
    }
};
