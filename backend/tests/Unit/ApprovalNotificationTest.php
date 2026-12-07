<?php

use App\Models\ApprovalNotification;

it('describes first and final approvals distinctly to the requestor', function (): void {
    $notification = new ApprovalNotification;
    $notification->setRawAttributes([
        'transaction_id' => 'REQ12345',
        'approval_level' => 1,
        'approved_by' => 'First Approver',
    ]);

    expect($notification->title)->toBe('First approval completed')
        ->and($notification->message)->toBe('Your WFH request REQ12345 received first approval from First Approver.');

    $notification->setRawAttributes([
        'transaction_id' => 'REQ12345',
        'approval_level' => 2,
        'approved_by' => 'Final Approver',
    ]);

    expect($notification->title)->toBe('Final approval completed')
        ->and($notification->message)->toBe('Your WFH request REQ12345 received final approval from Final Approver.');
});

it('describes a newly submitted request to its first approver', function (): void {
    $notification = new ApprovalNotification;
    $notification->setRawAttributes([
        'transaction_id' => 'REQ12345',
        'approval_level' => 0,
        'approved_by' => 'Aisha Asplico',
    ]);

    expect($notification->title)->toBe('WFH request awaiting approval')
        ->and($notification->message)->toBe('Aisha Asplico submitted WFH request REQ12345 for your approval.');
});
