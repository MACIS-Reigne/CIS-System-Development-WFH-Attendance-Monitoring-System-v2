# WFH Monitoring System v2 — Entity Relationship Diagram

This ERD is derived from the repository's models, migrations, and queries. It covers the WFH domain records and the access-control schema. See the [system architecture](ARCHITECTURE.md) and [process flow](PROCESS_FLOW.md) for runtime behavior. A [static HTML view](ERD.html) is also available.

**Reading the diagrams:** Relationship lines show application-level joins or Eloquent associations. They do **not** assert that SQL Server foreign-key constraints exist. The access-control migrations explicitly use indexes without foreign keys. The three named SQL Server connections may or may not point to separate physical servers.

## WFH domain and identity

```mermaid
erDiagram
    VW_ACCOUNTS {
        string employee_no "account lookup"
        string department
        string section
    }
    TBL_EMPLOYEES {
        int id "hierarchy lookup"
        string employee_no
        int superior_employee_id
    }
    WFH_REQUEST_LIST {
        string transaction_id "shared by schedule rows"
        string empnum "requester employee number"
        date request_date
        time request_time_in
        time request_time_out
        string purpose
        int status "0, 1, or 2"
        boolean isCancelled
    }
    ATTENDANCE_LOG {
        int id "model primary key"
        string employee_no "added by migration"
        date date
        string wfh_punch_type "time-in or time-out"
        string dar "accomplishments"
    }
    LAPTOP_ASSIGNMENT_TEMP {
        string empnum "employee number"
        string ctrl_no
        string model
        string sn
        string os
    }
    WFH_APPROVAL_NOTIFICATIONS {
        bigint id PK
        string employee_no "recipient"
        string transaction_id
        int approval_level "0, 1, or 2"
        string approved_by
        datetime read_at
    }

    VW_ACCOUNTS ||..o{ WFH_REQUEST_LIST : "employee_no to empnum"
    VW_ACCOUNTS ||..o{ ATTENDANCE_LOG : "employee_no"
    VW_ACCOUNTS ||..o{ LAPTOP_ASSIGNMENT_TEMP : "employee_no to empnum"
    VW_ACCOUNTS ||..o{ WFH_APPROVAL_NOTIFICATIONS : "recipient employee_no"
    TBL_EMPLOYEES |o..o{ TBL_EMPLOYEES : "superior_employee_id"
    TBL_EMPLOYEES ||..o{ WFH_REQUEST_LIST : "employee_no to empnum"
    WFH_REQUEST_LIST }o..o{ WFH_APPROVAL_NOTIFICATIONS : "shared transaction_id"
```

`vw_accounts` is a read-only view on `sqlsrv_matgallery_reader`; `tbl_employees` is read through `sqlsrv_matemployees_reader`. The four WFH tables are on the main `sqlsrv` connection. The request-to-notification line is a **correlation by `transaction_id`**, not a row-level foreign key: one WFH transaction can contain many dated request rows, while notification rows are per recipient and approval level. The request model declares no primary key, and `transaction_id` is not unique. The laptop assignment model likewise declares no primary key. SQL types shown for legacy tables are logical descriptions from PHP usage, not a verified `CREATE TABLE` definition.

## Access-control schema

