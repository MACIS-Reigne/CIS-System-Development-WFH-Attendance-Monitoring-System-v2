<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Request extends Model
{
    protected $connection = 'sqlsrv';

    protected $table = 'wfh_request_list';

    // This table has no declared primary key, and transaction_id is not unique.
    protected $primaryKey = null;

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = [
        'transaction_id',
        'empnum',
        'name',
        'request_date',
        'request_time_in',
        'request_time_out',
        'purpose',
        'status',
        'first_approver',
        'first_approve_date',
        'final_approver',
        'final_approver_date',
        'transaction_date',
        'isCancelled',
        'cancelled_by',
        'cancelled_date',
        'cancelled_reason',
    ];

    protected $casts = [
        'status' => 'integer',
        'isCancelled' => 'boolean',
    ];
}
