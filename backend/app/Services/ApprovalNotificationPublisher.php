<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class ApprovalNotificationPublisher
{
    public function publish(string $employeeNo, int $notificationId): void
    {
        $url = rtrim((string) config('services.socket_io.url'), '/');
        $secret = (string) config('services.socket_io.secret');
        if ($url === '' || $secret === '') {
            return;
        }

        try {
            Http::withHeaders(['X-Socket-Secret' => $secret])
                ->timeout(2)
                ->post($url.'/internal/notifications', [
                    'employee_no' => $employeeNo,
                    'notification_id' => $notificationId,
                ])
                ->throw();
        } catch (Throwable $exception) {
            // The database record has committed. Polling still delivers it if
            // the realtime server is temporarily unavailable.
            Log::warning('Could not broadcast approval notification.', [
                'notification_id' => $notificationId,
                'error' => $exception->getMessage(),
            ]);
        }
    }
}
