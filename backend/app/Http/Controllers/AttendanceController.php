<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\ApprovalEmployee;
use App\Models\AttendanceLog;
use App\Models\Request as WfhRequest;
use App\Models\User;
use App\Services\AccessControl\UserAccessService;
use App\Services\WorkflowAttendanceNotificationPublisher;
use Carbon\CarbonImmutable;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AttendanceController extends Controller
{
    private const TIMEZONE = 'Asia/Manila';

    public function today(Request $request): JsonResponse
    {
        [$user, $employeeNo] = $this->authenticatedEmployee($request);
        $date = CarbonImmutable::now(self::TIMEZONE)->toDateString();

        $approvedRequests = WfhRequest::query()
            ->where('empnum', $employeeNo)
            ->where('request_date', $date)
            ->where('status', 2)
            ->where(function (Builder $query): void {
                $query->whereNull('isCancelled')->orWhere('isCancelled', false);
            })
            ->orderBy('request_time_in')
            ->get(['transaction_id', 'request_time_in', 'request_time_out']);

        $timeIn = $this->punchQuery($employeeNo, $date, 'time-in')->first();
        $timeOut = $this->punchQuery($employeeNo, $date, 'time-out')->first();

        return response()->json(['data' => [
            'date' => $date,
            'timezone' => self::TIMEZONE,
            'approved' => $approvedRequests->isNotEmpty(),
            'planned_hours' => $approvedRequests
                ->map(static fn (WfhRequest $row): array => [
                    'time_in' => self::formatTime($row->request_time_in),
                    'time_out' => self::formatTime($row->request_time_out),
                ])
                ->unique(static fn (array $schedule): string => $schedule['time_in'].'|'.$schedule['time_out'])
                ->values(),
            'time_in' => $timeIn === null ? null : self::formatTime($timeIn->time),
            'time_out' => $timeOut === null ? null : self::formatTime($timeOut->time),
            'can_time_in' => $approvedRequests->isNotEmpty() && $timeIn === null && $timeOut === null,
            // An open punch remains visible after cancellation so the employee
            // can complete it before the approved Manila date ends.
            'can_time_out' => $timeIn !== null && $timeOut === null,
            'employee_name' => trim((string) $user->first_name.' '.(string) $user->last_name),
        ]]);
    }

    public function timeIn(Request $request): JsonResponse
    {
        [$user, $employeeNo] = $this->authenticatedEmployee($request);
        $occurredAt = CarbonImmutable::now(self::TIMEZONE);
        $date = $occurredAt->toDateString();

        try {
            DB::connection('sqlsrv')->transaction(function () use ($user, $employeeNo, $date, $occurredAt): void {
                $this->lockPunchDay($employeeNo, $date);

                $approved = WfhRequest::query()
                    ->where('empnum', $employeeNo)
                    ->where('request_date', $date)
                    ->where('status', 2)
                    ->where(function (Builder $query): void {
                        $query->whereNull('isCancelled')->orWhere('isCancelled', false);
                    })
                    ->exists();

                if (! $approved) {
                    throw ValidationException::withMessages([
                        'attendance' => 'There is no approved WFH request for today.',
                    ]);
                }

                $hasPunch = $this->punchQuery($employeeNo, $date, 'time-in')->exists()
                    || $this->punchQuery($employeeNo, $date, 'time-out')->exists();

                abort_if($hasPunch, 409, 'Attendance has already been started for today.');

                $punch = AttendanceLog::query()->create($this->newPunchAttributes(
                    $user,
                    $employeeNo,
                    $date,
                    $occurredAt->format('H:i:s'),
                    'time-in',
                ));

                DB::connection('sqlsrv')->afterCommit(function () use ($punch, $employeeNo, $occurredAt): void {
                    app(WorkflowAttendanceNotificationPublisher::class)->publish(
                        (int) $punch->id,
                        $employeeNo,
                        (string) $punch->name,
                        'time-in',
                        $occurredAt,
                    );
                });
            });
        } catch (UniqueConstraintViolationException) {
            return response()->json(['message' => 'Attendance has already been started for today.'], 409);
        }

        return $this->today($request);
    }

    public function timeOut(Request $request): JsonResponse
    {
        [, $employeeNo] = $this->authenticatedEmployee($request);
        $validated = $request->validate([
            'accomplishments' => ['required', 'string', 'max:4000'],
        ]);
        $accomplishments = trim($validated['accomplishments']);
        $occurredAt = CarbonImmutable::now(self::TIMEZONE);
        $date = $occurredAt->toDateString();

        try {
            DB::connection('sqlsrv')->transaction(function () use ($employeeNo, $date, $occurredAt, $accomplishments): void {
                $this->lockPunchDay($employeeNo, $date);

                $timeIn = $this->punchQuery($employeeNo, $date, 'time-in')
                    ->lockForUpdate()
                    ->first();

                abort_if($timeIn === null, 409, 'Time in must be recorded today before time out.');

                $alreadyTimedOut = $this->punchQuery($employeeNo, $date, 'time-out')
                    ->lockForUpdate()
                    ->exists();

                abort_if($alreadyTimedOut, 409, 'Time out has already been recorded today.');

                $punch = AttendanceLog::query()->create([
                    'name' => $timeIn->name,
                    'department' => $timeIn->department,
                    'section' => $timeIn->section,
                    'category' => 'time-out',
                    'date' => $date,
                    'time' => $occurredAt->format('H:i:s'),
                    'punched_at' => $occurredAt->format('Y-m-d H:i:s'),
                    'Remarks' => null,
                    'dar' => $accomplishments,
                    'employee_no' => $employeeNo,
                ]);

                DB::connection('sqlsrv')->afterCommit(function () use ($punch, $employeeNo, $occurredAt): void {
                    app(WorkflowAttendanceNotificationPublisher::class)->publish(
                        (int) $punch->id,
                        $employeeNo,
                        (string) $punch->name,
                        'time-out',
                        $occurredAt,
                    );
                });
            });
        } catch (UniqueConstraintViolationException) {
            return response()->json(['message' => 'Time out has already been recorded today.'], 409);
        }

        return $this->today($request);
    }

    public function logs(Request $request, UserAccessService $accessService): JsonResponse
    {
        $validated = $request->validate([
            'department' => ['sometimes', 'nullable', 'string', 'max:30'],
            'date_from' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'date_to' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'scope' => ['sometimes', 'string', Rule::in(['all', 'mine'])],
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'sort_by' => ['sometimes', 'string', Rule::in([
                'category', 'dar', 'date', 'department', 'employee_no', 'id', 'name', 'remarks',
                'section', 'time', 'timestamp',
            ])],
            'sort_dir' => ['sometimes', 'string', Rule::in(['asc', 'desc'])],
        ]);

        if (($validated['date_from'] ?? null) !== null
            && ($validated['date_to'] ?? null) !== null
            && $validated['date_to'] < $validated['date_from']) {
            throw ValidationException::withMessages([
                'date_to' => 'The end date must be on or after the start date.',
            ]);
        }

        [$user, $employeeNo] = $this->authenticatedEmployee($request);
        $roles = $accessService->resolveRolesForUser($user);
        $isBasicUser = $roles->contains(static fn ($role): bool => $role->key === 'basic_user');
        $canViewAll = ! $isBasicUser && $roles->contains(
            static fn ($role): bool => in_array($role->key, ['admin', 'super_admin'], true),
        );

        $query = AttendanceLog::query();
        $departments = [];

        if (! empty($validated['date_from'])) {
            $query->where('date', '>=', $validated['date_from']);
        }
        if (! empty($validated['date_to'])) {
            $query->where('date', '<=', $validated['date_to']);
        }

        if ($canViewAll) {
            $departments = AttendanceLog::query()
                ->whereNotNull('department')
                ->where('department', '<>', '')
                ->distinct()
                ->orderBy('department')
                ->pluck('department')
                ->map(static fn ($value): string => trim((string) $value))
                ->filter()
                ->unique(static fn (string $value): string => mb_strtolower($value))
                ->values()
                ->all();
        }

        if ($canViewAll && ($validated['scope'] ?? 'all') === 'all') {
            $department = trim((string) ($validated['department'] ?? ''));
            if ($department !== '') {
                $query->where('department', $department);
            }
        } else {
            $names = $this->attendanceNameVariants($user);
            if ($canViewAll) {
                $names = array_map(static fn (string $name): string => mb_substr($name, 0, 30), $names);
            } else {
                $names = $this->unambiguousAttendanceNames($names, $employeeNo);
            }

            $query->where(function (Builder $ownLogs) use ($employeeNo, $names): void {
                $ownLogs->where('employee_no', $employeeNo);
                if ($names !== []) {
                    $ownLogs->orWhere(function (Builder $legacyLogs) use ($names): void {
                        $legacyLogs->whereNull('employee_no')->whereIn('name', $names);
                    });
                }
            });
        }

        $search = trim((string) ($validated['search'] ?? ''));
        if ($search !== '') {
            $query->where(function (Builder $builder) use ($search): void {
                foreach (['name', 'department', 'section', 'category', 'employee_no', 'Remarks'] as $column) {
                    $builder->orWhere($column, 'like', '%'.$search.'%');
                }
            });
        }

        $sortBy = $validated['sort_by'] ?? 'date';
        $sortDirection = $validated['sort_dir'] ?? 'desc';
        $sortColumn = $sortBy === 'timestamp' ? 'punched_at' : $sortBy;
        $query->orderBy($sortColumn, $sortDirection);
        foreach (['date', 'time', 'id'] as $tieBreaker) {
            if ($tieBreaker !== $sortColumn) {
                $query->orderBy($tieBreaker, 'desc');
            }
        }

        $page = $query->simplePaginate((int) ($validated['per_page'] ?? 25), [
            'id', 'name', 'department', 'section', 'category', 'date', 'time',
            'Remarks', 'dar', 'punched_at', 'employee_no',
        ], 'page', (int) ($validated['page'] ?? 1));

        $items = collect($page->items())->map(static fn (AttendanceLog $row): array => [
            'id' => (int) $row->id,
            'employee_no' => $row->employee_no,
            'name' => (string) $row->name,
            'department' => (string) $row->department,
            'section' => (string) $row->section,
            'category' => (string) $row->category,
            'date' => self::formatDate($row->date),
            'time' => self::formatTime($row->time),
            'remarks' => $row->Remarks,
            'dar' => $row->dar,
            'timestamp' => self::formatDateTime($row->punched_at),
        ])->values();

        return response()->json(['data' => [
            'items' => $items,
            'departments' => $departments,
            'pagination' => [
                'current_page' => $page->currentPage(),
                'per_page' => $page->perPage(),
                'has_more' => $page->hasMorePages(),
            ],
            'can_view_all' => $canViewAll,
        ]]);
    }

    /** @return array{0: User, 1: string} */
    private function authenticatedEmployee(Request $request): array
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $employeeNo = trim((string) $user->employee_no);
        abort_if($employeeNo === '', 403, 'Your account has no employee number.');

        return [$user, $employeeNo];
    }

    private function punchQuery(string $employeeNo, string $date, string $type): Builder
    {
        return AttendanceLog::query()
            ->where('employee_no', $employeeNo)
            ->where('date', $date)
            ->where('category', $type);
    }

    private function lockPunchDay(string $employeeNo, string $date): void
    {
        $connection = DB::connection('sqlsrv');
        if ($connection->getDriverName() !== 'sqlsrv') {
            return;
        }

        $resource = 'wfh-attendance:'.$employeeNo.':'.$date;
        $lock = $connection->selectOne(
            "SET NOCOUNT ON; DECLARE @lock_result int; "
            ."EXEC @lock_result = sys.sp_getapplock @Resource = ?, @LockMode = N'Exclusive', "
            ."@LockOwner = N'Transaction', @LockTimeout = 10000; "
            .'SELECT @lock_result AS lock_result',
            [$resource],
        );

        abort_if($lock === null || (int) $lock->lock_result < 0, 503, 'Unable to lock attendance for today.');
    }

    /** @return list<string> */
    private function attendanceNameVariants(User $user): array
    {
        $firstName = trim((string) $user->first_name);
        $lastName = trim((string) $user->last_name);
        if ($firstName === '' || $lastName === '') {
            return [];
        }

        return [
            $lastName.', '.$firstName,
            $lastName.','.$firstName,
            $firstName.' '.$lastName,
            $lastName.' '.$firstName,
        ];
    }

    /**
     * @param  list<string>  $names
     * @return list<string>
     */
    private function unambiguousAttendanceNames(array $names, string $employeeNo): array
    {
        // A legacy VARCHAR(30) row may contain a shortened name. Require the
        // full name to fit before using it to grant access to an employee.
        $names = array_values(array_filter($names, static fn (string $name): bool => mb_strlen($name) <= 30));
        if ($names === []) {
            return [];
        }

        $normalizedNames = array_map(mb_strtolower(...), $names);
        $hasOtherOwner = ApprovalEmployee::query()
            ->where(function (Builder $employees) use ($employeeNo): void {
                $employees->where('employee_no', '<>', $employeeNo)->orWhereNull('employee_no');
            })
            ->where(function (Builder $employees) use ($normalizedNames): void {
                $first = 'LTRIM(RTRIM(first_name))';
                $last = 'LTRIM(RTRIM(last_name))';
                $forms = [
                    "CONCAT($last, ', ', $first)",
                    "CONCAT($last, ',', $first)",
                    "CONCAT($first, ' ', $last)",
                    "CONCAT($last, ' ', $first)",
                ];
                foreach ($forms as $form) {
                    $employees->orWhereIn(DB::raw("LOWER(SUBSTRING($form, 1, 30))"), $normalizedNames);
                }
            })
            ->exists();

        return $hasOtherOwner ? [] : $names;
    }

    /** @return array<string, mixed> */
    private function newPunchAttributes(
        User $user,
        string $employeeNo,
        string $date,
        string $time,
        string $type,
    ): array {
        $lastName = trim((string) $user->last_name);
        $firstName = trim((string) $user->first_name);
        $name = $lastName === '' ? $firstName : $lastName.($firstName === '' ? '' : ', '.$firstName);

        return [
            'name' => mb_substr($name !== '' ? $name : $employeeNo, 0, 30),
            'department' => mb_substr(trim((string) $user->department) ?: 'Unassigned', 0, 30),
            'section' => mb_substr(trim((string) $user->section) ?: 'Unassigned', 0, 30),
            'category' => $type,
            'date' => $date,
            'time' => $time,
            'punched_at' => $date.' '.$time,
            'Remarks' => null,
            'dar' => null,
            'employee_no' => $employeeNo,
        ];
    }

    private static function formatDate(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return $value instanceof DateTimeInterface
            ? $value->format('Y-m-d')
            : substr((string) $value, 0, 10);
    }

    private static function formatTime(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return $value instanceof DateTimeInterface
            ? $value->format('H:i:s')
            : substr((string) $value, 0, 8);
    }

    private static function formatDateTime(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return $value instanceof DateTimeInterface
            ? $value->format('Y-m-d H:i:s')
            : substr((string) $value, 0, 19);
    }
}
