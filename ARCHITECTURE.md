# WFH Monitoring System v2 — System Architecture

This document shows how the parts of the system work together, based on the code in this repository. It does not define a production network or hosting layout.

For the step-by-step user journey, see the [system process flow](PROCESS_FLOW.md) or its [HTML view](PROCESS_FLOW.html).
For the data model, see the [ERD](ERD.md) or its [HTML view](ERD.html).

## System overview

```mermaid
flowchart LR
    person([Employee or approver]) -->|opens website| web[Frontend - Next.js]
    web -->|start sign-in| signin[Identity provider - MAT Gallery SSO]
    signin -->|return access token| web
    web -->|API request with token| api[Backend API - Laravel]
    api -->|validate access token| signin
    api -->|read account| accounts[(Account directory - MAT Gallery)]
    api -->|read supervisors| staff[(Employee directory - MAT Employees)]
    api -->|read and save| wfh[(WFH database - SQL Server)]
    web -->|connect for notifications| alerts[Notification service - Socket.IO]
    alerts -->|send notification event| web
    alerts -->|check browser token| api
    api -->|send notification ID| alerts
```

**Shapes:** oval = person; rectangle = application or service; cylinder = database. Each arrow shows one action and its direction. The frontend is the Next.js app the person uses in a browser. It calls the backend API at `NEXT_PUBLIC_BACKEND_API`. The three database shapes represent configured SQL Server connections; they may point to the same physical server.

**IdP** means identity provider: the company service that signs people in. **SSO** means single sign-on. An **access token** is the value the frontend sends to prove who signed in. A **notification ID** is the number of a saved alert in the WFH database.

The two arrows between the backend API and notification service are separate calls: Socket.IO asks Laravel to check a browser token with `GET /api/auth/user`; Laravel sends a notification ID to Socket.IO with `POST /internal/notifications` after saving it. Socket.IO then tells the frontend to reload its notification list.

## Main parts

| Part | What it does | Main code |
| --- | --- | --- |
| Frontend (Next.js) | Displays dashboard, requests, approvals, attendance, gatepass, laptop assignments, and access-control pages. It sends requests to the backend API and refreshes the notification bell. | [`frontend-js/src/app`](frontend-js/src/app), [`frontend-js/src/features`](frontend-js/src/features), [`frontend-js/src/lib/axios.js`](frontend-js/src/lib/axios.js) |
| Backend API (Laravel) | Checks access, validates inputs, handles WFH requests and approvals, records attendance, prepares gatepass data, and manages notifications and roles. | [`backend/routes/api.php`](backend/routes/api.php), [`backend/app/Http/Controllers`](backend/app/Http/Controllers), [`backend/app/Services`](backend/app/Services) |
| Real-time notification service (Socket.IO) | Checks a browser's access token with the backend API, then signals only that employee's connected browser to reload notifications. The saved notification stays in the database. | [`socket-server/server.js`](socket-server/server.js) |
| Identity provider (MAT Gallery SSO) | Signs people in, validates access tokens, and signs them out. It redirects the browser to the frontend's `/auth/verify` page with a token. | [`frontend-js/src/app/auth/verify/page.jsx`](frontend-js/src/app/auth/verify/page.jsx), [`backend/app/Services/Authentication/MatAuthenticationService.php`](backend/app/Services/Authentication/MatAuthenticationService.php) |

## Where information is stored

| Connection | Information | How the API uses it |
| --- | --- | --- |
| Main `sqlsrv` | `wfh_request_list`, `attendance_log`, `laptop_assignment_temp`, `wfh_approval_notifications`, and `system_*` access-control tables | Laravel reads and writes. A WFH transaction can have several schedule rows with the same `transaction_id`. |
| `sqlsrv_matgallery_reader` | `vw_accounts` | Read-only account lookup after MAT token verification; also supplies profile and department information. |
| `sqlsrv_matemployees_reader` | `tbl_employees` and organization reference data | Read-only employee hierarchy lookup for first and second approvers. |

The main SQL Server connection is the deployment setting in [`backend/.env.example`](backend/.env.example); the connection definitions are in [`backend/config/database.php`](backend/config/database.php). The `system_*` tables and notification table have migrations in [`backend/database/migrations`](backend/database/migrations). The WFH request, attendance, and laptop assignment models target existing tables; this repository does not contain their initial table-creation migrations. Attendance migrations add employee identity to the existing `attendance_log` table and remove the redundant WFH punch type column.

## Main flows

### Sign-in and access

1. The identity provider sends the browser to `/auth/verify?token=...`. The frontend stores the access token in browser local storage and includes it when calling the backend API.
2. The backend API asks MAT Gallery to validate the token, then finds the matching account by employee number in `vw_accounts`.
3. `GET /api/auth/user` returns the person's profile, roles, allowed actions, and menu. Roles come from direct assignments, matching rules, or the default role. Menu assignments and individual overrides determine allowed actions.
4. The frontend hides pages the person cannot open. The backend API also checks access and limits which request and attendance records the person can read.

