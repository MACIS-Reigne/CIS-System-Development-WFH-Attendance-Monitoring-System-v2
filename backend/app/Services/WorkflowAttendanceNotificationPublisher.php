<?php

declare(strict_types=1);

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class WorkflowAttendanceNotificationPublisher
{
    public function publish(
        int $punchId,
        string $employeeNo,
        string $employeeName,
        string $type,
        CarbonImmutable $occurredAt,
    ): void {
        $url = rtrim((string) config('services.workflow_notif.url'), '/');
        $key = (string) config('services.workflow_notif.secret');
        $target = (string) config('services.workflow_notif.attendance_target');

        if ($url === '' || $key === '' || $target === '') {
            Log::warning('Workflow attendance notification is not configured.', ['attendance_id' => $punchId]);

            return;
        }

        $date = $occurredAt->format('Y-m-d');
        $time = $occurredAt->format('H:i:s');

        try {
            Http::acceptJson()
                ->withHeaders(['x-api-key' => $key])
                ->timeout(5)
                ->retry(2, 200, static fn (Throwable $exception): bool =>
                    $exception instanceof ConnectionException
                    || ($exception instanceof RequestException && $exception->response->serverError())
                )
                ->post($url.'/api/notifications', [
                    'title' => $type === 'time-in' ? 'WFH TIME-IN' : 'WFH TIME-OUT',
                    'message' => $employeeName.' recorded '.$type.' on '.$date.' at '.$time.'.',
                    'severity' => 'info',
                    'target' => $target,
                    'category' => 'Attendance',
                    // 'sourceReferenceId' => 'wfh-attendance-'.$punchId,
                    'metadata' => [
                        'employeeNo' => $employeeNo,
                        'punchType' => $type,
                        'date' => $date,
                        'time' => $time,
                        'timezone' => 'Asia/Manila',
                    ],
                    // 'mentions' => [$employeeNo],
                    'forceTeams' => true,
                ])
                ->throw();
        } catch (Throwable $exception) {
            // A notification outage must not undo an attendance punch.
            Log::warning('Could not send workflow attendance notification.', [
                'attendance_id' => $punchId,
                'status' => $exception instanceof RequestException ? $exception->response->status() : null,
            ]);
        }
    }
}
