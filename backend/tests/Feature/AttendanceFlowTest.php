<?php

declare(strict_types=1);

use App\Http\Controllers\AttendanceController;
use App\Models\User;
use App\Services\AccessControl\UserAccessService;
use App\Services\WorkflowAttendanceNotificationPublisher;
use Carbon\CarbonImmutable;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpKernel\Exception\HttpException;

beforeEach(function (): void {
    config(['database.connections.sqlsrv' => [
        'driver' => 'sqlite',
        'database' => ':memory:',
        'prefix' => '',
        'foreign_key_constraints' => false,
    ]]);
    DB::purge('sqlsrv');

    Schema::connection('sqlsrv')->create('wfh_request_list', function (Blueprint $table): void {
        $table->string('transaction_id', 20)->nullable();
        $table->string('empnum', 50);
        $table->string('name', 100)->nullable();
        $table->string('request_date', 10);
        $table->string('request_time_in', 16)->nullable();
        $table->string('request_time_out', 16)->nullable();
        $table->integer('status')->nullable();
        $table->boolean('isCancelled')->nullable();
    });

    Schema::connection('sqlsrv')->create('attendance_log', function (Blueprint $table): void {
        $table->increments('id');
        $table->string('name', 30);
        $table->string('department', 30);
        $table->string('section', 30);
        $table->string('category');
        $table->string('date', 10);
        $table->string('time', 16);
        $table->text('Remarks')->nullable();
        $table->text('dar')->nullable();
        $table->dateTime('punched_at')->nullable();
        $table->string('employee_no', 50)->nullable();
        $table->unique(['employee_no', 'date', 'category'], 'attendance_log_wfh_punch_unique');
    });
});

afterEach(function (): void {
    CarbonImmutable::setTestNow();
    DB::purge('sqlsrv');
    DB::purge('sqlsrv_matemployees_reader');
});

function attendanceFlowRequest(string $employeeNo = '10082', array $input = []): Request
{
    $request = Request::create('/api/attendance', 'GET', $input);
    $user = new User;
    $user->setRawAttributes([
        'employee_no' => $employeeNo,
        'first_name' => 'Aisha',
        'last_name' => 'Asplico',
        'department' => 'Operations',
        'section' => 'Support',
    ], true);
    $request->setUserResolver(static fn (): User => $user);

    return $request;
}

function addApprovedAttendanceDate(string $date, string $employeeNo = '10082', bool $cancelled = false): void
{
    DB::connection('sqlsrv')->table('wfh_request_list')->insert([
        'transaction_id' => 'WFH00001',
        'empnum' => $employeeNo,
        'name' => 'Asplico, Aisha',
        'request_date' => $date,
        'request_time_in' => '08:00:00',
        'request_time_out' => '17:00:00',
        'status' => $cancelled ? null : 2,
        'isCancelled' => $cancelled,
    ]);
}

function attendancePunchRow(string $employeeNo, string $date, string $type, string $department = 'Operations'): void
{
    DB::connection('sqlsrv')->table('attendance_log')->insert([
        'name' => 'Asplico, Aisha',
        'department' => $department,
        'section' => 'Support',
        'category' => $type,
        'date' => $date,
        'time' => $type === 'time-in' ? '08:10:00' : '17:05:00',
        'employee_no' => $employeeNo,
    ]);
}

