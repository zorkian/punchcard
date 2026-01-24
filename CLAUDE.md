# CLAUDE.md

Development guide for Punchcard — a maintenance tracking app built on Cloudflare.

## Quick Reference

```bash
npm run dev          # Local development server
npm run deploy       # Deploy to Cloudflare
npm run db:migrate   # Run D1 migrations
npm run db:seed      # Seed sample data
```

## Architecture

### Cloudflare Services

- **Workers**: API backend (REST endpoints)
- **D1**: SQLite database for all structured data
- **R2**: Object storage for file uploads (receipts, photos)
- **Pages**: Static frontend hosting (or Workers Sites)

### Frontend

React + Vite, deployed to Cloudflare Pages.

### Authentication

Cloudflare Access handles authentication. Workers read the `CF-Access-JWT-Assertion` header to get the authenticated user's email. All family members can see all items — no per-item permissions for MVP. All actions are attributed to the user who performed them.

### API Design

REST API served from Workers:
- `GET/POST /api/items` — list/create items (top-level by default, `?all=true` for flat list)
- `GET/PATCH/DELETE /api/items/:id` — item CRUD
- `GET/POST /api/items/:id/children` — list/create child items
- `GET /api/items/:id/tree` — item with all descendants and their tasks
- `GET/POST /api/items/:id/tasks` — tasks for an item
- `GET/POST /api/tasks/:id/completions` — log completions
- `POST /api/tasks/:id/completions/:cid/files` — upload files
- `GET/POST /api/items/:id/readings` — meter readings

## Data Model

### Core Entities

```
┌─────────────┐       ┌─────────────┐       ┌─────────────────┐
│   items     │──────<│   tasks     │──────<│  completions    │
└─────────────┘       └─────────────┘       └─────────────────┘
      │                     │                       │
      v                     v                       v
┌─────────────┐       ┌─────────────┐       ┌─────────────────┐
│item_metadata│       │task_metadata│       │completion_files │
└─────────────┘       └─────────────┘       └─────────────────┘
      │
      v
┌─────────────┐
│  readings   │
└─────────────┘
```

### Table Definitions

**items** — Things to maintain (car, house, airplane, or components thereof)
- `id` (text, primary key, ULID)
- `parent_id` (text, nullable, foreign key → items) — for nesting components under a parent
- `name` (text, required) — "N123AB" or "IO-540 Engine"
- `category` (text) — "aircraft", "engine", "prop", "vehicle", "property", "equipment"
- `description` (text)
- `created_by` (text) — user email
- `created_at`, `updated_at` (timestamps)

**item_metadata** — Flexible key/value on items
- `item_id` (foreign key)
- `key` (text) — "vin", "license_plate", "year"
- `value` (text)

**readings** — Meter/interval readings for items
- `id` (text, primary key, ULID)
- `item_id` (foreign key)
- `meter_type` (text) — "hours", "miles", "kilometers"
- `value` (numeric)
- `recorded_at` (timestamp)
- `recorded_by` (text) — user email
- `notes` (text)

**tasks** — Recurring maintenance tasks
- `id` (text, primary key, ULID)
- `item_id` (foreign key)
- `name` (text, required) — "Oil Change"
- `description` (text)
- `interval_type` (text) — "once", "calendar", "days", "usage", "calendar_or_usage", "days_or_usage"
- `interval_months` (integer, nullable) — 12 for annual, 24 for transponder/pitot-static
- `interval_days` (integer, nullable) — 90 for "every 90 days"
- `interval_usage_value` (numeric, nullable) — 100 for "every 100 hours"
- `interval_usage_unit` (text, nullable) — "hours", "miles", "landings", "cycles"
- `created_by` (text) — user email
- `created_at`, `updated_at` (timestamps)

**task_metadata** — Flexible key/value on tasks
- `task_id` (foreign key)
- `key` (text) — "part_number", "cost_estimate"
- `value` (text)

**completions** — Individual task completion logs
- `id` (text, primary key, ULID)
- `task_id` (foreign key)
- `completed_at` (timestamp)
- `notes` (text)
- `meter_reading` (numeric, nullable) — reading at completion
- `meter_type` (text, nullable) — matches item's meter type
- `completed_by` (text) — user identifier
- `created_at` (timestamp)

**completion_files** — Files attached to completions
- `id` (text, primary key, ULID)
- `completion_id` (foreign key)
- `filename` (text)
- `content_type` (text)
- `r2_key` (text) — R2 object key
- `size_bytes` (integer)
- `uploaded_by` (text) — user email
- `created_at` (timestamp)

**users** — Family group members (auto-created on first action)
- `id` (text, primary key, ULID)
- `email` (text, unique) — from CF Access JWT
- `name` (text) — user can set display name
- `created_at` (timestamp)

## Product Requirements

### MVP Features

1. **Items**
   - Create/edit/delete items
   - Assign category (vehicle, property, equipment)
   - Add custom metadata fields
   - Track one or more meter types per item

2. **Tasks**
   - Create recurring tasks attached to items
   - Configure interval: time-based, usage-based, or both
   - Add custom metadata fields
   - View task status (overdue, upcoming, OK)

