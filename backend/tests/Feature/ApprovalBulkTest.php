<?php

declare(strict_types=1);

use App\Http\Controllers\ApprovalController;
use App\Models\User;
use App\Services\ApprovalWorkflowService;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

function bulkApprovalRequest(array $approvals): Request
{
    $request = Request::create('/api/requests/approvals/bulk', 'POST', ['approvals' => $approvals]);
    $user = new User;
    $user->setRawAttributes(['employee_no' => '100']);
    $request->setUserResolver(static fn (): User => $user);

    return $request;
}

it('validates every bulk approval through the existing workflow and reports partial results', function (): void {
    $request = bulkApprovalRequest([
        ['transaction_id' => 'TX000001', 'level' => 1],
        ['transaction_id' => 'TX000002', 'level' => 2],
    ]);
    $workflow = Mockery::mock(ApprovalWorkflowService::class);
    $workflow->shouldReceive('approve')->once()->with('TX000001', 1, $request->user())
        ->andReturn(['transaction_id' => 'TX000001', 'status' => 1, 'approved_level' => 1]);
    $workflow->shouldReceive('approve')->once()->with('TX000002', 2, $request->user())
        ->andThrow(new HttpException(409, 'The previous approval level is still pending.'));

    $data = (new ApprovalController)->approveBulk($request, $workflow)->getData(true)['data'];

    expect($data['approved'])->toHaveCount(1)
        ->and($data['approved'][0]['transaction_id'])->toBe('TX000001')
        ->and($data['failed'])->toHaveCount(1)
        ->and($data['failed'][0]['transaction_id'])->toBe('TX000002')
        ->and($data['failed'][0]['status'])->toBe(409);
});

it('rejects duplicate transaction IDs in a bulk approval', function (): void {
    $request = bulkApprovalRequest([
        ['transaction_id' => 'TX000001', 'level' => 1],
        ['transaction_id' => 'TX000001', 'level' => 1],
    ]);
    $workflow = Mockery::mock(ApprovalWorkflowService::class);
    $workflow->shouldNotReceive('approve');

    expect(fn () => (new ApprovalController)->approveBulk($request, $workflow))
        ->toThrow(ValidationException::class);
});