it('records one time in and one time out on an approved Manila date', function (): void {
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-01 08:10:00', 'Asia/Manila'));
    addApprovedAttendanceDate('2026-12-01');
    $publisher = Mockery::mock(WorkflowAttendanceNotificationPublisher::class);
    $publisher->shouldReceive('publish')->once()->withArgs(
        static fn (int $id, string $employeeNo, string $name, string $type, CarbonImmutable $at): bool =>
            $id > 0 && $employeeNo === '10082' && $name === 'Asplico, Aisha'
            && $type === 'time-in' && $at->format('Y-m-d H:i:s') === '2026-12-01 08:10:00',
    );
    $publisher->shouldReceive('publish')->once()->withArgs(
        static fn (int $id, string $employeeNo, string $name, string $type, CarbonImmutable $at): bool =>
            $id > 0 && $employeeNo === '10082' && $name === 'Asplico, Aisha'
            && $type === 'time-out' && $at->format('Y-m-d H:i:s') === '2026-12-01 17:05:00',
    );
    app()->instance(WorkflowAttendanceNotificationPublisher::class, $publisher);
    $controller = new AttendanceController;

    $timeIn = $controller->timeIn(attendanceFlowRequest());
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-01 17:05:00', 'Asia/Manila'));
    $timeOut = $controller->timeOut(attendanceFlowRequest(input: ['accomplishments' => 'Completed the support queue.']));

    expect($timeIn->getStatusCode())->toBe(200)
        ->and($timeOut->getStatusCode())->toBe(200)
        ->and(DB::connection('sqlsrv')->table('attendance_log')->count())->toBe(2)
        ->and(DB::connection('sqlsrv')->table('attendance_log')->where('category', 'time-in')->value('time'))->toBe('08:10:00')
        ->and(DB::connection('sqlsrv')->table('attendance_log')->where('category', 'time-out')->value('time'))->toBe('17:05:00')
        ->and(DB::connection('sqlsrv')->table('attendance_log')->where('category', 'time-out')->value('dar'))->toBe('Completed the support queue.');
});

it('requires accomplishments before recording time out', function (): void {
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-01 08:10:00', 'Asia/Manila'));
    addApprovedAttendanceDate('2026-12-01');
    $controller = new AttendanceController;
    $controller->timeIn(attendanceFlowRequest());

    expect(fn () => $controller->timeOut(attendanceFlowRequest(input: ['accomplishments' => '   '])))
        ->toThrow(\Illuminate\Validation\ValidationException::class);
    expect(DB::connection('sqlsrv')->table('attendance_log')->where('category', 'time-out')->count())->toBe(0);
});

it('rejects a new time in without approval and blocks a duplicate punch', function (): void {
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-01 08:10:00', 'Asia/Manila'));
    $publisher = Mockery::mock(WorkflowAttendanceNotificationPublisher::class);
    $publisher->shouldReceive('publish')->once();
    app()->instance(WorkflowAttendanceNotificationPublisher::class, $publisher);
    $controller = new AttendanceController;

    expect(fn () => $controller->timeIn(attendanceFlowRequest()))
        ->toThrow(\Illuminate\Validation\ValidationException::class);

    addApprovedAttendanceDate('2026-12-01');
    $controller->timeIn(attendanceFlowRequest());

    expect(fn () => $controller->timeIn(attendanceFlowRequest()))
        ->toThrow(HttpException::class);
});

it('allows time out after an approval is canceled and lets the next approved day start', function (): void {
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-01 08:10:00', 'Asia/Manila'));
    addApprovedAttendanceDate('2026-12-01');
    $controller = new AttendanceController;
    $controller->timeIn(attendanceFlowRequest());
    DB::connection('sqlsrv')->table('wfh_request_list')->update(['status' => null, 'isCancelled' => true]);

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-01 17:05:00', 'Asia/Manila'));
    expect($controller->timeOut(attendanceFlowRequest(input: ['accomplishments' => 'Finished daily reporting.']))->getStatusCode())->toBe(200);

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-02 08:10:00', 'Asia/Manila'));
    addApprovedAttendanceDate('2026-12-02');
    $today = $controller->today(attendanceFlowRequest())->getData(true)['data'];

    expect($today['date'])->toBe('2026-12-02')
        ->and($today['can_time_in'])->toBeTrue()
        ->and($today['time_in'])->toBeNull();
});

