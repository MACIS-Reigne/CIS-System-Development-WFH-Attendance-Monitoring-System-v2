<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\ApprovalEmployee;
use App\Models\Request as WfhRequest;
use App\Models\User;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;

class ApprovalWorkflowService
{
    // Add a level here when the request table gains its approval stamp fields.
    private const LEVELS = [
        1 => ['approver_id_1', 'approver_name_1', 'first_approver', 'first_approve_date'],
        2 => ['approver_id_2', 'approver_name_2', 'final_approver', 'final_approver_date'],
    ];

    public function canApprove(array $assignment, ?int $status, bool $cancelled, string $employeeNo): bool
    {
        $level = $status === null ? 0 : $status + 1;

        return isset(self::LEVELS[$level])
            && $this->approvalProblem(
                $status,
                $cancelled,
                trim((string) ($assignment[self::LEVELS[$level][0]] ?? '')),
                $employeeNo,
                $level,
            ) === null;
    }

    public function approvalProblem(?int $status, bool $cancelled, string $assignedEmployeeNo, string $employeeNo, int $level): ?string
    {
        if ($employeeNo === '' || $assignedEmployeeNo !== $employeeNo) {
            return 'unassigned';
        }
        if ($cancelled || $status === null) {
            return 'cancelled';
        }
        if ($status >= $level) {
            return 'duplicate';
        }
        if ($status !== $level - 1) {
            return 'pending';
        }

        return null;
    }

    /** @return array<int, string> */
    public function assignedRequesterNumbers(string $employeeNo): array
    {
        if ($employeeNo === '') {
            return [];
        }

        $actorIds = ApprovalEmployee::query()->where('employee_no', $employeeNo)->pluck('id');
        if ($actorIds->isEmpty()) {
            return [];
        }

        $directReports = ApprovalEmployee::query()
            ->whereIn('superior_employee_id', $actorIds)
            ->get(['id', 'employee_no']);
        $secondLevelReports = $directReports->isEmpty()
            ? collect()
            : ApprovalEmployee::query()
                ->whereIn('superior_employee_id', $directReports->pluck('id'))
                ->get(['employee_no']);

        return $directReports->concat($secondLevelReports)
            ->pluck('employee_no')
            ->map(static fn ($number): string => trim((string) $number))
            ->filter()
            ->unique()
            ->values()
            ->all();
    }

    /**
     * Resolve the current supervisors using the employee reader. The WFH
     * database's approval view cannot cross to that reader's SQL Server.
     *
     * @param  array<int, string>  $requesterNumbers
     * @return array<string, array<string, string>>
     */
    public function assignmentsFor(array $requesterNumbers): array
    {
        if ($requesterNumbers === []) {
            return [];
        }

        $requesters = ApprovalEmployee::query()->whereIn('employee_no', $requesterNumbers)
            ->get(['id', 'employee_no', 'superior_employee_id']);
        $firstApprovers = ApprovalEmployee::query()
            ->whereIn('id', $requesters->pluck('superior_employee_id')->filter()->unique())
            ->get(['id', 'employee_no', 'first_name', 'last_name', 'superior_employee_id'])
            ->keyBy('id');
        $secondApprovers = ApprovalEmployee::query()
            ->whereIn('id', $firstApprovers->pluck('superior_employee_id')->filter()->unique())
            ->get(['id', 'employee_no', 'first_name', 'last_name'])
            ->keyBy('id');

        $assignments = [];
        foreach ($requesters->groupBy('employee_no') as $number => $matchingRequesters) {
            // An employee number must identify exactly one hierarchy record.
            if ($matchingRequesters->count() !== 1) {
                continue;
            }
            $requester = $matchingRequesters->first();
            $number = trim((string) $number);
            $first = $firstApprovers->get($requester->superior_employee_id);
            $second = $first === null ? null : $secondApprovers->get($first->superior_employee_id);
            $assignments[$number] = [
                'approver_id_1' => trim((string) $first?->employee_no),
                'approver_name_1' => $this->employeeName($first),
                'approver_id_2' => trim((string) $second?->employee_no),
                'approver_name_2' => $this->employeeName($second),
            ];
        }

        return $assignments;
    }

    private function employeeName(?ApprovalEmployee $employee): string
    {
        if ($employee === null) {
            return '';
        }

        $lastName = trim((string) $employee->last_name);
        $firstName = trim((string) $employee->first_name);

        return $lastName === '' ? $firstName : $lastName.($firstName === '' ? '' : ', '.$firstName);
    }

