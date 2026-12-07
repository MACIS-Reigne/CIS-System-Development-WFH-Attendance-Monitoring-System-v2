<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AttendanceLog extends Model
{
    protected $connection = 'sqlsrv';

    protected $table = 'attendance_log';

    protected $primaryKey = 'id';

    public $timestamps = false;

    protected $fillable = [
        'name',
        'department',
        'section',  
        'category',
        'date',
        'time',
        'punched_at',
        'Remarks',
        'dar',
        'employee_no',
    ];
}
