<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wfh_approval_notifications', function (Blueprint $table): void {
            $table->id();
            $table->string('employee_no', 50);
            $table->string('transaction_id', 8);
            $table->unsignedTinyInteger('approval_level');
            $table->string('approved_by', 150);
            $table->timestamp('created_at')->useCurrent();
            $table->timestamp('read_at')->nullable();

            $table->unique(['employee_no', 'transaction_id', 'approval_level'], 'wfh_notification_request_level_unique');
            $table->index(['employee_no', 'read_at', 'created_at'], 'wfh_notification_inbox_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wfh_approval_notifications');
    }
};