    public function approve(string $transactionId, int $level, User $actor): array
    {
        $employeeNo = trim((string) $actor->employee_no);
        abort_if($employeeNo === '', 403, 'Your account has no employee number.');
        abort_unless(isset(self::LEVELS[$level]), 422, 'Invalid approval level.');

        return DB::connection('sqlsrv')->transaction(function () use ($transactionId, $level, $employeeNo): array {
            // A transaction can contain several request dates. Lock and update all
            // of its rows together so concurrent approvals cannot skip a level.
            $rows = WfhRequest::query()
                ->where('transaction_id', $transactionId)
                ->lockForUpdate()
                ->get(['empnum', 'name', 'transaction_date', 'status', 'isCancelled']);
            abort_if($rows->isEmpty(), 404, 'Request not found.');

            $identities = $rows->map(static function (WfhRequest $row): string {
                $createdAt = $row->transaction_date instanceof DateTimeInterface
                    ? $row->transaction_date->format('Y-m-d H:i:s.u')
                    : (string) $row->transaction_date;

                return trim((string) $row->empnum).'|'.$createdAt;
            })->unique();
            abort_if($identities->count() !== 1, 409, 'Transaction ID identifies more than one request.');

            $requesterNo = trim((string) $rows->first()->empnum);
            $requesterName = trim((string) $rows->first()->name);
            if ($requesterName === '') {
                $requesterName = $requesterNo;
            }
            $assignment = $this->assignmentsFor([$requesterNo])[$requesterNo] ?? null;
            abort_if($assignment === null, 403, 'No approver is assigned to this request.');

            [$idColumn, $nameColumn, $stampColumn, $dateColumn] = self::LEVELS[$level];
            $statuses = $rows->pluck('status')->unique();
            abort_if($statuses->count() !== 1, 409, 'Request has inconsistent approval statuses.');
            $cancelled = $rows->contains(static fn (WfhRequest $row): bool => (bool) $row->isCancelled || $row->status === null);
            $problem = $this->approvalProblem($statuses->first(), $cancelled, $assignment[$idColumn], $employeeNo, $level);
            if ($problem !== null) {
                $messages = [
                    'unassigned' => 'You are not assigned to this approval level.',
                    'cancelled' => 'Cancelled requests cannot be approved.',
                    'duplicate' => 'This approval level has already been completed.',
                    'pending' => 'The previous approval level is still pending.',
                ];
                abort($problem === 'unassigned' ? 403 : 409, $messages[$problem]);
            }

            $approvedAt = now();
            $approverName = $assignment[$nameColumn] !== '' ? $assignment[$nameColumn] : $employeeNo;
            $updated = WfhRequest::query()
                ->where('transaction_id', $transactionId)
                ->where('empnum', $requesterNo)
                ->where('status', $level - 1)
                ->where(static fn ($query) => $query->whereNull('isCancelled')->orWhere('isCancelled', false))
                ->update([
                    'status' => $level,
                    $stampColumn => $approverName,
                    $dateColumn => $approvedAt,
                ]);
            abort_if($updated !== $rows->count(), 409, 'Request changed during approval.');

            // A transaction may contain many dates, but each completed level
            // produces one durable notification for its requestor.
            $notifications = [[
                'employee_no' => $requesterNo,
                'notification_id' => DB::connection('sqlsrv')->table('wfh_approval_notifications')->insertGetId([
                    'employee_no' => $requesterNo,
                    'transaction_id' => $transactionId,
                    'approval_level' => $level,
                    'approved_by' => $approverName,
                    'created_at' => $approvedAt,
                ]),
            ]];

            // First approval advances the request to the assigned final approver.
            // Level 3 is a notification kind, not a request status.
            $finalApproverNo = trim((string) $assignment['approver_id_2']);
            if ($level === 1 && $finalApproverNo !== '') {
                $notifications[] = [
                    'employee_no' => $finalApproverNo,
                    'notification_id' => DB::connection('sqlsrv')->table('wfh_approval_notifications')->insertGetId([
                        'employee_no' => $finalApproverNo,
                        'transaction_id' => $transactionId,
                        'approval_level' => 3,
                        'approved_by' => $approverName,
                        'requester_name' => $requesterName,
                        'created_at' => $approvedAt,
                    ]),
                ];
            }

            DB::connection('sqlsrv')->afterCommit(function () use ($notifications): void {
                foreach ($notifications as $notification) {
                    app(ApprovalNotificationPublisher::class)->publish(
                        $notification['employee_no'],
                        (int) $notification['notification_id'],
                    );
                }
            });

            return ['transaction_id' => $transactionId, 'status' => $level, 'approved_level' => $level];
        });
    }
}
