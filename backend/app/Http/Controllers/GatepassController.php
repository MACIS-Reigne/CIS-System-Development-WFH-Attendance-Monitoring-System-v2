<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\LaptopAssignment;
use App\Models\Request as WfhRequest;
use App\Models\User;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GatepassController extends Controller
{
    private const TIMEZONE = 'Asia/Manila';

    public function index(Request $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $employeeNo = trim((string) $user->employee_no);
        abort_if($employeeNo === '', 403, 'Your account has no employee number.');

        $weekStart = CarbonImmutable::now(self::TIMEZONE)->startOfWeek(CarbonInterface::MONDAY);
        $nextWeek = $weekStart->addWeek();

        $laptops = LaptopAssignment::query()
            ->active()
            ->where('empnum', $employeeNo)
            ->orderBy('ctrl_no')
            ->orderBy('sn')
            ->get(['ctrl_no', 'model', 'sn', 'os'])
            ->map(static fn (LaptopAssignment $laptop): array => [
                'control_no' => trim((string) $laptop->ctrl_no),
                'model_no' => trim((string) $laptop->model),
                'serial_no' => trim((string) $laptop->sn),
                'os' => trim((string) $laptop->os),
            ])->values()->all();

        if ($laptops === []) {
            return response()->json(['data' => [
                'week_start' => $weekStart->toDateString(),
                'week_end' => $nextWeek->subDay()->toDateString(),
                'timezone' => self::TIMEZONE,
                'gatepass' => null,
                'laptops' => [],
                'unavailable_reason' => 'missing_laptop_assignment',
            ]]);
        }

        $requests = WfhRequest::query()
            ->where('empnum', $employeeNo)
            ->where('request_date', '>=', $weekStart->toDateString())
            ->where('request_date', '<', $nextWeek->toDateString())
            ->where('status', 2)
            ->where(function (Builder $query): void {
                $query->whereNull('isCancelled')->orWhere('isCancelled', false);
            })
            ->orderBy('request_date')
            ->orderBy('transaction_date')
            ->orderBy('transaction_id')
            ->get([
                'transaction_id', 'empnum', 'name', 'request_date',
                'request_time_in', 'request_time_out', 'purpose',
                'first_approver', 'final_approver',
            ]);

        if ($requests->isEmpty()) {
            return response()->json(['data' => [
                'week_start' => $weekStart->toDateString(),
                'week_end' => $nextWeek->subDay()->toDateString(),
                'timezone' => self::TIMEZONE,
                'gatepass' => null,
                'laptops' => [],
            ]]);
        }

        $name = static fn ($value): string => str_replace(
            ['Ã±', 'Ã‘'], ['ñ', 'Ñ'], trim((string) $value),
        );
        $names = static fn (string $column): array => $requests->pluck($column)
            ->map($name)->filter()->unique()->values()->all();
        $schedules = $requests->map(static function (WfhRequest $row): array {
            $date = $row->request_date instanceof DateTimeInterface
                ? $row->request_date->format('Y-m-d')
                : substr((string) $row->request_date, 0, 10);
            $timeIn = $row->request_time_in instanceof DateTimeInterface
                ? $row->request_time_in->format('H:i')
                : substr((string) $row->request_time_in, 0, 5);
            $timeOut = $row->request_time_out instanceof DateTimeInterface
                ? $row->request_time_out->format('H:i')
                : substr((string) $row->request_time_out, 0, 5);

            return [
                'transaction_id' => (string) $row->transaction_id,
                'date' => $date,
                'time_in' => $timeIn,
                'time_out' => $timeOut,
            ];
        })->values()->all();
        $requesterName = $name($requests->first()->name);
        $firstDate = CarbonImmutable::parse($schedules[0]['date'], self::TIMEZONE);
        $lastDate = CarbonImmutable::parse($schedules[count($schedules) - 1]['date'], self::TIMEZONE);
        $gatepass = [
            'request_date' => $firstDate->toDateString(),
            'date_issued' => $firstDate->subDay()->toDateString(),
            'estimated_date_return' => $lastDate->addDay()->toDateString(),
            'employee_no' => $employeeNo,
            'employee_name' => $requesterName,
            'department' => trim((string) $user->department),
            'purpose' => $requests->pluck('purpose')->map(static fn ($value): string => trim((string) $value))
                ->filter()->unique()->implode('; '),
            'requested_by' => $requesterName === '' ? [] : [$requesterName],
            'noted_by' => $names('first_approver'),
            'approved_by' => $names('final_approver'),
            'schedules' => $schedules,
        ];

        return response()->json(['data' => [
            'week_start' => $weekStart->toDateString(),
            'week_end' => $nextWeek->subDay()->toDateString(),
            'timezone' => self::TIMEZONE,
            'gatepass' => $gatepass,
            'laptops' => $laptops,
        ]]);
    }
}
