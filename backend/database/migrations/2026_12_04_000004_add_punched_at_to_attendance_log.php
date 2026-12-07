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
            $table->dateTime('punched_at')->nullable();
        });

        DB::connection('sqlsrv')->statement(
            "UPDATE [dbo].[attendance_log] "
            .'SET [punched_at] = TRY_CONVERT(datetime2(0), '
            ."CONCAT(CONVERT(varchar(10), [date], 23), ' ', CONVERT(varchar(8), [time], 108))) "
            .'WHERE [date] IS NOT NULL AND [time] IS NOT NULL',
        );
    }

    public function down(): void
    {
        Schema::connection('sqlsrv')->table('attendance_log', function (Blueprint $table): void {
            $table->dropColumn('punched_at');
        });
    }
};
