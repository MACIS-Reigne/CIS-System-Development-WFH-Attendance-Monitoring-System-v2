# Next.js Starter Kit Full

Monorepo containing:
- `backend`: Laravel 12 API (roles, menus, rules, user access)
- `frontend-js`: Next.js 16 (JavaScript)
- `socket-server`: Socket.IO notification service

See [System Architecture](ARCHITECTURE.md) for the component diagram, data connections, and main workflows.
The same architecture is available as a [standalone HTML page](ARCHITECTURE.html).
See the [System Process Flow](PROCESS_FLOW.md) or its [HTML view](PROCESS_FLOW.html) for the sign-in, request, approval, attendance, gatepass, and notification steps.
See the [ERD](ERD.md) or its [HTML view](ERD.html) for WFH data and access-control relationships.
See [Manual QA Test Cases](MANUAL_TEST_CASES.md) for the module-by-module staging checklist.

## Project Structure

```text
nextjs-starter-kit-full/
|- backend/
|- frontend-js/
|- socket-server/
```

## Prerequisites

- PHP `8.2+`
- Composer `2+`
- Node.js `20+`
- npm `10+`
- SQL Server (or matching DB setup in `backend/.env`)
- Optional: RoadRunner CLI (`rr`) for backend run mode on port `8080`

## Quick Start

1. Setup backend
2. Setup frontend (`frontend-js`)
3. Start backend using either:
- `rr serve` (RoadRunner, port `8080`)
- `php artisan serve` (Laravel dev server, port `8000`)
4. Set frontend `NEXT_PUBLIC_BACKEND_API` to match backend mode
5. Run frontend with `npm run dev`

## 1) Backend Setup

```bash
cd backend
```

Create env file:

- PowerShell
```powershell
Copy-Item .env.example .env
```

- Bash
```bash
cp .env.example .env
```

Update `backend/.env` before migrating:
- `DB_*` main DB connection
- `DB_*_MATEMPLOYEES_READER` and `DB_*_MATGALLERY_READER` if required in your environment
- `MAT_AUTH_*` endpoints/timeouts/TLS settings

Install and initialize:

```bash
composer install
php artisan key:generate
php artisan migrate
npm install
```

Optional seeders:

```bash
php artisan db:seed --class=SystemMenuSeeder
php artisan db:seed --class=SystemRoleDefaultSeeder
```

## 2) Frontend Setup

JavaScript frontend (`frontend-js`) uses:
- `NEXT_PUBLIC_BACKEND_API`
- `NEXT_PUBLIC_SOCKET_URL` for live approval notifications
- `NEXT_PUBLIC_MAT_GALLERY`

```bash
cd frontend-js
npm install
```

Create env:

- PowerShell
```powershell
Copy-Item .env.example .env
```

- Bash
```bash
cp .env.example .env
```

## 3) Run Backend (Pick One Mode)

### Mode A: RoadRunner (`rr serve`) on `http://localhost:4620`

```bash
cd backend
rr serve -c .rr.yaml
```

Notes:
- Ensure `backend/.rr.yaml` has development debug enabled:
  - `http.pool.debug: true`
- This repo already has `debug: true` by default in `.rr.yaml`

Use this frontend env value:

```env
NEXT_PUBLIC_BACKEND_API=http://localhost:4620
```

### Mode B: Laravel server (`php artisan serve`) on `http://127.0.0.1:8000`

```bash
cd backend
php artisan serve
```

Use this frontend env value:

```env
NEXT_PUBLIC_BACKEND_API=http://127.0.0.1:8000
```

## 4) Run Frontend

In a separate terminal:

```bash
cd frontend-js
npm run dev
```

Default URL:
- `http://localhost:4621`

## Live Approval Notifications

Approval notifications are stored in SQL Server and shown in the notification bell. Socket.IO immediately refreshes the requestor's bell after each approval. The bell also refreshes periodically if the Socket.IO server is unavailable.

Attendance time-in and time-out also send a Workflow notification to the registered `fg-team` target after the punch is saved. Configure `WORKFLOW_URL`, `WORKFLOW_API_KEY`, and `WORKFLOW_ATTENDANCE_TARGET=fg-team` in `backend/.env`. The API key stays server-side; the Workflow client must have permission for that target. Each alert includes the recorded Asia/Manila date and time, mentions the employee by employee number, and uses the attendance row ID as its stable source reference. The employee must be active in the notification service's directory for the mention to resolve.

Set the same long random `SOCKET_IO_SECRET` in `backend/.env` and `socket-server/.env`. Set `SOCKET_IO_URL` in the backend to the Socket.IO server's internal URL, and `NEXT_PUBLIC_SOCKET_URL` in the frontend to the browser-reachable URL. Copy `socket-server/.env.example` to `.env`, then set `SOCKET_BACKEND_API` to the Laravel API URL and `SOCKET_FRONTEND_ORIGIN` to the exact frontend origin. Install the Socket.IO service's dependencies with `npm install` in `socket-server`. Keep the secret server-side; it is never a `NEXT_PUBLIC_` variable.

RoadRunner starts and supervises the Socket.IO server through `backend/.rr.yaml` when you run `rr serve -c .rr.yaml` from `backend`. To run Socket.IO without RoadRunner, start it in its own terminal:

```bash
cd socket-server
npm start
```

The default development URLs are Laravel `http://localhost:4620`, Next.js `http://localhost:4621`, and Socket.IO `http://127.0.0.1:4622`. In production, run the Socket.IO process alongside the backend and frontend, and route the browser to its public URL. The server validates each connection's login token with Laravel and sends events only to that requestor's room.

## Authentication Notes

- Frontends store token in local storage key `access_token`
- Callback route: `/auth/verify?token=...`
- On API `401`, frontend redirects to:
  - `NEXT_PUBLIC_MAT_GALLERY`
  - fallback: `NEXT_PUBLIC_MAT_GALLERY_URL`

## Common Commands

### Backend (`backend`)

- `composer setup`
- `composer test`
- `composer format`
- `php artisan migrate`
- `php artisan db:seed`
- `rr serve -c .rr.yaml`
- `php artisan serve`

### Frontend JS (`frontend-js`)

- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run lint`
- `npm run format`
- `npm run format:check`

## Troubleshooting

- Frontend cannot connect to backend:
  - Verify `NEXT_PUBLIC_BACKEND_API` matches backend mode and port (`8080` for `rr`, `8000` for artisan)
  - Confirm backend process is running

- Redirect loops to SSO/login:
  - Token is missing/expired or backend returns `401`
  - Verify `NEXT_PUBLIC_MAT_GALLERY` value

- Backend DB errors:
  - Recheck `backend/.env` SQL Server credentials and host reachability
