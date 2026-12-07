<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\Request as WfhRequest;
use App\Models\User;
use App\Services\AccessControl\UserAccessService;
use App\Services\ApprovalNotificationPublisher;
use App\Services\ApprovalWorkflowService;
use App\Services\WfhTransactionIdGenerator;
use DateTimeImmutable;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class WfhRequestController extends Controller
{
    public function store(
        Request $request,
        ApprovalWorkflowService $workflow,
        WfhTransactionIdGenerator $idGenerator,
    ): JsonResponse
    {
        $validated = $request->validate([
            'purpose' => ['required', 'string', 'max:2000'],
            'schedules' => ['required', 'array', 'min:1', 'max:366'],
            'schedules.*' => ['required', 'array:date,start_time,end_time'],
            'schedules.*.date' => ['required', 'date_format:Y-m-d', 'distinct'],
            'schedules.*.start_time' => ['required', 'date_format:H:i'],
            'schedules.*.end_time' => ['required', 'date_format:H:i'],
        ]);

        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $employeeNo = trim((string) $user->employee_no);
        abort_if($employeeNo === '', 403, 'Your account has no employee number.');

        foreach ($validated['schedules'] as $index => $schedule) {
            if ($schedule['end_time'] <= $schedule['start_time']) {
                throw ValidationException::withMessages([
                    "schedules.{$index}.end_time" => 'End time must be later than start time.',
                ]);
            }
        }

        $lastName = trim((string) $user->last_name);
        $firstName = trim((string) $user->first_name);
        $name = $lastName === '' ? $firstName : $lastName.($firstName === '' ? '' : ', '.$firstName);
        $purpose = trim($validated['purpose']);
        if ($purpose === '') {
            throw ValidationException::withMessages(['purpose' => 'A reason is required.']);
        }

        $assignment = $workflow->assignmentsFor([$employeeNo])[$employeeNo] ?? null;
        $firstApproverNo = trim((string) ($assignment['approver_id_1'] ?? ''));
        if ($firstApproverNo === '') {
            throw ValidationException::withMessages([
                'approver' => 'No first approver is assigned to your account. Contact an administrator before submitting.',
            ]);
        }

        $transactionId = DB::connection('sqlsrv')->transaction(function () use (
            $employeeNo,
            $name,
            $purpose,
            $validated,
            $firstApproverNo,
            $idGenerator,
        ): string {
            $transactionId = $idGenerator->next(DB::connection('sqlsrv'));

            $submittedAt = now()->format('Y-m-d H:i:s');
            $rows = array_map(static fn (array $schedule): array => [
                'transaction_id' => $transactionId,
                'empnum' => $employeeNo,
                'name' => $name,
                'request_date' => $schedule['date'],
                'request_time_in' => $schedule['start_time'].':00',
                'request_time_out' => $schedule['end_time'].':00',
                'purpose' => $purpose,
                'status' => 0,
                'transaction_date' => $submittedAt,
                'isCancelled' => false,
            ], $validated['schedules']);

            // Keep each SQL Server INSERT below its 2,100 parameter limit.
            foreach (array_chunk($rows, 100) as $chunk) {
                WfhRequest::query()->insert($chunk);
            }

            // One notification covers the whole request, even when it spans dates.
            $notificationId = DB::connection('sqlsrv')->table('wfh_approval_notifications')->insertGetId([
                'employee_no' => $firstApproverNo,
                'transaction_id' => $transactionId,
                'approval_level' => 0,
                'approved_by' => $name !== '' ? $name : $employeeNo,
                'created_at' => $submittedAt,
            ]);
            DB::connection('sqlsrv')->afterCommit(function () use ($firstApproverNo, $notificationId): void {
                app(ApprovalNotificationPublisher::class)->publish($firstApproverNo, (int) $notificationId);
            });

            return $transactionId;
        });

        return response()->json(['data' => [
            'transaction_id' => $transactionId,
            'dates_saved' => count($validated['schedules']),
        ]], 201);
    }

    public function calendar(
        Request $request,
        UserAccessService $accessService,
    ): JsonResponse
    {
        $validated = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'department' => ['sometimes', 'string', 'max:200'],
            'mine' => ['sometimes', 'boolean'],
        ]);

        $from = new DateTimeImmutable($validated['from']);
        $to = new DateTimeImmutable($validated['to']);
        if ($from->diff($to)->days > 370) {
            throw ValidationException::withMessages(['to' => 'Calendar range cannot exceed 371 days.']);
        }

        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $roles = $accessService->resolveRolesForUser($user);
        $isBasicUser = $roles->contains(static fn ($role): bool => $role->key === 'basic_user');
        $canViewAllDepartments = ! $isBasicUser && $roles->contains(
            static fn ($role): bool => in_array($role->key, ['admin', 'super_admin'], true),
        );
        $department = $canViewAllDepartments
            ? trim($validated['department'] ?? '')
            : trim((string) $user->department);
        $mine = $isBasicUser;
        $employeeNo = trim((string) $user->employee_no);

        $departments = $canViewAllDepartments
            ? User::query()->whereNotNull('department')->where('department', '<>', '')
                ->distinct()->orderBy('department')->pluck('department')
                ->map(static fn ($value): string => trim((string) $value))
                ->filter()
                ->unique(static fn (string $value): string => mb_strtolower($value))
                ->sortBy(static fn (string $value): string => $value, SORT_NATURAL | SORT_FLAG_CASE)
                ->values()->all()
            : [];

        if ((! $canViewAllDepartments && ! $mine && $department === '') || ($mine && $employeeNo === '')) {
            return response()->json(['data' => [
                'items' => [],
                'departments' => $departments,
                'summary' => $this->calendarSummary([], $from, $to, 0, []),
            ]]);
        }

        $rosterQuery = User::query()
            ->where('is_active', true)
            ->whereNotNull('employee_no')
            ->where('employee_no', '<>', '');
        if ($mine) {
            $rosterQuery->where('employee_no', $employeeNo);
        } elseif ($department !== '') {
            $rosterQuery->where('department', $department);
        }

        $activeEmployeeNumbers = [];
        $roster = $rosterQuery->get(['employee_no', 'department']);
        foreach ($roster as $employee) {
            $key = mb_strtolower(trim((string) $employee->employee_no));
            if ($key === '') {
                continue;
            }

            if (! $mine && $department !== '' &&
                mb_strtolower(trim((string) $employee->department)) !== mb_strtolower($department)) {
                continue;
            }

            $activeEmployeeNumbers[$key] = true;
        }
        $totalEmployees = count($activeEmployeeNumbers);

        $query = WfhRequest::query()
            ->where('request_date', '>=', $validated['from'])
            ->where('request_date', '<', $to->modify('+1 day')->format('Y-m-d'))
            ->orderBy('request_date')
            ->orderBy('request_time_in')
            ->orderBy('transaction_id');

        if ($mine) {
            $query->where('empnum', $employeeNo);
        }

        $rows = $query->get([
            'transaction_id', 'empnum', 'name', 'request_date', 'request_time_in',
            'request_time_out', 'purpose', 'status', 'isCancelled',
        ]);

        // Requests and the employee directory use separate SQL Server connections.
        // Match employees in bounded batches so the calendar can show department and section.
        $employees = [];
        $numbers = $rows->pluck('empnum')->filter()->unique()->values();
        foreach ($numbers->chunk(500) as $chunk) {
            User::query()->whereIn('employee_no', $chunk->all())
                ->get(['employee_no', 'department', 'section'])
                ->each(function (User $employee) use (&$employees): void {
                    $key = mb_strtolower(trim((string) $employee->employee_no));
                    $employees[$key] = [
                        'department' => trim((string) $employee->department),
                        'section' => trim((string) $employee->section),
                    ];
                });
        }

        $items = $rows
            ->filter(function (WfhRequest $row) use ($department, $employees, $mine, $canViewAllDepartments): bool {
                if ($mine || ($canViewAllDepartments && $department === '')) {
                    return true;
                }

                $employee = $employees[mb_strtolower(trim((string) $row->empnum))] ?? null;
                $rowDepartment = mb_strtolower(trim((string) ($employee['department'] ?? '')));

                return $rowDepartment !== '' && $rowDepartment === mb_strtolower($department);
            })
            ->values()
            ->map(function (WfhRequest $row, int $index) use ($employees, $user, $mine): array {
                $date = $row->request_date instanceof DateTimeInterface
                    ? $row->request_date->format('Y-m-d') : substr((string) $row->request_date, 0, 10);
                $timeIn = $row->request_time_in instanceof DateTimeInterface
                    ? $row->request_time_in->format('H:i:s') : (string) $row->request_time_in;
                $timeOut = $row->request_time_out instanceof DateTimeInterface
                    ? $row->request_time_out->format('H:i:s') : (string) $row->request_time_out;
                $employee = $employees[mb_strtolower(trim((string) $row->empnum))] ?? [];
                if ($mine && $employee === []) {
                    $employee = [
                        'department' => trim((string) $user->department),
                        'section' => trim((string) $user->section),
                    ];
                }

                return [
                    'id' => (string) $index,
                    'transaction_id' => $row->transaction_id,
                    'empnum' => $row->empnum,
                    'name' => str_replace(['Ã±', 'Ã‘'], ['ñ', 'Ñ'], (string) $row->name),
                    'department' => trim((string) ($employee['department'] ?? '')) ?: 'Unassigned',
                    'section' => trim((string) ($employee['section'] ?? '')) ?: null,
                    'request_date' => $date,
                    'request_time_in' => $timeIn,
                    'request_time_out' => $timeOut,
                    'purpose' => (string) $row->purpose,
                    'status' => $row->status === null ? null : (int) $row->status,
                    'isCancelled' => (bool) $row->isCancelled || $row->status === null,
                ];
            })
            ->all();

        return response()->json(['data' => [
            'items' => $items,
            'departments' => $departments,
            'summary' => $this->calendarSummary($items, $from, $to, $totalEmployees, $activeEmployeeNumbers),
        ]]);
    }

    /**
     * Build distinct-person daily counts from the same role-scoped rows that
     * are returned to the calendar.
     *
     * @param  array<int, array<string, mixed>>  $items
     * @return array<int, array<string, mixed>>
     */
    private function calendarSummary(
        array $items,
        DateTimeImmutable $from,
        DateTimeImmutable $to,
        int $totalEmployees,
        array $activeEmployeeNumbers,
    ): array {
        $peopleByDay = [];
        foreach ($items as $item) {
            if (($item['isCancelled'] ?? false) || trim((string) ($item['empnum'] ?? '')) === '') {
                continue;
            }

            $status = $item['status'] ?? null;
            if ($status !== 2) {
                continue;
            }

            $date = (string) $item['request_date'];
            $employeeNo = mb_strtolower(trim((string) $item['empnum']));
            if (! isset($activeEmployeeNumbers[$employeeNo])) {
                continue;
            }

            $peopleByDay[$date][$employeeNo] = true;
        }

        $summary = [];
        for ($date = $from; $date <= $to; $date = $date->modify('+1 day')) {
            $dateKey = $date->format('Y-m-d');
            $wfhCount = count($peopleByDay[$dateKey] ?? []);

            $summary[] = [
                'date' => $dateKey,
                'wfh_count' => $wfhCount,
                'onsite_count' => max(0, $totalEmployees - $wfhCount),
                'total_count' => $totalEmployees,
            ];
        }

        return $summary;
    }

    private const COLUMNS = [
        'transaction_id', 'empnum', 'name', 'request_date', 'request_time_in',
        'request_time_out', 'purpose', 'status', 'first_approver',
        'first_approve_date', 'final_approver', 'final_approver_date',
        'transaction_date', 'isCancelled', 'cancelled_by', 'cancelled_date',
        'cancelled_reason',
    ];

    private const TEXT_COLUMNS = [
        'transaction_id', 'empnum', 'name', 'purpose', 'first_approver',
        'final_approver', 'cancelled_by', 'cancelled_reason',
    ];

    private const SEARCH_COLUMNS = [
        'transaction_id', 'name', 'purpose', 'first_approver', 'final_approver',
    ];

    private const DATE_COLUMNS = [
        'request_date', 'first_approve_date', 'final_approver_date',
        'transaction_date', 'cancelled_date',
    ];

    private const TIME_COLUMNS = ['request_time_in', 'request_time_out'];

    public function index(Request $request, UserAccessService $accessService): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:5', 'max:50'],
            'search' => ['sometimes', 'nullable', 'string', 'max:200'],
            'department' => ['sometimes', 'nullable', 'string', 'max:200'],
            'scope' => ['sometimes', 'string', Rule::in(['all', 'mine'])],
            'sort_by' => ['sometimes', Rule::in([...self::COLUMNS, 'signatories', 'request_time'])],
            'sort_dir' => ['sometimes', Rule::in(['asc', 'desc'])],
            'filters' => ['sometimes', 'string', 'max:8000'],
        ]);

        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $roles = $accessService->resolveRolesForUser($user);
        $isBasicUser = $roles->contains(static fn ($role): bool => $role->key === 'basic_user');
        $canViewAllDepartments = ! $isBasicUser && $roles->contains(
            static fn ($role): bool => in_array($role->key, ['admin', 'super_admin'], true),
        );
        $isSuperAdmin = ! $isBasicUser && $roles->contains(static fn ($role): bool => $role->key === 'super_admin');
        $scope = $validated['scope'] ?? ($isSuperAdmin ? 'mine' : 'all');
        $departments = $canViewAllDepartments
            ? User::query()->whereNotNull('department')->where('department', '<>', '')
                ->distinct()->orderBy('department')->pluck('department')
                ->map(static fn ($value): string => trim((string) $value))
                ->filter()
                ->unique(static fn (string $value): string => mb_strtolower($value))
                ->sortBy(static fn (string $value): string => $value, SORT_NATURAL | SORT_FLAG_CASE)
                ->values()->all()
            : [];

        $filters = $this->parseFilters($validated['filters'] ?? '{}');
        $query = WfhRequest::query();

        if (! $canViewAllDepartments || $scope === 'mine') {
            $employeeNo = trim((string) $user->employee_no);
            if ($employeeNo === '') {
                $query->whereRaw('1 = 0');
            } else {
                $query->where('empnum', $employeeNo);
            }
        } else {
            $department = trim($validated['department'] ?? '');
            if ($department !== '') {
                $query->where(function (Builder $departmentRequests) use ($department): void {
                    $hasEmployees = false;
                    $usesSqlServer = $departmentRequests->getConnection()->getDriverName() === 'sqlsrv';

                    User::query()->where('department', $department)
                        ->whereNotNull('employee_no')->where('employee_no', '<>', '')
                        ->select('employee_no')->distinct()->orderBy('employee_no')
                        ->chunk(500, function ($employees) use ($departmentRequests, $usesSqlServer, &$hasEmployees): void {
                            $employeeNumbers = $employees->pluck('employee_no')
                                ->map(static fn ($value): string => trim((string) $value))
                                ->filter()->unique()->values()->all();

                            if ($employeeNumbers === []) {
                                return;
                            }

                            $hasEmployees = true;
                            if ($usesSqlServer) {
                                $departmentRequests->orWhereRaw(
                                    'empnum IN (SELECT [value] FROM OPENJSON(?))',
                                    [json_encode($employeeNumbers, JSON_THROW_ON_ERROR)],
                                );
                            } else {
                                $departmentRequests->orWhereIn('empnum', $employeeNumbers);
                            }
                        });

                    if (! $hasEmployees) {
                        $departmentRequests->whereRaw('1 = 0');
                    }
                });
            }
        }

        $search = trim($validated['search'] ?? '');
        if ($search !== '') {
            $this->whereTextMatches($query, self::SEARCH_COLUMNS, $search);
        }

        foreach ($filters as $column => $value) {
            if ($column === 'signatories') {
                $this->whereTextMatches($query, ['name', 'first_approver', 'final_approver'], $value);
            } elseif (in_array($column, self::TEXT_COLUMNS, true)) {
                $this->whereTextMatches($query, [$column], $value);
            } elseif (in_array($column, self::DATE_COLUMNS, true)) {
                if (isset($value['from'])) {
                    $query->where($column, '>=', $value['from']);
                }
                if (isset($value['to'])) {
                    $end = (new DateTimeImmutable($value['to']))->modify('+1 day')->format('Y-m-d');
                    $query->where($column, '<', $end);
                }
            } elseif ($column === 'request_time') {
                if (isset($value['from'])) {
                    $query->where('request_time_in', '>=', $value['from']);
                }
                if (isset($value['to'])) {
                    $query->where('request_time_out', '<=', $value['to'].':59.9999999');
                }
            } elseif (in_array($column, self::TIME_COLUMNS, true)) {
                if (isset($value['from'])) {
                    $query->where($column, '>=', $value['from']);
                }
                if (isset($value['to'])) {
                    $query->where($column, '<=', $value['to'].':59.9999999');
                }
            } else {
                $hasNull = in_array('null', $value, true);
                $values = array_values(array_diff($value, ['null']));
                $query->where(function (Builder $builder) use ($column, $values, $hasNull): void {
                    if ($values !== []) {
                        $builder->whereIn($column, $values);
                    }
                    if ($hasNull) {
                        $builder->orWhereNull($column);
                    }
                });
            }
        }

        // No single column is unique in this source. The complete row is the
        // stable tie-breaker for the current data, so each page has a total order.
        $sortBy = $validated['sort_by'] ?? 'transaction_date';
        $sortColumns = match ($sortBy) {
            'signatories' => ['first_approver', 'final_approver'],
            'request_time' => ['request_time_in', 'request_time_out'],
            default => [$sortBy],
        };
        foreach ($sortColumns as $column) {
            $query->orderBy($column, $validated['sort_dir'] ?? 'desc');
        }
        foreach (self::COLUMNS as $column) {
            if (! in_array($column, $sortColumns, true)) {
                $query->orderBy($column);
            }
        }

        $paginator = $query->simplePaginate((int) ($validated['per_page'] ?? 20), ['*'], 'page', (int) ($validated['page'] ?? 1));
        $items = array_map(function (WfhRequest $row): array {
            $item = $row->toArray();
            foreach (array_merge(self::DATE_COLUMNS, self::TIME_COLUMNS) as $column) {
                if ($item[$column] instanceof DateTimeInterface) {
                    $format = $column === 'request_date' ? 'Y-m-d'
                        : (in_array($column, self::TIME_COLUMNS, true) ? 'H:i:s' : 'Y-m-d H:i:s');
                    $item[$column] = $item[$column]->format($format);
                }
            }
            foreach ($item as $column => $value) {
                if (is_string($value)) {
                    $item[$column] = str_replace(['Ã±', 'Ã‘'], ['ñ', 'Ñ'], $value);
                }
            }

            return $item;
        }, $paginator->items());

        return response()->json([
            'data' => [
                'items' => $items,
                'departments' => $departments,
                'pagination' => [
                    'current_page' => $paginator->currentPage(),
                    'per_page' => $paginator->perPage(),
                    'has_more' => $paginator->hasMorePages(),
                ],
            ],
        ]);
    }

    private function parseFilters(string $json): array
    {
        $decoded = json_decode($json);
        if (! is_object($decoded)) {
            throw ValidationException::withMessages(['filters' => 'Invalid filters.']);
        }
        $filters = (array) json_decode($json, true);

        foreach ($filters as $column => $value) {
            if (! in_array($column, ['signatories', 'request_time'], true) && ! in_array($column, self::COLUMNS, true)) {
                throw ValidationException::withMessages(['filters' => 'Unknown filter column.']);
            }

            if ($column === 'signatories' || in_array($column, self::TEXT_COLUMNS, true)) {
                if (! is_string($value) || mb_strlen($value) > 200) {
                    throw ValidationException::withMessages(['filters' => 'Invalid text filter.']);
                }
                $filters[$column] = trim($value);
                if ($filters[$column] === '') {
                    unset($filters[$column]);
                }

                continue;
            }

            if ($column === 'request_time' || in_array($column, self::DATE_COLUMNS, true) || in_array($column, self::TIME_COLUMNS, true)) {
                if (! is_array($value) || ($value !== [] && array_is_list($value)) || array_diff(array_keys($value), ['from', 'to'])) {
                    throw ValidationException::withMessages(['filters' => 'Invalid range filter.']);
                }
                $format = in_array($column, self::DATE_COLUMNS, true) ? 'Y-m-d' : 'H:i';
                foreach ($value as $bound) {
                    $date = is_string($bound) ? DateTimeImmutable::createFromFormat('!'.$format, $bound) : false;
                    if (! $date || $date->format($format) !== $bound) {
                        throw ValidationException::withMessages(['filters' => 'Invalid date or time.']);
                    }
                }
                if (isset($value['from'], $value['to']) && $value['from'] > $value['to']) {
                    throw ValidationException::withMessages(['filters' => 'Range start must precede its end.']);
                }
                if ($value === []) {
                    unset($filters[$column]);
                }

                continue;
            }

            if (! is_array($value) || ! array_is_list($value) || count($value) > 20) {
                throw ValidationException::withMessages(['filters' => 'Invalid selection filter.']);
            }
            foreach ($value as $selection) {
                $valid = $column === 'status'
                    ? is_string($selection) && ($selection === 'null' || filter_var($selection, FILTER_VALIDATE_INT, [
                        'options' => ['min_range' => -2147483648, 'max_range' => 2147483647],
                    ]) !== false)
                    : in_array($selection, ['0', '1', 'null'], true);
                if (! $valid) {
                    throw ValidationException::withMessages(['filters' => 'Invalid selection value.']);
                }
            }
            if ($value === []) {
                unset($filters[$column]);
            }
        }

        return $filters;
    }

    private function likePattern(string $value): string
    {
        return '%'.str_replace(['[', '%', '_'], ['[[]', '[%]', '[_]'], $value).'%';
    }

    private function whereTextMatches(Builder $query, array $columns, string $value): void
    {
        $mojibake = str_replace(['ñ', 'Ñ'], ['Ã±', 'Ã‘'], $value);
        $variants = $mojibake === $value ? [$value] : [$value, $mojibake];

        $query->where(function (Builder $builder) use ($columns, $variants): void {
            foreach ($columns as $column) {
                foreach ($variants as $variant) {
                    $builder->orWhere($column, 'like', $this->likePattern($variant));
                }
            }
        });
    }
}
