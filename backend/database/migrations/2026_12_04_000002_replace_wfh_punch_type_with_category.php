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
        DB::connection('sqlsrv')->statement(
            'DROP INDEX [attendance_log_wfh_punch_unique] ON [dbo].[attendance_log]',
        );
        DB::connection('sqlsrv')->statement(
            'ALTER TABLE [dbo].[attendance_log] ADD [attendance_log_category_key] AS '
            .'(CONVERT(nvarchar(30), CASE '
            .'WHEN CONVERT(nvarchar(10), [category]) IN (N\'time-in\', N\'time-out\') '
            .'THEN CONVERT(nvarchar(10), [category]) '
            .'ELSE CONCAT(N\'legacy-\', CONVERT(nvarchar(20), [id])) END)) PERSISTED',
        );
        DB::connection('sqlsrv')->statement(
            'CREATE UNIQUE INDEX [attendance_log_wfh_punch_unique] '
            .'ON [dbo].[attendance_log] ([employee_no], [date], [attendance_log_category_key]) '
            .'WHERE [employee_no] IS NOT NULL',
        );

        Schema::connection('sqlsrv')->table('attendance_log', function (Blueprint $table): void {
            $table->dropColumn('wfh_punch_type');
        });
    }

    public function down(): void
    {
        DB::connection('sqlsrv')->statement(
            'DROP INDEX [attendance_log_wfh_punch_unique] ON [dbo].[attendance_log]',
        );
        DB::connection('sqlsrv')->statement(
            'ALTER TABLE [dbo].[attendance_log] DROP COLUMN [attendance_log_category_key]',
        );

        Schema::connection('sqlsrv')->table('attendance_log', function (Blueprint $table): void {
            $table->string('wfh_punch_type', 10)->nullable();
        });
        DB::connection('sqlsrv')->statement(
            "UPDATE [dbo].[attendance_log] SET [wfh_punch_type] = CONVERT(nvarchar(10), [category]) "
            ."WHERE [employee_no] IS NOT NULL AND [category] IN (N'time-in', N'time-out')",
        );
        DB::connection('sqlsrv')->statement(
            'CREATE UNIQUE INDEX [attendance_log_wfh_punch_unique] '
            .'ON [dbo].[attendance_log] ([employee_no], [date], [wfh_punch_type]) '
            .'WHERE [employee_no] IS NOT NULL AND [wfh_punch_type] IS NOT NULL',
        );
    }
};
