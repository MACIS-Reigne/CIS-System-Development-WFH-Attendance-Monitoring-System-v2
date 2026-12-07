<?php

declare(strict_types=1);

use App\Http\Controllers\WfhRequestController;
use App\Models\User;
use App\Services\AccessControl\UserAccessService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

beforeEach(function (): void {
    $connection = [
        'driver' => 'sqlite',
        'database' => ':memory:',
        'prefix' => '',
        'foreign_key_constraints' => false,
    ];
    config([
        'database.connections.sqlsrv' => $connection,
        'database.connections.sqlsrv_matgallery_reader' => $connection,
    ]);
    DB::purge('sqlsrv');
    DB::purge('sqlsrv_matgallery_reader');

    Schema::connection('sqlsrv')->create('wfh_request_list', function (Blueprint $table): void {
        foreach ([
            'transaction_id', 'empnum', 'name', 'request_date', 'request_time_in',
            'request_time_out', 'purpose', 'status', 'first_approver',
            'first_approve_date', 'final_approver', 'final_approver_date',
            'transaction_date', 'isCancelled', 'cancelled_by', 'cancelled_date',
            'cancelled_reason',
        ] as $column) {
            $table->string($column)->nullable();
        }
    });
    Schema::connection('sqlsrv_matgallery_reader')->create('vw_accounts', function (Blueprint $table): void {
        $table->string('employee_no');
        $table->string('department');
    });

    DB::connection('sqlsrv_matgallery_reader')->table('vw_accounts')->insert([
        ['employee_no' => '10082', 'department' => 'Operations'],
        ['employee_no' => '20001', 'department' => 'Finance'],
    ]);
    DB::connection('sqlsrv')->table('wfh_request_list')->insert([
        ['transaction_id' => 'WFH-1', 'empnum' => '10082', 'name' => 'Aisha', 'request_date' => '2026-12-02', 'transaction_date' => '2026-12-01'],
        ['transaction_id' => 'WFH-2', 'empnum' => '20001', 'name' => 'Other', 'request_date' => '2026-12-02', 'transaction_date' => '2026-12-01'],
    ]);
});

afterEach(function (): void {
    DB::purge('sqlsrv');
    DB::purge('sqlsrv_matgallery_reader');
});

function requestListForRole(string $role, array $input = []): array
{
    $request = Request::create('/api/requests', 'GET', $input);
    $user = new User;
    $user->setRawAttributes(['employee_no' => '10082'], true);
    $request->setUserResolver(static fn (): User => $user);

    $access = Mockery::mock(UserAccessService::class);
    $access->shouldReceive('resolveRolesForUser')->once()->andReturn(
        $role === 'employee' ? collect() : collect([(object) ['key' => $role]]),
    );

    return (new WfhRequestController)->index($request, $access)->getData(true)['data'];
}

it('defaults superadmins to their own requests and lets them view all requests', function (): void {
    $mine = requestListForRole('super_admin');
    $all = requestListForRole('super_admin', ['scope' => 'all']);
    $mineWithDepartment = requestListForRole('super_admin', ['scope' => 'mine', 'department' => 'Finance']);

    expect(collect($mine['items'])->pluck('empnum')->all())->toBe(['10082'])
        ->and(count($all['items']))->toBe(2)
        ->and(collect($mineWithDepartment['items'])->pluck('empnum')->all())->toBe(['10082']);
});

it('keeps admin defaults and limits regular users to their own requests', function (): void {
    expect(count(requestListForRole('admin')['items']))->toBe(2)
        ->and(collect(requestListForRole('admin', ['scope' => 'mine'])['items'])->pluck('empnum')->all())->toBe(['10082'])
        ->and(collect(requestListForRole('employee', ['scope' => 'all'])['items'])->pluck('empnum')->all())->toBe(['10082']);
});

it('loads request pages and department employees in batches', function (): void {
    $employees = [];
    for ($index = 0; $index < 600; $index++) {
        $employees[] = ['employee_no' => (string) (30000 + $index), 'department' => 'Operations'];
    }
    foreach (array_chunk($employees, 100) as $batch) {
        DB::connection('sqlsrv_matgallery_reader')->table('vw_accounts')->insert($batch);
    }

    $requests = [];
    for ($index = 3; $index <= 7; $index++) {
        $requests[] = [
            'transaction_id' => 'WFH-'.$index,
            'empnum' => '10082',
            'name' => 'Aisha',
            'request_date' => '2026-12-02',
            'transaction_date' => '2026-12-01',
        ];
    }
    DB::connection('sqlsrv')->table('wfh_request_list')->insert($requests);

    $first = requestListForRole('admin', ['department' => 'Operations', 'per_page' => 5, 'page' => 1]);
    $second = requestListForRole('admin', ['department' => 'Operations', 'per_page' => 5, 'page' => 2]);

    expect(count($first['items']))->toBe(5)
        ->and($first['pagination']['has_more'])->toBeTrue()
        ->and(count($second['items']))->toBe(1)
        ->and($second['pagination']['has_more'])->toBeFalse();
});
