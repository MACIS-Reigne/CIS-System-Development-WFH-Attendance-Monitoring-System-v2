<?php

namespace App\Models;

use App\Traits\ReadOnlyTrait;
use Illuminate\Database\Eloquent\Model;

class ApprovalList extends Model
{
    use ReadOnlyTrait;

    protected $connection = 'sqlsrv';

    protected $table = 'wfh_request_list';

    protected $guarded = ['*'];

    public $timestamps = false;

    protected $casts = [
        'status' => 'integer',
        'isCancelled' => 'boolean',
    ];
}
