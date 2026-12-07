<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    protected $connection = 'sqlsrv';

    public function up(): void
    {
        Schema::connection('sqlsrv')->table('attendance_log', function (Blueprint $table): void {
            $table->string('employee_no', 50)->nullable();
            $table->string('wfh_punch_type', 10)->nullable();
        });

        // Category is nvarchar(max), so use a short indexed discriminator for
        // SQL Server to enforce one event of each kind per employee and date.
        DB::connection('sqlsrv')->statement(
            'CREATE UNIQUE INDEX [attendance_log_wfh_punch_unique] '
            .'ON [dbo].[attendance_log] ([employee_no], [date], [wfh_punch_type]) '
            .'WHERE [employee_no] IS NOT NULL AND [wfh_punch_type] IS NOT NULL',
        );
    }

    public function down(): void
    {
        DB::connection('sqlsrv')->statement(
            'DROP INDEX [attendance_log_wfh_punch_unique] ON [dbo].[attendance_log]',
        );

        Schema::connection('sqlsrv')->table('attendance_log', function (Blueprint $table): void {
            $table->dropColumn(['employee_no', 'wfh_punch_type']);
        });
    }
};
