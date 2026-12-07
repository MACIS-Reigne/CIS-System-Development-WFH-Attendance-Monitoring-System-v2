# WFH Monitoring System v2 Manual QA Test Cases

Use this checklist in a staging environment with test accounts and disposable records. Each case describes an action and an observable result. Mark a box only when the expected result passes; record failures and blocked cases in the run log at the end.

## Test setup

- Start the Next.js frontend, Laravel API, SQL Server test databases, MAT Gallery test sign-in, and Socket.IO service. Use a desktop browser and a narrow mobile viewport for the layout cases.
- Prepare **E1**, an employee with an employee number, department, and a direct supervisor; **E2**, an employee in another department; **P1**, E1's first approver; **P2**, E1's final approver; **A1**, an admin or super admin with `manage_roles`; **L1**, a user with `manage_laptop_assignments`; and **U1**, a user without either management permission. Record the actual account IDs in the run log.
- Seed or create independent E1 requests: **R0** at status `0` (For Approval), **R1** at status `1` (For Final Approval), and **R2** at status `2` (Approved). Give at least one request two schedule dates. Add an E2 request, a cancelled request, and an E1 approved date for **today in Asia/Manila**. Give E1 two laptop assignments for selector tests.
- Use dates relative to the current **Asia/Manila** Monday–Sunday week. Reset request status, attendance punches, notifications, role assignments, and menu data between cases that change them. Cases using an API client should authenticate as the named test account.
- For error cases, use staging fault injection or browser network blocking. Record the actual response and UI behavior. Do not treat a hidden button as proof that the API denied access; call the protected endpoint directly where a case says to check the API.

## Authentication and navigation

- [ ] **AUTH-01 — Valid sign-in:** Sign in as E1 through MAT Gallery and return to `/auth/verify` with a valid token. **Expected:** The protected app opens with E1's profile and permitted navigation.
- [ ] **AUTH-02 — Missing callback token:** Open `/auth/verify` without a token. **Expected:** A clear missing-token message appears and no protected data loads.
- [ ] **AUTH-03 — Invalid or expired token:** Open the callback with an invalid token, then call `GET /api/auth/user` with it. **Expected:** Sign-in fails, the API denies access, and the browser offers a route back to sign-in.
- [ ] **AUTH-04 — Protected route without a session:** Clear browser storage and open `/request` or `/attendance` directly. **Expected:** Protected content stays hidden and the browser returns to the configured sign-in flow.
- [ ] **AUTH-05 — Sign out:** Sign in, use the app's sign-out action, then revisit a protected URL. **Expected:** The session is no longer usable and protected data is unavailable.
- [ ] **AUTH-06 — Permission enforcement:** As U1, open an access-control or laptop-management URL directly and call its API endpoint. **Expected:** The page denies access and the API returns a forbidden response; permitted users can open the same module.
- [ ] **AUTH-07 — Navigation on narrow screens:** Open and close the sidebar on desktop and mobile widths. **Expected:** Only permitted menu items appear, links reach the correct pages, and controls remain usable without horizontal clipping.

## Dashboard and schedule calendar

- [ ] **DASH-01 — Daily totals:** Seed approved and pending schedules plus an active employee without a WFH schedule for one date; select that date. **Expected:** Total counts active employees in scope, WFH counts distinct employees with approved uncancelled requests, and onsite is Total minus WFH. A pending request does not raise the WFH count.
- [ ] **DASH-02 — Date navigation:** Select another day and move between calendar months. **Expected:** The highlighted date, summary, and listed schedules update together.
- [ ] **DASH-03 — Employee scope:** As a basic user, switch between Department schedule and My Schedule. **Expected:** My Schedule contains only that employee's requests; department scope follows the employee's department.
- [ ] **DASH-04 — Admin department filter:** As A1, switch between all departments and one department. **Expected:** Calendar events and summary counts follow the selected scope.
- [ ] **DASH-05 — Status and empty state:** Inspect pending, approved, and cancelled dates, then a date with no requests. Include an employee with both approved and pending requests on one day. **Expected:** Status indicators match the records, staffing details show one Approved status and only approved schedules for that employee, and the empty day shows zero or an appropriate empty state.
- [ ] **DASH-06 — Calendar load failure:** Block `GET /api/requests/calendar` and reload. **Expected:** A load error appears; the page does not present stale counts as a successful refresh.

