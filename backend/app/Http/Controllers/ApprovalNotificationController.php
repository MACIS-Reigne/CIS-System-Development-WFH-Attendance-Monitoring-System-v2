<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\ApprovalNotification;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ApprovalNotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:50'],
        ]);
        $employeeNo = $this->employeeNo($request);
        $query = ApprovalNotification::query()->where('employee_no', $employeeNo);
        $paginator = $query->orderByDesc('created_at')->orderByDesc('id')
            ->paginate((int) ($validated['per_page'] ?? 10));

        return response()->json(['data' => [
            'items' => $paginator->items(),
            'unread_count' => ApprovalNotification::query()
                ->where('employee_no', $employeeNo)->whereNull('read_at')->count(),
            'pagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]]);
    }

    public function markRead(Request $request, int $notificationId): JsonResponse
    {
        $employeeNo = $this->employeeNo($request);
        $notification = ApprovalNotification::query()
            ->where('employee_no', $employeeNo)->findOrFail($notificationId);
        if ($notification->read_at === null) {
            ApprovalNotification::query()->whereKey($notificationId)
                ->where('employee_no', $employeeNo)->whereNull('read_at')
                ->update(['read_at' => now()]);
            $notification->refresh();
        }

        return response()->json(['data' => $notification]);
    }

    public function markAllRead(Request $request): JsonResponse
    {
        $employeeNo = $this->employeeNo($request);
        $updated = ApprovalNotification::query()
            ->where('employee_no', $employeeNo)->whereNull('read_at')
            ->update(['read_at' => now()]);

        return response()->json(['data' => ['marked_read' => $updated]]);
    }

    private function employeeNo(Request $request): string
    {
        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $employeeNo = trim((string) $user->employee_no);
        abort_if($employeeNo === '', 403, 'Your account has no employee number.');

        return $employeeNo;
    }
}
