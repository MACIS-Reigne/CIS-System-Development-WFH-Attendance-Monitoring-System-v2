<?php

use App\Services\ApprovalWorkflowService;

it('allows only the assigned approver at the next level', function (): void {
    $workflow = new ApprovalWorkflowService;

    expect($workflow->approvalProblem(0, false, '100', '100', 1))->toBeNull()
        ->and($workflow->approvalProblem(1, false, '200', '200', 2))->toBeNull()
        ->and($workflow->approvalProblem(0, false, '200', '200', 2))->toBe('pending')
        ->and($workflow->approvalProblem(1, false, '100', '100', 1))->toBe('duplicate')
        ->and($workflow->approvalProblem(2, false, '200', '200', 2))->toBe('duplicate')
        ->and($workflow->approvalProblem(0, false, '100', '999', 1))->toBe('unassigned')
        ->and($workflow->approvalProblem(1, false, '200', '999', 2))->toBe('unassigned')
        ->and($workflow->approvalProblem(0, true, '100', '100', 1))->toBe('cancelled');
});

it('uses the current status to expose only the available action', function (): void {
    $workflow = new ApprovalWorkflowService;
    $assignment = ['approver_id_1' => '100', 'approver_id_2' => '200'];

    expect($workflow->canApprove($assignment, 0, false, '100'))->toBeTrue()
        ->and($workflow->canApprove($assignment, 0, false, '200'))->toBeFalse();

    expect($workflow->canApprove($assignment, 1, false, '100'))->toBeFalse()
        ->and($workflow->canApprove($assignment, 1, false, '200'))->toBeTrue();
});
