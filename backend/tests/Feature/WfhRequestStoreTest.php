<?php

declare(strict_types=1);

use App\Http\Controllers\WfhRequestController;
use App\Models\User;
use App\Services\ApprovalWorkflowService;
use App\Services\WfhTransactionIdGenerator;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

function storeRequest(array $schedules): Request
{
    $request = Request::create('/api/requests', 'POST', [
        'purpose' => 'Remote work',
        'schedules' => $schedules,
    ]);
    $user = new User;
    $user->setRawAttributes([
        'employee_no' => '10082',
        'first_name' => 'Aisha',
        'last_name' => 'Asplico',
    ]);
    $request->setUserResolver(static fn (): User => $user);

    return $request;
}

it('rejects a daily schedule whose end time is not later than its start time', function (): void {
    $request = storeRequest([
        ['date' => '2026-12-03', 'start_time' => '17:00', 'end_time' => '08:00'],
    ]);

    expect(fn () => (new WfhRequestController)->store($request, new ApprovalWorkflowService, new WfhTransactionIdGenerator))
        ->toThrow(ValidationException::class);
});

it('rejects duplicate dates in one request', function (): void {
    $schedule = ['date' => '2026-12-03', 'start_time' => '08:00', 'end_time' => '17:00'];
    $request = storeRequest([$schedule, $schedule]);

    expect(fn () => (new WfhRequestController)->store($request, new ApprovalWorkflowService, new WfhTransactionIdGenerator))
        ->toThrow(ValidationException::class);
});

it('requires an assigned first approver before creating a request', function (): void {
    $request = storeRequest([
        ['date' => '2026-12-03', 'start_time' => '08:00', 'end_time' => '17:00'],
    ]);
    $workflow = Mockery::mock(ApprovalWorkflowService::class);
    $workflow->shouldReceive('assignmentsFor')->once()->with(['10082'])->andReturn([]);

    expect(fn () => (new WfhRequestController)->store($request, $workflow, new WfhTransactionIdGenerator))
        ->toThrow(ValidationException::class);
});
