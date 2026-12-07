<?php

use App\Http\Controllers\AccessControl\MenuManagementController;
use App\Http\Controllers\AccessControl\RoleAssignmentRuleController;
use App\Http\Controllers\AccessControl\RoleManagementController;
use App\Http\Controllers\AccessControl\UserAccessController;
use App\Http\Controllers\ApprovalController;
use App\Http\Controllers\ApprovalNotificationController;
use App\Http\Controllers\AttendanceController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\GatepassController;
use App\Http\Controllers\LaptopAssignmentController;
use App\Http\Controllers\WfhRequestController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:mat-auth'])->group(function () {
    Route::get('/notifications', [ApprovalNotificationController::class, 'index']);
    Route::post('/notifications/read-all', [ApprovalNotificationController::class, 'markAllRead']);
    Route::post('/notifications/{notificationId}/read', [ApprovalNotificationController::class, 'markRead'])
        ->whereNumber('notificationId');
    Route::get('/attendance/today', [AttendanceController::class, 'today']);
    Route::post('/attendance/time-in', [AttendanceController::class, 'timeIn']);
    Route::post('/attendance/time-out', [AttendanceController::class, 'timeOut']);
    Route::get('/attendance/logs', [AttendanceController::class, 'logs']);
    Route::get('/requests/calendar', [WfhRequestController::class, 'calendar']);
    Route::get('/requests/gatepass', [GatepassController::class, 'index']);
    Route::prefix('laptop-assignments')
        ->middleware(['permission:manage_laptop_assignments'])
        ->group(function (): void {
            Route::get('/', [LaptopAssignmentController::class, 'index']);
            Route::get('/users', [LaptopAssignmentController::class, 'users']);
            Route::post('/', [LaptopAssignmentController::class, 'store']);
            Route::put('/', [LaptopAssignmentController::class, 'update']);
            Route::delete('/', [LaptopAssignmentController::class, 'destroy']);
        });
    Route::get('/requests/approvals', [ApprovalController::class, 'index']);
    Route::post('/requests/approvals/bulk', [ApprovalController::class, 'approveBulk']);
    Route::post('/requests/{transactionId}/approve', [ApprovalController::class, 'approve']);
    Route::get('/requests', [WfhRequestController::class, 'index']);
    Route::post('/requests', [WfhRequestController::class, 'store']);
    Route::prefix('auth')->group(function () {
        Route::controller(AuthController::class)->group(function () {
            Route::get('/user', 'getUser');
            Route::post('/logout', 'handleLogout');
        });
    });

    Route::prefix('access-control')
        ->middleware(['permission:manage_roles'])
        ->group(function (): void {
            Route::get('/users', [UserAccessController::class, 'index']);
            Route::put('/users/{employeeNo}/roles', [UserAccessController::class, 'syncRoles']);
            Route::put('/users/{employeeNo}/overrides', [UserAccessController::class, 'syncOverrides']);

            Route::get('/roles', [RoleManagementController::class, 'index']);
            Route::post('/roles', [RoleManagementController::class, 'store']);
            Route::put('/roles/{roleId}', [RoleManagementController::class, 'update']);
            Route::delete('/roles/{roleId}', [RoleManagementController::class, 'destroy']);
            Route::put('/roles/{roleId}/menus', [RoleManagementController::class, 'syncMenus']);

            Route::get('/menus', [MenuManagementController::class, 'index']);
            Route::post('/menus', [MenuManagementController::class, 'store']);
            Route::put('/menus/{menuId}', [MenuManagementController::class, 'update']);
            Route::put('/menus/{menuId}/link', [MenuManagementController::class, 'link']);
            Route::delete('/menus/{menuId}', [MenuManagementController::class, 'destroy']);

            Route::get('/rules', [RoleAssignmentRuleController::class, 'index']);
            Route::post('/rules', [RoleAssignmentRuleController::class, 'store']);
            Route::put('/rules/{ruleId}', [RoleAssignmentRuleController::class, 'update']);
            Route::delete('/rules/{ruleId}', [RoleAssignmentRuleController::class, 'destroy']);
        });
});
