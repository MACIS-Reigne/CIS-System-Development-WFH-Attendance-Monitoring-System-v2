<?php

declare(strict_types=1);

use App\Http\Controllers\GatepassController;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

beforeEach(function (): void {
    config(['database.connections.sqlsrv' => [
        'driver' => 'sqlite',
        'database' => ':memory:',
        'prefix' => '',
        'foreign_key_constraints' => false,
    ]]);
    DB::purge('sqlsrv');

    Schema::connection('sqlsrv')->create('wfh_request_list', function (Blueprint $table): void {
        $table->string('transaction_id');
        $table->string('empnum');
        $table->string('name');
        $table->string('request_date');
        $table->string('request_time_in')->nullable();
        $table->string('request_time_out')->nullable();
        $table->string('purpose')->nullable();
        $table->integer('status')->nullable();
        $table->boolean('isCancelled')->nullable();
        $table->string('first_approver')->nullable();
        $table->string('final_approver')->nullable();
        $table->string('transaction_date')->nullable();
    });
    Schema::connection('sqlsrv')->create('laptop_assignment_temp', function (Blueprint $table): void {
        $table->string('empnum');
        $table->string('ctrl_no')->nullable();
        $table->string('model')->nullable();
        $table->string('sn')->nullable();
        $table->string('os')->nullable();
        $table->boolean('is_deleted')->default(false);
        $table->string('deleted_by')->nullable();
        $table->dateTime('deleted_at')->nullable();
    });
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-02 09:00:00', 'Asia/Manila'));
});

afterEach(function (): void {
    CarbonImmutable::setTestNow();
    DB::purge('sqlsrv');
});

function gatepassRequest(): Request
{
    $request = Request::create('/api/requests/gatepass', 'GET');
    $user = new User;
    $user->setRawAttributes(['employee_no' => '10082', 'department' => 'Operations'], true);
    $request->setUserResolver(static fn (): User => $user);

    return $request;
}

function addGatepassRequest(
    string $id,
    string $employeeNo,
    string $date,
    ?int $status = 2,
    bool $cancelled = false,
    string $firstApprover = 'Basino, Alexandre',
): void
{
    DB::connection('sqlsrv')->table('wfh_request_list')->insert([
        'transaction_id' => $id,
        'empnum' => $employeeNo,
        'name' => 'Asplico, Aisha',
        'request_date' => $date,
        'request_time_in' => '08:00:00',
        'request_time_out' => '17:00:00',
        'purpose' => 'Work from home',
        'status' => $status,
        'isCancelled' => $cancelled,
        'first_approver' => $firstApprover,
        'final_approver' => 'Sabug, Mariano',
        'transaction_date' => '2026-11-27 10:00:00',
    ]);
}

it('combines only this employee’s approved WFH dates into one weekly gatepass', function (): void {
    addGatepassRequest('MON', '10082', '2026-11-30');
    addGatepassRequest('MON', '10082', '2026-12-01');
    addGatepassRequest('SUN', '10082', '2026-12-06', firstApprover: 'Reyes, John Dominique');
    addGatepassRequest('BEFORE', '10082', '2026-11-29');
    addGatepassRequest('AFTER', '10082', '2026-12-07');
    addGatepassRequest('PENDING', '10082', '2026-12-02', 1);
    addGatepassRequest('CANCELLED', '10082', '2026-12-03', null, true);
    addGatepassRequest('OTHER', '20001', '2026-12-02');

    DB::connection('sqlsrv')->table('laptop_assignment_temp')->insert([
        ['empnum' => '10082', 'ctrl_no' => 'C-42', 'model' => 'ThinkPad', 'sn' => 'SN-42', 'os' => 'Windows 11', 'is_deleted' => false],
        ['empnum' => '10082', 'ctrl_no' => 'C-OLD', 'model' => 'Old', 'sn' => 'SN-OLD', 'os' => null, 'is_deleted' => true],
        ['empnum' => '20001', 'ctrl_no' => 'OTHER', 'model' => 'Other', 'sn' => 'OTHER', 'os' => 'Other', 'is_deleted' => false],
    ]);

    $data = (new GatepassController)->index(gatepassRequest())->getData(true)['data'];

    expect($data['week_start'])->toBe('2026-11-30')
        ->and($data['week_end'])->toBe('2026-12-06')
        ->and($data['gatepass']['request_date'])->toBe('2026-11-30')
        ->and($data['gatepass']['date_issued'])->toBe('2026-11-29')
        ->and($data['gatepass']['estimated_date_return'])->toBe('2026-12-07')
        ->and($data['gatepass']['requested_by'])->toBe(['Asplico, Aisha'])
        ->and($data['gatepass']['noted_by'])->toBe(['Basino, Alexandre', 'Reyes, John Dominique'])
        ->and($data['gatepass']['approved_by'])->toBe(['Sabug, Mariano'])
        ->and($data['gatepass']['schedules'])->toBe([
            ['transaction_id' => 'MON', 'date' => '2026-11-30', 'time_in' => '08:00', 'time_out' => '17:00'],
            ['transaction_id' => 'MON', 'date' => '2026-12-01', 'time_in' => '08:00', 'time_out' => '17:00'],
            ['transaction_id' => 'SUN', 'date' => '2026-12-06', 'time_in' => '08:00', 'time_out' => '17:00'],
        ])
        ->and($data['laptops'])->toBe([[
            'control_no' => 'C-42',
            'model_no' => 'ThinkPad',
            'serial_no' => 'SN-42',
            'os' => 'Windows 11',
        ]]);
});

it('returns an empty gatepass when there is no approved date this week', function (): void {
    addGatepassRequest('PENDING', '10082', '2026-12-02', 1);
    addGatepassRequest('OTHER', '20001', '2026-12-02');
    DB::connection('sqlsrv')->table('laptop_assignment_temp')->insert([
        'empnum' => '10082', 'ctrl_no' => 'C-42', 'model' => 'ThinkPad', 'sn' => 'SN-42', 'os' => 'Windows 11',
    ]);

    $data = (new GatepassController)->index(gatepassRequest())->getData(true)['data'];

    expect($data['gatepass'])->toBeNull()
        ->and($data['laptops'])->toBe([]);
});

it('does not provide a gatepass without an active laptop assignment', function (): void {
    addGatepassRequest('MON', '10082', '2026-12-01');
    $withoutAssignment = (new GatepassController)->index(gatepassRequest())->getData(true)['data'];
    DB::connection('sqlsrv')->table('laptop_assignment_temp')->insert([
        'empnum' => '10082', 'ctrl_no' => 'C-OLD', 'model' => 'Old', 'sn' => 'SN-OLD',
        'os' => null, 'is_deleted' => true,
    ]);

    $data = (new GatepassController)->index(gatepassRequest())->getData(true)['data'];

    expect($withoutAssignment['gatepass'])->toBeNull()
        ->and($withoutAssignment['unavailable_reason'])->toBe('missing_laptop_assignment')
        ->and($data['gatepass'])->toBeNull()
        ->and($data['laptops'])->toBe([])
        ->and($data['unavailable_reason'])->toBe('missing_laptop_assignment');
});