it('matches legacy logs to employees by name and lets admins filter by department', function (): void {
    config(['database.connections.sqlsrv_matemployees_reader' => config('database.connections.sqlsrv')]);
    $directory = DB::connection('sqlsrv_matemployees_reader');
    $directory->getPdo()->sqliteCreateFunction('concat', static fn (...$parts): string => implode('', $parts));
    $directory->getSchemaBuilder()->create('tbl_employees', function (Blueprint $table): void {
        $table->string('employee_no', 50);
        $table->string('first_name');
        $table->string('last_name');
    });
    $directory->table('tbl_employees')->insert([
        ['employee_no' => '10082', 'first_name' => 'Aisha', 'last_name' => 'Asplico'],
        ['employee_no' => '20001', 'first_name' => 'Other', 'last_name' => 'Employee'],
    ]);

    attendancePunchRow('10082', '2026-12-01', 'time-in');
    attendancePunchRow('20001', '2026-12-01', 'time-in', 'Finance');
    DB::connection('sqlsrv')->table('attendance_log')->insert([
        'name' => 'Asplico, Aisha',
        'department' => 'Operations',
        'section' => 'Legacy',
        'category' => 'time-out',
        'date' => '2025-01-01',
        'time' => '17:00:00',
    ]);
    DB::connection('sqlsrv')->table('attendance_log')->insert([
        'name' => 'Aisha Asplico',
        'department' => 'Finance',
        'section' => 'Legacy',
        'category' => 'time-in',
        'date' => '2025-01-02',
        'time' => '08:00:00',
    ]);
    DB::connection('sqlsrv')->table('attendance_log')->insert([
        'name' => 'Asplico, Aisha',
        'department' => 'Finance',
        'section' => 'Support',
        'category' => 'time-out',
        'date' => '2025-01-03',
        'time' => '17:00:00',
        'employee_no' => '20001',
    ]);
    $controller = new AttendanceController;
    $employeeRoles = Mockery::mock(UserAccessService::class);
    $employeeRoles->shouldReceive('resolveRolesForUser')->twice()->andReturn(collect());

    $employeeLogs = $controller->logs(attendanceFlowRequest(input: ['scope' => 'all', 'department' => 'Finance']), $employeeRoles)->getData(true)['data'];
    $directory->table('tbl_employees')->insert([
        'employee_no' => '30001',
        'first_name' => 'AISHA',
        'last_name' => 'ASPLICO',
    ]);
    $employeeLogsWithDuplicateName = $controller->logs(attendanceFlowRequest(), $employeeRoles)->getData(true)['data'];

    $adminRoles = Mockery::mock(UserAccessService::class);
    $adminRoles->shouldReceive('resolveRolesForUser')->twice()->andReturn(collect([(object) ['key' => 'admin']]));
    $adminLogs = $controller->logs(attendanceFlowRequest('90000', ['department' => 'Operations']), $adminRoles)
        ->getData(true)['data'];
    $adminOwnLogs = $controller->logs(attendanceFlowRequest('10082', ['scope' => 'mine', 'department' => 'Finance']), $adminRoles)
        ->getData(true)['data'];

    expect(collect($employeeLogs['items'])->pluck('date')->all())->toBe(['2026-12-01', '2025-01-02', '2025-01-01'])
        ->and(collect($employeeLogsWithDuplicateName['items'])->pluck('employee_no')->all())->toBe(['10082'])
        ->and(count($adminLogs['items']))->toBe(2)
        ->and(collect($adminLogs['items'])->pluck('department')->unique()->all())->toBe(['Operations'])
        ->and(count($adminOwnLogs['items']))->toBe(3)
        ->and(collect($adminOwnLogs['items'])->pluck('employee_no')->filter()->values()->all())->toBe(['10082']);
});

it('loads attendance logs in bounded pages', function (): void {
    for ($index = 0; $index < 26; $index++) {
        attendancePunchRow('10082', CarbonImmutable::parse('2026-11-01')->addDays($index)->toDateString(), 'time-in');
    }

    $roles = Mockery::mock(UserAccessService::class);
    $roles->shouldReceive('resolveRolesForUser')->twice()->andReturn(collect([(object) ['key' => 'admin']]));
    $controller = new AttendanceController;
    $first = $controller->logs(attendanceFlowRequest(input: ['per_page' => 25, 'page' => 1]), $roles)->getData(true)['data'];
    $second = $controller->logs(attendanceFlowRequest(input: ['per_page' => 25, 'page' => 2]), $roles)->getData(true)['data'];

    expect(count($first['items']))->toBe(25)
        ->and($first['pagination']['has_more'])->toBeTrue()
        ->and(count($second['items']))->toBe(1)
        ->and($second['pagination']['has_more'])->toBeFalse();
});