See [`backend/app/Providers/MatAuthenticationProvider.php`](backend/app/Providers/MatAuthenticationProvider.php), [`backend/app/Services/AccessControl/UserAccessService.php`](backend/app/Services/AccessControl/UserAccessService.php), and [`backend/app/Http/Middleware/RequirePermission.php`](backend/app/Http/Middleware/RequirePermission.php).

### WFH request and approvals

```mermaid
sequenceDiagram
    actor Employee
    participant EmployeeWeb as Employee frontend
    participant API as Backend API
    participant Staff as Employee directory
    participant DB as WFH database
    participant Alerts as Notification service
    participant ApproverWeb as Approver frontend
    actor Approver

    Employee->>EmployeeWeb: Submit purpose and dated schedules
    EmployeeWeb->>API: POST /api/requests
    API->>Staff: Resolve first approver
    API->>DB: Save schedule rows and approver notification
    DB-->>API: Commit
    API->>Alerts: POST /internal/notifications
    Alerts-->>ApproverWeb: New-alert signal
    Approver->>ApproverWeb: Open approvals and approve
    ApproverWeb->>API: POST /api/requests/{id}/approve
    API->>Staff: Recheck assigned approver
    API->>DB: Update all request rows and notify requester
    DB-->>API: Commit
    API->>Alerts: POST /internal/notifications
    Alerts-->>EmployeeWeb: New-alert signal
    EmployeeWeb->>API: GET /api/notifications
```

Each submitted date becomes a row in `wfh_request_list`. All rows of one request move together from status `0` (submitted) to `1` (first approval) to `2` (final approval). The first approver is the person's direct supervisor; the second is that supervisor's supervisor. Before updating the request, the backend API rechecks the approver and current status. Submission and each approval save one notification for the whole request. The notification service tells the frontend to fetch the saved notification; the bell also checks every 30 seconds if the service is unavailable.

See [`backend/app/Http/Controllers/WfhRequestController.php`](backend/app/Http/Controllers/WfhRequestController.php), [`backend/app/Services/ApprovalWorkflowService.php`](backend/app/Services/ApprovalWorkflowService.php), [`backend/app/Services/ApprovalNotificationPublisher.php`](backend/app/Services/ApprovalNotificationPublisher.php), and [`frontend-js/src/components/layout/NotificationBell.jsx`](frontend-js/src/components/layout/NotificationBell.jsx).

### Attendance, gatepass, and laptops

- Attendance uses `Asia/Manila` dates. Time in requires a fully approved, uncancelled WFH request for that date. Time out requires a prior time in and an accomplishment entry. Both punches are recorded in `attendance_log`; category checks and a SQL Server application lock prevent duplicate WFH punch types per employee and date.
- The gatepass endpoint assembles the current week's approved WFH schedules and the employee's laptop assignments. The browser exports the resulting gatepass as PDF or image.
- Laptop assignment administration reads and writes `laptop_assignment_temp` and requires `manage_laptop_assignments`.

See [`backend/app/Http/Controllers/AttendanceController.php`](backend/app/Http/Controllers/AttendanceController.php), [`backend/app/Http/Controllers/GatepassController.php`](backend/app/Http/Controllers/GatepassController.php), [`backend/app/Http/Controllers/LaptopAssignmentController.php`](backend/app/Http/Controllers/LaptopAssignmentController.php), and [`frontend-js/src/features/requests/gatepass-export.js`](frontend-js/src/features/requests/gatepass-export.js).

## How it runs

| Part | Local development address | Key configuration |
| --- | --- | --- |
| Backend API (Laravel through RoadRunner) | `http://127.0.0.1:4620` | `backend/.rr.yaml`, `backend/.env` |
| Frontend (Next.js) | `http://localhost:4621` | `frontend-js/.env`, including `NEXT_PUBLIC_BACKEND_API`, `NEXT_PUBLIC_SOCKET_URL`, `NEXT_PUBLIC_MAT_GALLERY` |
| Notification service (Socket.IO) | `http://127.0.0.1:4622` | `socket-server/.env`, including `SOCKET_BACKEND_API`, `SOCKET_FRONTEND_ORIGIN`, `SOCKET_IO_SECRET` |

RoadRunner's [`backend/.rr.yaml`](backend/.rr.yaml) starts and watches the notification service. When Laravel is started with `php artisan serve`, start Socket.IO separately. The backend API sends notification IDs to `SOCKET_IO_URL` using the server-only `SOCKET_IO_SECRET`. Socket.IO accepts connections from the configured frontend address, asks the backend API to check each browser token with `GET /api/auth/user`, and alerts only the verified employee.

Production hostnames, TLS termination, and infrastructure layout are environment-specific and are not specified in this repository. See the [README](README.md) for setup commands.
