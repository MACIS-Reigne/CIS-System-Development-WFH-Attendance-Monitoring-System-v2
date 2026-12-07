<?php

declare(strict_types=1);

use App\Services\WorkflowAttendanceNotificationPublisher;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

uses(Tests\TestCase::class);

beforeEach(function (): void {
    config()->set('services.workflow_notif.url', 'http://127.0.0.1:1921/');
    config()->set('services.workflow_notif.secret', 'test-id.test-secret');
    config()->set('services.workflow_notif.attendance_target', 'attendance-alerts');
});

it('sends both punch types with the recorded Manila date and time', function (): void {
    Http::fake(['127.0.0.1:1921/api/notifications' => Http::response(['notificationId' => '123'], 201)]);
    $publisher = app(WorkflowAttendanceNotificationPublisher::class);

    $publisher->publish(12, '10082', 'Asplico, Aisha', 'time-in', CarbonImmutable::parse('2026-12-01 08:10:00', 'Asia/Manila'));
    $publisher->publish(13, '10082', 'Asplico, Aisha', 'time-out', CarbonImmutable::parse('2026-12-01 17:05:00', 'Asia/Manila'));

    Http::assertSentCount(2);
    Http::assertSent(fn (Request $request): bool =>
        $request->url() === 'http://127.0.0.1:1921/api/notifications'
        && $request->hasHeader('x-api-key', 'test-id.test-secret')
        && $request['title'] === 'WFH time-in'
        && $request['message'] === 'Asplico, Aisha recorded time-in on 2026-12-01 at 08:10:00 (Asia/Manila).'
        && $request['severity'] === 'info'
        && $request['target'] === 'attendance-alerts'
        && $request['sourceReferenceId'] === 'wfh-attendance-12'
        && $request['metadata']['employeeNo'] === '10082'
        && $request['mentions'] === ['10082']
        && ! isset($request['forceTeams'])
    );
    Http::assertSent(fn (Request $request): bool =>
        $request['title'] === 'WFH time-out'
        && $request['message'] === 'Asplico, Aisha recorded time-out on 2026-12-01 at 17:05:00 (Asia/Manila).'
        && $request['sourceReferenceId'] === 'wfh-attendance-13'
        && $request['metadata']['punchType'] === 'time-out'
        && $request['mentions'] === ['10082']
        && ! isset($request['forceTeams'])
    );
});

it('does not send without a registered target', function (): void {
    config()->set('services.workflow_notif.attendance_target', null);
    Http::fake();

    app(WorkflowAttendanceNotificationPublisher::class)->publish(
        12, '10082', 'Asplico, Aisha', 'time-in', CarbonImmutable::parse('2026-12-01 08:10:00', 'Asia/Manila'),
    );

    Http::assertNothingSent();
});

it('retries a transient server error and does not retry a validation error', function (): void {
    Http::fakeSequence()->push('', 500)->push(['notificationId' => '123'], 201)->push('', 400);
    $publisher = app(WorkflowAttendanceNotificationPublisher::class);
    $occurredAt = CarbonImmutable::parse('2026-12-01 08:10:00', 'Asia/Manila');

    $publisher->publish(12, '10082', 'Asplico, Aisha', 'time-in', $occurredAt);
    $publisher->publish(13, '10082', 'Asplico, Aisha', 'time-out', $occurredAt);

    Http::assertSentCount(3);
});