## Create WFH request

- [ ] **CREATE-01 — Profile details:** Open `/request/create` as E1. **Expected:** Name, employee number, department, and position come from the account and cannot be edited in the form.
- [ ] **CREATE-02 — Schedule editing:** Select a multi-day range, set start and end times, remove one date, then restore it. **Expected:** The schedule and selected-day count update correctly; restored dates can be edited.
- [ ] **CREATE-03 — Date limit:** Try a range longer than 366 days, then a valid range of at most 366 days. **Expected:** The longer range cannot be submitted and the valid range populates its dates.
- [ ] **CREATE-04 — Invalid times:** Leave one time empty, then set an end time equal to or earlier than its start time. **Expected:** Each attempt shows a date-specific validation error and opens no confirmation modal.
- [ ] **CREATE-05 — Missing required data:** Submit with no selected dates, with every date removed, and with a blank purpose. **Expected:** Each attempt identifies the missing input and creates no request.
- [ ] **CREATE-06 — Cancel confirmation:** Complete a valid form, select Submit request, then Cancel or dismiss the modal. **Expected:** The modal closes, entered data remains, and no request or notification is created.
- [ ] **CREATE-07 — Confirm submission:** Confirm a valid request with two dates. **Expected:** One transaction ID is created, both date rows have status `0`, the success message appears, and P1 receives one new-request notification.
- [ ] **CREATE-08 — Submission error:** Make the API reject an otherwise valid submission. **Expected:** The modal closes, an actionable error appears on the form, entered values remain, and no success navigation occurs.
- [ ] **CREATE-09 — Duplicate action:** Click the final confirmation repeatedly while the save is pending. **Expected:** Only one request transaction is created and the confirmation control is disabled during the save.

## WFH request list

- [ ] **LIST-01 — Employee privacy:** As E1, open `/request`. **Expected:** Only E1's requests appear in My requests; E2's request is absent.
- [ ] **LIST-02 — Admin scope:** As A1, switch between My requests and All requests, then filter by E1's department. **Expected:** Each scope and department selection returns only matching rows.
- [ ] **LIST-03 — Search:** Search by a known transaction ID, name, and purpose, then clear the search. **Expected:** Matching rows appear and the unfiltered list returns after clearing.
- [ ] **LIST-04 — Sort and paginate:** Sort by a displayed column, change rows per page, and move forward and back. **Expected:** Ordering and page boundaries follow the controls without duplicate or missing rows.
- [ ] **LIST-05 — Status display:** Open rows at statuses `0`, `1`, `2`, and cancelled. **Expected:** Badges read For Approval, For Final Approval, Approved, and Cancelled with their corresponding colors.
- [ ] **LIST-06 — Empty and error states:** Search for a nonexistent request, then block the list API and use Retry. **Expected:** An empty state appears for the search; an error and working retry appear for the failed load.

## Approvals

