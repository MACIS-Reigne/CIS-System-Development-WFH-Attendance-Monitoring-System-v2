<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    protected $connection = 'sqlsrv';

    public function up(): void
    {
        Schema::connection('sqlsrv')->table('laptop_assignment_temp', function (Blueprint $table): void {
            $table->boolean('is_deleted')->default(false);
            $table->string('deleted_by', 255)->nullable();
            $table->dateTime('deleted_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::connection('sqlsrv')->table('laptop_assignment_temp', function (Blueprint $table): void {
            $table->dropColumn(['is_deleted', 'deleted_by', 'deleted_at']);
        });
    }
};
