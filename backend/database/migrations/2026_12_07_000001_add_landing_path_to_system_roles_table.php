<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('system_roles', function (Blueprint $table): void {
            $table->string('landing_path', 255)->nullable()->after('description');
        });

        DB::table('system_roles')->where('key', 'basic_user')->update(['landing_path' => '/attendance']);
        DB::table('system_roles')->whereIn('key', ['admin', 'super_admin'])->update(['landing_path' => '/dashboard']);
    }

    public function down(): void
    {
        Schema::table('system_roles', function (Blueprint $table): void {
            $table->dropColumn('landing_path');
        });
    }
};
