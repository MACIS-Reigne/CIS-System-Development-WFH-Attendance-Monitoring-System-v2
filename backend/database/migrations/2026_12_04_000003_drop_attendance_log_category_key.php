<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    protected $connection = 'sqlsrv';

    public function up(): void
    {
        DB::connection('sqlsrv')->statement(
            'DROP INDEX [attendance_log_wfh_punch_unique] ON [dbo].[attendance_log]',
        );
        DB::connection('sqlsrv')->statement(
            'ALTER TABLE [dbo].[attendance_log] DROP COLUMN [attendance_log_category_key]',
        );
    }

    public function down(): void
    {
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
    }
};