```mermaid
erDiagram
    VW_ACCOUNTS {
        string employee_no "external account view"
    }
    SYSTEM_ROLES {
        bigint id PK
        string key UK
        string name UK
        boolean is_default
        boolean is_active
    }
    SYSTEM_MENUS {
        bigint id PK
        bigint parent_id "nullable"
        string path
        string permission_key
        boolean is_active
    }
    SYSTEM_USER_ROLES {
        bigint id PK
        string employee_no
        bigint role_id
        datetime deleted_at
    }
    SYSTEM_ROLE_MENUS {
        bigint id PK
        bigint role_id
        bigint menu_id
    }
    SYSTEM_USER_OVERRIDES {
        bigint id PK
        string employee_no
        bigint menu_id
        datetime deleted_at
    }
    SYSTEM_ROLE_DEFAULTS {
        bigint id PK
        bigint role_id
        int priority
    }
    SYSTEM_ROLE_DEFAULT_GROUPS {
        bigint id PK
        bigint role_default_id
        int sort_order
    }
    SYSTEM_ROLE_DEFAULT_CONDITIONS {
        bigint id PK
        bigint group_id
        string match_field
        string match_value
        string condition_operator
    }

    VW_ACCOUNTS ||..o{ SYSTEM_USER_ROLES : "employee_no"
    VW_ACCOUNTS ||..o{ SYSTEM_USER_OVERRIDES : "employee_no"
    SYSTEM_ROLES ||..o{ SYSTEM_USER_ROLES : "role_id"
    SYSTEM_ROLES ||..o{ SYSTEM_ROLE_MENUS : "role_id"
    SYSTEM_MENUS ||..o{ SYSTEM_ROLE_MENUS : "menu_id"
    SYSTEM_MENUS ||..o{ SYSTEM_USER_OVERRIDES : "menu_id"
    SYSTEM_MENUS |o..o{ SYSTEM_MENUS : "parent_id"
    SYSTEM_ROLES ||..o{ SYSTEM_ROLE_DEFAULTS : "role_id"
    SYSTEM_ROLE_DEFAULTS ||..o{ SYSTEM_ROLE_DEFAULT_GROUPS : "role_default_id"
    SYSTEM_ROLE_DEFAULT_GROUPS ||..o{ SYSTEM_ROLE_DEFAULT_CONDITIONS : "group_id"
```

These `system_*` tables use the default Laravel database connection, which the repository's environment example sets to `sqlsrv`. `system_role_menus` is the role-to-menu junction. `system_user_roles` assigns explicit roles to employee numbers; `system_user_overrides` grants menus directly. A role can also be selected through a prioritized `system_role_defaults` rule with groups and conditions. `system_menus.parent_id` creates the sidebar hierarchy.

## Keys and constraints visible in the repository

| Entity | Key or constraint shown in code | Source |
| --- | --- | --- |
| `wfh_request_list` | No declared model primary key; `transaction_id` is non-unique. Each submitted date is one row. | [`Request.php`](backend/app/Models/Request.php), [`WfhRequestController.php`](backend/app/Http/Controllers/WfhRequestController.php) |
| `attendance_log` | Model expects `id`; migration adds nullable `employee_no` and `wfh_punch_type` plus a filtered unique index on `(employee_no, date, wfh_punch_type)` for non-null WFH punches. | [`AttendanceLog.php`](backend/app/Models/AttendanceLog.php), [attendance migration](backend/database/migrations/2026_12_01_000002_add_wfh_identity_to_attendance_log_table.php) |
| `laptop_assignment_temp` | No declared model primary key or timestamps. | [`LaptopAssignment.php`](backend/app/Models/LaptopAssignment.php) |
| `wfh_approval_notifications` | Primary key `id`; unique `(employee_no, transaction_id, approval_level)`; inbox index `(employee_no, read_at, created_at)`. | [notification migration](backend/database/migrations/2026_12_01_000001_create_wfh_approval_notifications_table.php) |
| `system_roles` | Primary key `id`; unique `name` and `key`. | [roles migration](backend/database/migrations/2026_02_11_080335_create_system_roles_table.php) |
| `system_role_menus` | Primary key `id`; unique `(role_id, menu_id)`. | [role-menu migration](backend/database/migrations/2026_02_11_080420_create_system_roles_menus_table.php) |
| `system_user_roles` | Primary key `id`; unique `(employee_no, role_id)`; soft deletion. | [user-role migration](backend/database/migrations/2026_02_11_080536_create_system_user_roles_table.php) |
| `system_user_overrides` | Primary key `id`; unique `(employee_no, menu_id)`; soft deletion. | [override migration](backend/database/migrations/2026_02_11_080722_create_system_user_overrides_table.php) |
| `system_role_defaults` → groups → conditions | Each table has an `id` primary key; indexed linking columns are `role_id`, `role_default_id`, and `group_id`. | [default-rule migration](backend/database/migrations/2026_02_11_080549_create_system_roles_defaults_table.php) |

The initial `CREATE TABLE` definitions for `wfh_request_list`, `attendance_log`, and `laptop_assignment_temp`, and the schemas behind the two external readers, are not in this repository. The ERD therefore avoids asserting their full physical schema or database-enforced cross-connection relationships.
