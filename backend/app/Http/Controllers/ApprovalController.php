<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\ApprovalList;
use App\Models\User;
use App\Services\ApprovalWorkflowService;
use DateTimeImmutable;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

class ApprovalController extends Controller
{
    public function index(Request $request, ApprovalWorkflowService $workflow): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'search' => ['sometimes', 'nullable', 'string', 'max:200'],
            'date_from' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'date_to' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'status' => ['sometimes', 'string', Rule::in(['all', '0', '1', '2', 'cancelled'])],
        ]);

        if (($validated['date_from'] ?? null) !== null
            && ($validated['date_to'] ?? null) !== null
            && $validated['date_to'] < $validated['date_from']) {
            throw ValidationException::withMessages([
                'date_to' => 'The end date must be on or after the start date.',
            ]);
        }

        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $employeeNo = trim((string) $user->employee_no);
        $assignedNumbers = $workflow->assignedRequesterNumbers($employeeNo);
        $query = ApprovalList::query()
            ->selectRaw('transaction_id, MAX(transaction_date) AS latest_transaction_date')
            ->groupBy('transaction_id');
        if ($assignedNumbers === []) {
            $query->whereRaw('1 = 0');
        } elseif (count($assignedNumbers) < 2000) {
            $query->whereIn('empnum', $assignedNumbers);
        } else {
            $query->whereRaw('empnum IN (SELECT [value] FROM OPENJSON(?))', [json_encode($assignedNumbers, JSON_THROW_ON_ERROR)]);
        }

        $search = trim((string) ($validated['search'] ?? ''));
        if ($search !== '') {
            $query->where(function (Builder $matches) use ($search): void {
                foreach (['transaction_id', 'empnum', 'name', 'purpose'] as $column) {
                    $matches->orWhere($column, 'like', '%'.$search.'%');
                }
            });
        }

        if (! empty($validated['date_from']) || ! empty($validated['date_to'])) {
            $matchingDates = ApprovalList::query()->select('transaction_id')->groupBy('transaction_id');
            if (! empty($validated['date_from'])) {
                $matchingDates->where('request_date', '>=', $validated['date_from']);
            }
            if (! empty($validated['date_to'])) {
                $endExclusive = (new DateTimeImmutable($validated['date_to']))->modify('+1 day')->format('Y-m-d');
                $matchingDates->where('request_date', '<', $endExclusive);
            }
            $query->whereIn('transaction_id', $matchingDates);
        }

        $status = $validated['status'] ?? 'all';
        if ($status === 'cancelled') {
            $query->where(static function (Builder $cancelled): void {
                $cancelled->whereNull('status')->orWhere('isCancelled', true);
            });
        } elseif ($status !== 'all') {
            $query->where('status', (int) $status)
                ->where(static function (Builder $active): void {
                    $active->whereNull('isCancelled')->orWhere('isCancelled', false);
                });
        }

        $paginator = $query->orderByDesc('latest_transaction_date')
            ->orderBy('transaction_id')
            ->paginate((int) ($validated['per_page'] ?? 20));
        $transactionIds = $paginator->getCollection()->pluck('transaction_id')->all();
        $rowsByTransaction = $transactionIds === [] ? collect() : ApprovalList::query()
            ->whereIn('transaction_id', $transactionIds)
            ->get()
            ->groupBy('transaction_id');
        $requesterNumbers = $rowsByTransaction->flatten(1)->pluck('empnum')
            ->map(static fn ($number): string => trim((string) $number))->filter()->unique()->all();
        $assignments = $workflow->assignmentsFor($requesterNumbers);
        $items = [];
        foreach ($transactionIds as $transactionId) {
            $rows = $rowsByTransaction->get($transactionId);
            if ($rows === null || $rows->isEmpty()) {
                continue;
            }
            $first = $rows->first();
            $requesterNo = trim((string) $first->empnum);
            $assignment = $assignments[$requesterNo] ?? [];
            $statuses = $rows->pluck('status')->unique();
            $createdAtValues = $rows->map(static fn (ApprovalList $row): string => $row->transaction_date instanceof DateTimeInterface
                ? $row->transaction_date->format('Y-m-d H:i:s.u') : (string) $row->transaction_date)->unique();
            $consistent = $statuses->count() === 1
                && $rows->pluck('empnum')->unique()->count() === 1
                && $createdAtValues->count() === 1;
            if (! $consistent || ! in_array($employeeNo, [
                $assignment['approver_id_1'] ?? '',
                $assignment['approver_id_2'] ?? '',
            ], true)) {
                continue;
            }
            $status = $consistent ? $statuses->first() : null;
            $cancelled = $rows->contains(static fn (ApprovalList $row): bool => (bool) $row->isCancelled || $row->status === null);
            $dates = $rows->map(static fn (ApprovalList $row): string => $row->request_date instanceof DateTimeInterface
                ? $row->request_date->format('Y-m-d') : substr((string) $row->request_date, 0, 10))->filter()->sort()->unique()->values();
            $items[] = array_merge([
                'transaction_id' => $transactionId,
                'empnum' => $requesterNo,
                'name' => $first->name,
                'dates' => $dates->all(),
                'from' => $dates->first(),
                'to' => $dates->last(),
                'purpose' => $first->purpose,
                'status' => $status,
                'isCancelled' => $cancelled,
            ], $assignment, [
                'can_approve' => $consistent && $workflow->canApprove($assignment, $status, $cancelled, $employeeNo),
                'next_level' => $status === null ? null : $status + 1,
            ]);
        }

        return response()->json(['data' => [
            'items' => $items,
            'pagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]]);
    }

    public function approve(Request $request, string $transactionId, ApprovalWorkflowService $workflow): JsonResponse
    {
        $validated = $request->validate(['level' => ['required', 'integer', Rule::in([1, 2])]]);

        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return response()->json(['data' => $workflow->approve($transactionId, (int) $validated['level'], $user)]);
    }

    public function approveBulk(Request $request, ApprovalWorkflowService $workflow): JsonResponse
    {
        $validated = $request->validate([
            'approvals' => ['required', 'array', 'min:1', 'max:50'],
            'approvals.*' => ['required', 'array:transaction_id,level'],
            'approvals.*.transaction_id' => ['required', 'string', 'max:8', 'distinct'],
            'approvals.*.level' => ['required', 'integer', Rule::in([1, 2])],
        ]);

        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        abort_if(trim((string) $user->employee_no) === '', 403, 'Your account has no employee number.');

        $approved = [];
        $failed = [];
        foreach ($validated['approvals'] as $approval) {
            $transactionId = $approval['transaction_id'];
            $level = (int) $approval['level'];
            try {
                $approved[] = $workflow->approve($transactionId, $level, $user);
            } catch (HttpExceptionInterface $exception) {
                $failed[] = [
                    'transaction_id' => $transactionId,
                    'status' => $exception->getStatusCode(),
                    'message' => $exception->getMessage(),
                ];
            } catch (Throwable $exception) {
                Log::error('Bulk approval failed.', [
                    'transaction_id' => $transactionId,
                    'error' => $exception->getMessage(),
                ]);
                $failed[] = [
                    'transaction_id' => $transactionId,
                    'status' => 500,
                    'message' => 'Unable to approve this request. Please try again.',
                ];
            }
        }

        return response()->json(['data' => ['approved' => $approved, 'failed' => $failed]]);
    }
}