- [ ] **APPROVE-01 — Assigned work only:** Sign in as P1, P2, and an unrelated employee. **Expected:** Each approver sees only eligible assigned requests at the correct stage; the unrelated employee cannot approve E1's request.
- [ ] **APPROVE-02 — First approval preview:** As P1, open R0's approval modal. **Expected:** It describes first approval and shows **After approval: For Final Approval** with the corresponding info badge; no record changes before confirmation.
- [ ] **APPROVE-03 — First approval result:** Confirm R0. **Expected:** Every row in its transaction moves from status `0` to `1` together, the request leaves P1's actionable list, and E1 receives one approval notification.
- [ ] **APPROVE-04 — Final approval preview and result:** As P2, open and confirm R1. **Expected:** The modal previews **After approval: Approved** with the success badge; all transaction rows move from `1` to `2` and E1 receives one notification.
- [ ] **APPROVE-05 — Cancel modal:** Open approval for an eligible request and select Cancel or dismiss the modal. **Expected:** Its status and notification count do not change.
- [ ] **APPROVE-06 — Bulk approval:** Select at least two eligible requests, including first and final stages if available, then confirm. **Expected:** The modal previews each resulting status; the response reports approved and failed items separately and only successful requests advance.
- [ ] **APPROVE-07 — Invalid repeat or stale action:** Retry an already completed, cancelled, or unassigned approval through the API. **Expected:** The API rejects it without changing any transaction row or issuing another notification.
- [ ] **APPROVE-08 — Pagination and selection:** Select eligible rows, change pages, and inspect selection state. **Expected:** The selection reflects the visible intended requests and does not silently approve stale rows from another page.

## Attendance

- [ ] **ATTEND-01 — No approved day:** Open `/attendance` as a user without an approved WFH request for today in Asia/Manila. **Expected:** Time in is unavailable and the page explains why.
- [ ] **ATTEND-02 — Time-in confirmation:** As E1 with an approved date today, open Time in and cancel once, then confirm. **Expected:** Cancel records nothing; confirm records one time-in punch and enables Time out.
- [ ] **ATTEND-03 — Duplicate time in:** Try a second time-in through the UI or API for the same employee and Manila date. **Expected:** No second punch is saved.
- [ ] **ATTEND-04 — Required accomplishments:** Open Time out and leave accomplishments empty or whitespace only. **Expected:** Submission is blocked and no time-out punch is saved.
- [ ] **ATTEND-05 — Complete day:** Submit Time out with accomplishments. **Expected:** One time-out punch is saved, both recorded times appear, and the day is Complete.
- [ ] **ATTEND-06 — Cancellation after time in:** After E1 times in, cancel the supporting request in staging and refresh. **Expected:** E1 can still time out that started day, but cannot start a new day from a cancelled approval.
- [ ] **ATTEND-07 — Manila date boundary:** Test near midnight in Asia/Manila using a controlled staging clock. **Expected:** Eligibility and duplicate checks use the Manila calendar date, regardless of the browser's timezone.

## Attendance logs

- [ ] **LOG-01 — Employee scope:** As E1, open `/attendance/logs`. **Expected:** Only E1's punches appear, with matching date, punch type, time, and accomplishments.
- [ ] **LOG-02 — Admin scope and department:** As A1, switch to all logs and select a department. **Expected:** The list expands and narrows to the selected department; ordinary employees cannot use this scope.
- [ ] **LOG-03 — Search and sorting:** Search for a seeded employee or remark, then sort by date or time. **Expected:** Matching records and ordering are correct.
- [ ] **LOG-04 — Pagination:** Seed more than one page, change page size, and navigate pages. **Expected:** Row counts, page controls, and records agree with the API result.
- [ ] **LOG-05 — Empty and failure states:** Search for no match, then block the logs API. **Expected:** The empty state is distinct from the load error and no other employee's data is shown.

## Gatepass and export

- [ ] **GATE-01 — Weekly eligibility:** As E1 with an approved date in the current Manila week, open `/request/gatepass`. **Expected:** One gatepass contains the approved dates for that week and E1's details.
- [ ] **GATE-02 — Excluded dates:** Seed pending, cancelled, another employee's, and next-week dates. **Expected:** None appears in E1's current weekly gatepass.
- [ ] **GATE-03 — No qualifying date:** Use an employee with no approved date this week. **Expected:** The no-gatepass message appears and download controls are absent.
- [ ] **GATE-04 — Laptop details:** Test one, two, and zero E1 laptop assignments. **Expected:** The correct laptop data appears, the selector changes between multiple laptops, and the zero-laptop state is explicit.
- [ ] **GATE-05 — PDF export:** Download the gatepass as PDF. **Expected:** The file opens and includes the same employee, schedule, signatory, and selected laptop details shown on screen.
- [ ] **GATE-06 — Image export:** Download the gatepass as PNG. **Expected:** The image opens without clipped content and matches the selected laptop and visible form.
- [ ] **GATE-07 — Stale eligibility:** Remove or cancel the qualifying approval before export, then select Download. **Expected:** Export is refused with a refresh message instead of producing an outdated gatepass.

