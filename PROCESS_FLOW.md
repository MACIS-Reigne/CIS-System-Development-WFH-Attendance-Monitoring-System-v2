# WFH Monitoring System v2 — System Process Flow

This is the as-implemented process, from MAT Gallery sign in through WFH request approval and the approved workday. It complements the [system architecture](ARCHITECTURE.md). The [HTML version](PROCESS_FLOW.html) is a visual, offline-friendly presentation of the same flow.

![WFH Monitoring System v2 process flow](PROCESS_FLOW.svg)

## End-to-end flow

```mermaid
flowchart TD
    A[Open Next.js frontend] --> B{Usable token?}
    B -- No --> C[MAT Gallery sign in]
    C --> D[Return to /auth/verify with token]
    B -- Yes --> E[GET /api/auth/user]
    D --> E
    E --> F{MAT token and account valid?}
    F -- No --> C
    F -- Yes --> G[Load profile, roles, permissions, sidebar]
    G --> H[Employee enters purpose and schedules]
    H --> I{Valid schedules and first approver?}
    I -- No --> J[Show validation error]
    J --> H
    I -- Yes --> K[(Save request rows, status 0, and first-approver notification)]
    K --> L[First approver opens approval list]
    L --> M{Assigned and status 0?}
    M -- No --> X[Return 403 or 409]
    M -- Yes --> N[(Lock and update all rows to status 1; notify requester)]
    N --> O[Second approver opens approval list]
    O --> P{Assigned and status 1?}
    P -- No --> X
    P -- Yes --> Q[(Lock and update all rows to status 2; notify requester)]
    Q --> R{Approved WFH date is today?}
    R -- Yes --> S[Record time in]
    S --> T[Record time out with accomplishments]
    R -- No --> U[Time in unavailable today]
    Q --> V{Approved dates in current week?}
    V -- Yes --> W[Assemble gatepass and laptop details]
    W --> Y[Export PDF or image in browser]
    V -- No --> Z[No gatepass for this week]
```

## Decision points

| Stage | Rule | Result |
| --- | --- | --- |
| Sign in | A MAT token must validate and its employee number must match an account in `vw_accounts`. | Authenticated API access; otherwise the browser returns to sign in. |
| Submit request | A purpose and 1–366 distinct dated schedules are required; each end time must follow its start time. A first approver must resolve from the employee hierarchy. | One `wfh_request_list` row per date, all with status `0`; one notification for the first approver. Invalid input is rejected. |
| First approval | The actor must be the requester's direct supervisor, the request must be uncancelled, and all transaction rows must still be at status `0`. | All rows advance to `1` in one SQL Server transaction; one notification for the requester. |
| Final approval | The actor must be the supervisor's supervisor, and all rows must still be at status `1`. | All rows advance to `2` in one SQL Server transaction; one notification for the requester. |
| Time in | An uncancelled status `2` request must exist for the employee on the current `Asia/Manila` date; no punch can already exist for that date. | A `time-in` row is saved to `attendance_log`. |
| Time out | A `time-in` row must exist for today, no `time-out` row may exist, and accomplishments are required. | A `time-out` row is saved. An existing time in can still be completed if the request was later cancelled. |
| Gatepass | The employee must have uncancelled status `2` request dates in the current Monday–Sunday week, using `Asia/Manila`. | The API returns a gatepass and assigned laptops; otherwise it returns `gatepass: null`. The browser can export PDF or image. |

The API checks approval assignment and status inside a transaction that locks all rows sharing a `transaction_id`. The API returns `403` for an unassigned approver and `409` for duplicate, pending, cancelled, or changed requests. Bulk approval calls the same workflow for each item and returns separate `approved` and `failed` lists.

## Notification delivery

```mermaid
flowchart LR
    A[Request submitted or approval completed] --> B[(Save one notification in WFH SQL Server)]
    B --> C[SQL transaction commits]
    C --> D[Laravel posts notification ID to Socket.IO]
    D --> E[Socket.IO emits to verified employee room]
    E --> F[Browser refetches GET /api/notifications]
    C --> G[Browser polls every 30 seconds]
    G --> F
```

Socket.IO carries a refresh hint; SQL Server holds the inbox record. A failed publish does not undo a committed request or approval. The bell's 30-second polling recovers the notification. On submission, the first approver receives a notification. On each approval, the **requester** receives a notification. The current workflow does not create a separate notification for the second approver after level 1; that approver can find the request in their approval list.

## Administration paths

- Users with `manage_roles` can administer roles, menus, user assignments and overrides, and role-assignment rules. These determine permissions and sidebar content returned by `GET /api/auth/user`.
- Users with `manage_laptop_assignments` can administer laptop records used by the gatepass endpoint.
- Request and attendance log visibility is scoped in the API by the authenticated user and role; admin and super-admin roles can see broader data where those controllers allow it.

## Code references

- Authentication: [`backend/app/Providers/MatAuthenticationProvider.php`](backend/app/Providers/MatAuthenticationProvider.php), [`backend/app/Services/AccessControl/UserAccessService.php`](backend/app/Services/AccessControl/UserAccessService.php), [`frontend-js/src/app/auth/verify/page.jsx`](frontend-js/src/app/auth/verify/page.jsx)
- Requests and approvals: [`backend/app/Http/Controllers/WfhRequestController.php`](backend/app/Http/Controllers/WfhRequestController.php), [`backend/app/Services/ApprovalWorkflowService.php`](backend/app/Services/ApprovalWorkflowService.php), [`backend/app/Http/Controllers/ApprovalController.php`](backend/app/Http/Controllers/ApprovalController.php)
- Attendance and gatepass: [`backend/app/Http/Controllers/AttendanceController.php`](backend/app/Http/Controllers/AttendanceController.php), [`backend/app/Http/Controllers/GatepassController.php`](backend/app/Http/Controllers/GatepassController.php), [`frontend-js/src/features/requests/gatepass-export.js`](frontend-js/src/features/requests/gatepass-export.js)
- Notifications: [`backend/app/Services/ApprovalNotificationPublisher.php`](backend/app/Services/ApprovalNotificationPublisher.php), [`socket-server/server.js`](socket-server/server.js), [`frontend-js/src/components/layout/NotificationBell.jsx`](frontend-js/src/components/layout/NotificationBell.jsx)
