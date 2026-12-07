<?php

declare(strict_types=1);

use App\Http\Controllers\LaptopAssignmentController;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

beforeEach(function (): void {
    foreach (['sqlsrv', 'sqlsrv_matgallery_reader'] as $connection) {
        config(["database.connections.$connection" => [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
            'foreign_key_constraints' => false,
        ]]);
        DB::purge($connection);
    }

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
    Schema::connection('sqlsrv_matgallery_reader')->create('vw_accounts', function (Blueprint $table): void {
        $table->string('employee_no');
        $table->string('first_name');
        $table->string('last_name');
    });
    DB::connection('sqlsrv_matgallery_reader')->table('vw_accounts')->insert([
        ['employee_no' => '10082', 'first_name' => 'Aisha', 'last_name' => 'Asplico'],
        ['employee_no' => '20001', 'first_name' => 'John', 'last_name' => 'Reyes'],
    ]);
});

afterEach(function (): void {
    DB::purge('sqlsrv');
    DB::purge('sqlsrv_matgallery_reader');
});

function assignmentValues(array $overrides = []): array
{
    return array_replace([
        'empnum' => '10082',
        'ctrl_no' => 'C-42',
        'model' => 'ThinkPad',
        'sn' => 'SN-42',
        'os' => null,
    ], $overrides);
}

function assignmentRequest(string $method, array $values): Request
{
    $request = Request::create('/', $method, $values);
    $user = new User;
    $user->setRawAttributes(['employee_no' => '20001'], true);
    $request->setUserResolver(static fn (): User => $user);

    return $request;
}

it('lists assignments with names and shows five employees by default', function (): void {
    DB::connection('sqlsrv')->table('laptop_assignment_temp')->insert([
        assignmentValues(),
        assignmentValues(['empnum' => '99999', 'ctrl_no' => 'C-43']),
    ]);
    DB::connection('sqlsrv_matgallery_reader')->table('vw_accounts')->insert([
        ['employee_no' => '30001', 'first_name' => 'Ben', 'last_name' => 'Baker'],
        ['employee_no' => '30002', 'first_name' => 'Cara', 'last_name' => 'Carter'],
        ['employee_no' => '30003', 'first_name' => 'Dee', 'last_name' => 'Davis'],
        ['employee_no' => '30004', 'first_name' => 'Eli', 'last_name' => 'Evans'],
        ['employee_no' => '30005', 'first_name' => 'Fay', 'last_name' => 'Foster'],
    ]);

    $controller = new LaptopAssignmentController;
    $rows = $controller->index()->getData(true)['data'];
    $defaultUsers = $controller->users(Request::create('/', 'GET'))->getData(true)['data'];
    $users = $controller->users(Request::create('/', 'GET', ['search' => 'Aisha']))->getData(true)['data'];

    expect($rows)->toHaveCount(2)
        ->and($rows[0]['employee_name'])->toBe('Aisha Asplico')
        ->and($rows[1]['employee_name'])->toBe('User not found')
        ->and(collect($defaultUsers)->pluck('employee_no')->all())
        ->toBe(['10082', '30001', '30002', '30003', '30004'])
        ->and($users)->toBe([['employee_no' => '10082', 'name' => 'Aisha Asplico']]);
});

it('adds and edits an assignment in the legacy table without id or timestamps', function (): void {
    $controller = new LaptopAssignmentController;
    $original = assignmentValues();
    $created = $controller->store(Request::create('/', 'POST', $original));
    $updated = $controller->update(Request::create('/', 'PUT', [
        ...assignmentValues(['empnum' => '20001', 'model' => 'Latitude', 'os' => 'Windows 11']),
        'original' => $original,
    ]));

    expect($created->getStatusCode())->toBe(201)
        ->and($updated->getStatusCode())->toBe(200)
        ->and(DB::connection('sqlsrv')->table('laptop_assignment_temp')->first()->empnum)->toBe('20001')
        ->and(DB::connection('sqlsrv')->table('laptop_assignment_temp')->first()->model)->toBe('Latitude');
});

it('rejects users absent from User and ambiguous edits', function (): void {
    $controller = new LaptopAssignmentController;
    expect(fn () => $controller->store(Request::create('/', 'POST', assignmentValues(['empnum' => '99999']))))
        ->toThrow(ValidationException::class);

    DB::connection('sqlsrv')->table('laptop_assignment_temp')->insert([assignmentValues(), assignmentValues()]);
    expect(fn () => $controller->update(Request::create('/', 'PUT', [
        ...assignmentValues(['model' => 'Latitude']),
        'original' => assignmentValues(),
    ])))->toThrow(HttpException::class);
    expect(DB::connection('sqlsrv')->table('laptop_assignment_temp')->where('model', 'ThinkPad')->count())->toBe(2);
});

it('soft deletes one assignment and hides it from the list', function (): void {
    DB::connection('sqlsrv')->table('laptop_assignment_temp')->insert([
        assignmentValues(),
        assignmentValues(['ctrl_no' => 'C-43', 'sn' => 'SN-43']),
    ]);
    $controller = new LaptopAssignmentController;
    $response = $controller->destroy(assignmentRequest('DELETE', ['original' => assignmentValues()]));
    $deleted = DB::connection('sqlsrv')->table('laptop_assignment_temp')->where('ctrl_no', 'C-42')->first();
    $rows = $controller->index()->getData(true)['data'];

    expect($response->getStatusCode())->toBe(200)
        ->and((bool) $deleted->is_deleted)->toBeTrue()
        ->and($deleted->deleted_by)->toBe('20001')
        ->and($deleted->deleted_at)->not->toBeNull()
        ->and($rows)->toHaveCount(1)
        ->and($rows[0]['ctrl_no'])->toBe('C-43');

    expect(fn () => $controller->destroy(assignmentRequest('DELETE', ['original' => assignmentValues()])))
        ->toThrow(HttpException::class);
});

it('does not delete multiple identical active assignments', function (): void {
    DB::connection('sqlsrv')->table('laptop_assignment_temp')->insert([assignmentValues(), assignmentValues()]);

    expect(fn () => (new LaptopAssignmentController)->destroy(assignmentRequest('DELETE', ['original' => assignmentValues()])))
        ->toThrow(HttpException::class);
    expect(DB::connection('sqlsrv')->table('laptop_assignment_temp')->where('is_deleted', false)->count())->toBe(2);
});