## Laptop assignments

- [ ] **LAPTOP-01 — Access control:** As L1 and U1, open `/laptop-assignment` and call its API. **Expected:** L1 can manage assignments; U1 is denied by both the page and API.
- [ ] **LAPTOP-02 — List and lookup:** Inspect the list, search for a known employee, and open View. **Expected:** Employee identity and saved control number, model, serial number, and OS are correct.
- [ ] **LAPTOP-03 — Add assignment:** Select an existing employee and enter a unique assignment. **Expected:** The new row appears after save and persists after refresh.
- [ ] **LAPTOP-04 — Invalid employee or required data:** Try to save without selecting an employee, then use an employee number absent from the account directory. **Expected:** Validation prevents the save and identifies the problem.
- [ ] **LAPTOP-05 — Edit assignment:** Change a saved model or OS and reload. **Expected:** The intended row changes and other assignments remain unchanged.
- [ ] **LAPTOP-06 — Ambiguous edit:** Create two identical legacy assignment rows in staging and edit one. **Expected:** The API rejects an ambiguous update rather than changing multiple rows.

## Notifications and real-time delivery

- [ ] **NOTICE-01 — New request recipient:** Submit a new E1 request. **Expected:** P1 receives one pending-approval notification; E2 and unrelated users do not receive it.
- [ ] **NOTICE-02 — Approval recipients:** Complete first and final approvals on separate E1 requests. **Expected:** E1 receives a distinct notification for each stage with the correct request ID.
- [ ] **NOTICE-03 — Bell and read state:** Open an unread notification, then mark all remaining notifications read. **Expected:** The unread badge count falls appropriately and read state remains after refresh.
- [ ] **NOTICE-04 — Notification navigation:** Select a new-request notification as P1. **Expected:** It opens the approvals page; selecting an approval-result notification marks it read without exposing another user's data.
- [ ] **NOTICE-05 — Recipient isolation:** As E2, request E1's notifications or try to mark an E1 notification ID read. **Expected:** E1's notification is not returned or modified.
- [ ] **NOTICE-06 — Socket delivery:** Keep E1 and E2 browsers open, trigger an E1 approval, and watch the bell. **Expected:** E1 refreshes promptly; E2 receives no E1 notification event.
- [ ] **NOTICE-07 — Polling fallback:** Disconnect Socket.IO while keeping the API available, trigger an approval, and wait at least 35 seconds. **Expected:** The intended recipient's bell refreshes through polling and shows the saved notification.
- [ ] **NOTICE-08 — Socket authorization:** Connect to Socket.IO with an invalid browser token and post to `/internal/notifications` with an incorrect server secret. **Expected:** Both attempts are rejected and no notification event is emitted.

## User access administration

- [ ] **USER-01 — Access control:** As A1 and U1, open `/access-control/users` and call its API. **Expected:** A1 can inspect users; U1 is denied by the page and API.
- [ ] **USER-02 — Search and pagination:** Find a user by name, employee number, and department; move between pages. **Expected:** Results, counts, and page boundaries match the query.
- [ ] **USER-03 — Explicit roles:** Assign an active role to E1, refresh E1's session, then remove the assignment. **Expected:** Effective roles, permissions, and menu access change according to the saved assignment.
- [ ] **USER-04 — Menu overrides:** Grant an eligible menu to E1, save, then remove it. **Expected:** The override persists and E1's effective menu changes; deselecting a parent also clears unreachable descendants.
- [ ] **USER-05 — Invalid role or menu IDs:** Send a nonexistent role ID through role sync, then a nonexistent or inactive menu ID through override sync. **Expected:** Role sync rejects the invalid ID; override sync reports the ignored ID and grants no menu access.
- [ ] **USER-06 — Other-account isolation:** Change E1's roles or overrides while E2 is signed in separately. **Expected:** E2's effective access remains unchanged.

