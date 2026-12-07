<?php

declare(strict_types=1);

use App\Services\ApprovalNotificationPublisher;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

uses(Tests\TestCase::class);

it('publishes only the notification identifier to the internal socket server', function (): void {
    config()->set('services.socket_io.url', 'http://127.0.0.1:4622');
    config()->set('services.socket_io.secret', 'test-secret');
    Http::fake(['127.0.0.1:4622/internal/notifications' => Http::response('', 202)]);

    app(ApprovalNotificationPublisher::class)->publish('1001', 17);

    Http::assertSent(fn (Request $request): bool =>
        $request->url() === 'http://127.0.0.1:4622/internal/notifications'
        && $request->hasHeader('X-Socket-Secret', 'test-secret')
        && $request['employee_no'] === '1001'
        && $request['notification_id'] === 17
    );
});

it('does not publish when the socket server is unconfigured', function (): void {
    config()->set('services.socket_io.url', null);
    config()->set('services.socket_io.secret', null);
    Http::fake();

    app(ApprovalNotificationPublisher::class)->publish('1001', 17);

    Http::assertNothingSent();
});

it('keeps a committed approval successful when the socket server fails', function (): void {
    config()->set('services.socket_io.url', 'http://127.0.0.1:4622');
    config()->set('services.socket_io.secret', 'test-secret');
    Http::fake(['127.0.0.1:4622/internal/notifications' => Http::response('', 503)]);

    app(ApprovalNotificationPublisher::class)->publish('1001', 17);

    Http::assertSentCount(1);
});
