<?php

namespace App\Models;

use App\Traits\ReadOnlyTrait;
use Illuminate\Database\Eloquent\Model;

class ApprovalEmployee extends Model
{
    use ReadOnlyTrait;

    protected $connection = 'sqlsrv_matemployees_reader';

    protected $table = 'tbl_employees';

    protected $guarded = ['*'];

    public $timestamps = false;

    protected $casts = [
        'id' => 'integer',
        'employee_no' => 'string',
        'superior_employee_id' => 'integer',
    ];
}