## Role management

- [ ] **ROLE-01 — Create and edit:** As A1, create a role with name, key, description, and active state; edit it and refresh. **Expected:** The saved values persist.
- [ ] **ROLE-02 — Required and unique fields:** Try blank name/key and duplicate key/name. **Expected:** The role is not saved and a validation or conflict message appears.
- [ ] **ROLE-03 — Default role:** Make one role default, then make another default. **Expected:** Only the newest choice remains default and an unassigned eligible user resolves to it.
- [ ] **ROLE-04 — Role menu assignment:** Assign active item menus to a role, then remove one. **Expected:** The role's menu selection and an assigned user's navigation update after refresh; inactive or non-item menus are not granted.
- [ ] **ROLE-05 — Delete in-use role:** Try to delete a role assigned to a user or targeted by an active rule. **Expected:** Deletion is rejected and assignments remain intact.
- [ ] **ROLE-06 — Delete unused role:** Delete an unassigned role and refresh. **Expected:** It disappears from the active registry and can no longer be newly assigned.

## Menu management

- [ ] **MENU-01 — Create menu types:** Create a header, group, and actionable item with valid fields. **Expected:** Each appears in the registry with the correct type and hierarchy.
- [ ] **MENU-02 — Item validation:** Try an item without a title, with an invalid permission key, and with a path already used by another item. **Expected:** Each invalid or conflicting value is rejected and no duplicate item is created.
- [ ] **MENU-03 — Edit and activate:** Change an item's label, path, permission key, and active state. **Expected:** Changes persist; active permitted items appear in navigation and inactive items do not.
- [ ] **MENU-04 — Link and order:** Move an item to another valid parent and adjust its order. **Expected:** The registry and permitted sidebar reflect the new placement after refresh.
- [ ] **MENU-05 — Invalid hierarchy:** Try to make a menu its own parent or create a parent cycle. **Expected:** The API rejects the change and the existing hierarchy remains intact.
- [ ] **MENU-06 — Delete menu:** Cancel the delete dialog once, then confirm for a disposable menu. **Expected:** Cancel preserves it; confirm removes it from the active registry and navigation.

## Role assignment rules

- [ ] **RULE-01 — Create rule:** As A1, create a rule targeting an active role with a valid employee field, match value, and priority. **Expected:** The rule appears with the saved conditions.
- [ ] **RULE-02 — Matching employee:** Sign in as an employee whose profile matches the new rule. **Expected:** The effective role and permissions reflect the rule when no explicit role is assigned.
- [ ] **RULE-03 — AND and OR conditions:** Create independent rules using AND and OR within a condition group; test matching and nonmatching profiles. **Expected:** A role is assigned only when the configured condition logic matches.
- [ ] **RULE-04 — Priority:** Create two matching rules with different priority values. **Expected:** The lowest-priority-number matching rule determines the automatic role.
- [ ] **RULE-05 — Explicit role precedence:** Give a matching employee an explicit role. **Expected:** The explicit assignment takes precedence over automatic rules.
- [ ] **RULE-06 — Edit and delete:** Change a disposable rule, cancel a delete once, then confirm deletion. **Expected:** Edits persist, cancel preserves the rule, and confirmed deletion removes its effect on the next access refresh.
- [ ] **RULE-07 — Invalid conditions and permissions:** Try a rule with no target role or invalid field/value, then call the rules API as U1. **Expected:** Invalid rules are rejected and U1 cannot manage rules.

## Run log

Copy this row for each failed or blocked case. Keep screenshots or response payloads with the defect record.

| Case ID | Result (Pass, Fail, Blocked) | Actual result and evidence | Defect ID |
| --- | --- | --- | --- |
|  |  |  |  |