3. **Completions**
   - Log task completion with timestamp
   - Add notes to completion
   - Upload file attachments (stored in R2)
   - Optionally record meter reading at completion
   - View completion history per task

4. **Readings**
   - Log meter readings independently of completions
   - View reading history per item
   - Reading used to calculate usage-based intervals

5. **Dashboard**
   - Overview of all items
   - List of upcoming/overdue tasks
   - Quick-complete actions

### Future Features (Post-MVP)

- Email/push reminders for upcoming tasks
- Recurring cost tracking and reports
- Per-item permissions (currently everyone sees everything)
- Task templates (pre-built maintenance schedules)
- Mobile app (or PWA)
- Import/export data

## Task Status Calculation

A task's status depends on its interval type:

**One-time**: No recurrence — complete once and it's done (e.g., one-time ADs, modifications)

**Calendar-based** (aviation style): Due at end of month, N months after completion
- Completed May 15, 2024 with `interval_months=12` → Due by May 31, 2025
- Completed Jan 1, 2024 with `interval_months=24` → Due by Jan 31, 2026

```typescript
function getCalendarDueDate(completedAt: Date, months: number): Date {
  const due = new Date(completedAt);
  due.setMonth(due.getMonth() + months + 1); // Move to next month
  due.setDate(0); // Back to last day of target month
  return due;
}
```

**Days-based**: Simple addition — `last_completion.completed_at` + `interval_days`

**Usage-based**: Compare `last_completion.meter_reading` + `interval_usage_value` to latest reading

**Combined intervals** (calendar_or_usage, days_or_usage): Whichever threshold is crossed first

Status values:
- `overdue` — past due date/usage
- `due_soon` — within 30 days or 10% of usage interval
- `ok` — not yet due

### Aviation Examples

| Task | interval_type | interval_months | interval_usage_value | interval_usage_unit |
|------|---------------|-----------------|---------------------|---------------------|
| Annual Inspection | calendar | 12 | — | — |
| Transponder Check | calendar | 24 | — | — |
| Pitot-Static Check | calendar | 24 | — | — |
| ELT Battery | calendar | 12 | — | — |
| 100-Hour Inspection | usage | — | 100 | hours |
| Oil Change | calendar_or_usage | 6 | 50 | hours |
| Prop Overhaul | usage | — | 2000 | hours |
| Landing Gear Overhaul | usage | — | 5000 | cycles |
| AD 2024-01-05 (one-time) | once | — | — | — |
| Recurring AD 2023-15-02 | usage | — | 500 | hours |

### Item Hierarchy

Items can be nested using `parent_id` to group components under a parent asset:

```
N123AB (aircraft)           ← parent item
├── Airframe                ← child item (parent_id = N123AB's id)
├── IO-540 Engine           ← child item
└── Hartzell Prop           ← child item
```

Each component has its own:
- Tasks and completions
- Meter readings (engine hours vs airframe hours vs prop hours)
- Metadata (serial numbers, part numbers, TBO values)

Dashboard can show "all tasks due for N123AB" by aggregating the parent and all children.

### Component Time Tracking

Track different components using multiple meter types on readings:
- `tach` — tachometer time
- `hobbs` — hobbs time
- `airframe` — total airframe hours
- `engine_smoh` — hours since major overhaul
- `prop` — prop hours
- Custom types as needed

Alternatively, major components (engines, props) can be created as separate items with their own task schedules.

## File Upload Flow

1. Client requests presigned upload URL: `POST /api/upload-url`
2. Worker generates R2 presigned URL, returns it
3. Client uploads directly to R2
4. Client confirms upload: `POST /api/tasks/:id/completions/:cid/files`
5. Worker records file metadata in D1

## Development Notes

- Use ULIDs for all primary keys (sortable, URL-safe)
- Store all timestamps in UTC as ISO 8601 strings
- R2 keys: `files/{item_id}/{completion_id}/{file_id}/{filename}`
- Mobile-first responsive design
- All mutating actions record the acting user's email

## Authentication with Cloudflare Access

Cloudflare Access sits in front of the app and handles login. The Worker receives a JWT in the `CF-Access-JWT-Assertion` header containing the user's identity.

```typescript
// Extract user email from CF Access JWT
function getUserEmail(request: Request): string | null {
  const jwt = request.headers.get('CF-Access-JWT-Assertion');
  if (!jwt) return null;

  // JWT payload is base64url encoded (second segment)
  const payload = JSON.parse(atob(jwt.split('.')[1]));
  return payload.email;
}
```

For local development, we'll mock this header or use a dev bypass.

## Environment Setup

Required Cloudflare resources:
- D1 database: `punchcard-db`
- R2 bucket: `punchcard-files`
- Workers KV namespace (optional): `punchcard-cache`

wrangler.toml bindings:
```toml
[[d1_databases]]
binding = "DB"
database_name = "punchcard-db"
database_id = "<your-database-id>"

[[r2_buckets]]
binding = "FILES"
bucket_name = "punchcard-files"
```
