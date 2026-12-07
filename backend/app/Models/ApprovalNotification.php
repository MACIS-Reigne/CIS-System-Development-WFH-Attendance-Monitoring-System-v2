<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ApprovalNotification extends Model
{
    protected $connection = 'sqlsrv';

    protected $table = 'wfh_approval_notifications';

    public $timestamps = false;

    protected $guarded = ['*'];

    protected $appends = ['title', 'message'];

    protected $casts = [
        'approval_level' => 'integer',
        'created_at' => 'datetime',
        'read_at' => 'datetime',
    ];

    public function getTitleAttribute(): string
    {
        return match ($this->approval_level) {
            0 => 'WFH request awaiting approval',
            1 => 'First approval completed',
            2 => 'Final approval completed',
            3 => 'Final approval requested',
            default => 'Approval level '.$this->approval_level.' completed',
        };
    }

    public function getMessageAttribute(): string
    {
        return match ($this->approval_level) {
            0 => $this->approved_by.' submitted WFH request '.$this->transaction_id.' for your approval.',
            1 => 'Your WFH request '.$this->transaction_id.' received first approval from '.$this->approved_by.'.',
            2 => 'Your WFH request '.$this->transaction_id.' received final approval from '.$this->approved_by.'.',
            3 => 'WFH request '.$this->transaction_id.' by '.($this->requester_name ?: 'employee').' received first approval from '.$this->approved_by.'.',
            default => 'Your WFH request '.$this->transaction_id.' received level '.$this->approval_level.' approval from '.$this->approved_by.'.',
        };
    }
}
