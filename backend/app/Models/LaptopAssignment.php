<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Builder;

class LaptopAssignment extends Model
{
    protected $connection = 'sqlsrv';

    protected $table = 'laptop_assignment_temp';

    // The legacy assignment table has no id or timestamp columns.
    protected $primaryKey = null;

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = [
        'empnum',
        'ctrl_no',
        'model',
        'sn',
        'os',
    ];

    protected $casts = [
        'is_deleted' => 'boolean',
        'deleted_at' => 'datetime',
    ];

    public function scopeActive(Builder $query): Builder
    {
        return $query->where(static fn (Builder $builder) => $builder
            ->where('is_deleted', false)->orWhereNull('is_deleted'));
    }
}
