# Granite data model

Granite keeps all data in one SQLite file on the PC:

```
%APPDATA%\Granite\granite.db      (e.g. C:\Users\<you>\AppData\Roaming\Granite\granite.db)
```

The schema is created and upgraded by migrations in `src/main/db/migrations/`. They run automatically every time the app starts.

## Conventions

- **Ids** are text UUIDs, so data from two PCs could be merged later without clashes.
- **Times** are ISO-8601 UTC text (`2026-12-17T11:08:18.000Z`). **Dates** such as due dates are `YYYY-MM-DD`.
- **Archiving** sets `archived_at` instead of deleting, so work can be restored.
- **Foreign keys are enforced.** Deleting a space removes its projects, tasks, statuses and tags.

## How it fits together

```
account (1 row: the business)          roles ──< role_permissions >── permissions
   │ account_holder_user_id              │
   ▼                                     ▼
 users ───────────────────────────── users.role_id
   │ 1:1 user_profiles
   │
clients ──< spaces ──< projects ──< tasks ──< tasks (subtasks)
              │                      │
              ├──< statuses ◄────────┤ status_id
              ├──< tags ──< task_tags┤
              └──< space_members     ├──< task_assignees >── users
                                     └──< task_comments
```

Hierarchy, like ClickUp: **Space** (a client or an internal area) contains **Projects**, which contain **Tasks**, which can have **Subtasks**.

## Tables

### Access control

| Table | Purpose |
|---|---|
| `roles` | Named roles. Five built-in (`is_system = 1`): Owner, Admin, Manager, Member, Guest. Custom roles can be added later. `rank` orders seniority. |
| `permissions` | Catalogue of what can be allowed, e.g. `tasks.create`, `users.manage`. Grouped by `area` for the settings screen. |
| `role_permissions` | Which permissions each role has. |
| `space_members` | Per-space access for private spaces: `view`, `comment`, `edit`, `full`. |

Built-in roles:

| Role | Can do |
|---|---|
| Owner | Everything, including the account holder profile. One per install. |
| Admin | Everything except editing the account holder profile. |
| Manager | Clients, spaces, projects, any task, activity log. Cannot manage users or roles. |
| Member | Create projects and tasks in spaces they belong to, comment. |
| Guest | View spaces they are invited to and comment. |

### Users and profiles

| Table | Purpose |
|---|---|
| `users` | Login identity: `username`, optional `email`, `password_hash` (scrypt, never plain text), `role_id`, `status` (`active` / `disabled`), `must_change_password`, failed-login counter, `last_login_at`. |
| `user_profiles` | **Personal profile**, one per user: name, display name, job title, phone, avatar, time zone, locale, Carbon theme (`white`, `g10`, `g90`, `g100`), bio. |
| `account` | **Account holder profile**: the business that owns this install. Exactly one row. Business and legal name, contact details, address, tax id, currency, logo, and `account_holder_user_id` pointing to the Owner user. |

### Clients and work

| Table | Purpose |
|---|---|
| `clients` | Client companies: contact details, industry, notes, `status` (`lead`, `active`, `paused`, `former`). |
| `spaces` | Top-level containers. `kind` is `internal` or `client` (with `client_id`). Can be private (then only `space_members` see it). |
| `statuses` | Task statuses, customisable per space. `category` (`todo`, `in_progress`, `done`, `closed`) drives behaviour such as marking a task complete and board columns. New spaces get *To do, In progress, In review, Done*. |
| `projects` | Projects inside a space (ClickUp's "lists"). Optional `client_id`, owner, start and due dates, `status` (`planned`, `active`, `on_hold`, `completed`, `cancelled`). |
| `tasks` | Title, description, `status_id`, `priority` (1 Urgent, 2 High, 3 Normal, 4 Low, empty = none), start and due dates, time estimate, `parent_task_id` for subtasks, `sort_order` for drag-and-drop ordering, `completed_at`. |
| `task_assignees` | Many users can be assigned to a task. |
| `tags`, `task_tags` | Per-space labels on tasks. |
| `task_comments` | Comments on tasks. |

### System

| Table | Purpose |
|---|---|
| `activity_log` | Audit trail: who did what to which record, with JSON details. Feeds task history and the admin activity screen. |
| `app_settings` | Key/value app settings (e.g. last backup time). |
| `schema_migrations` | Which migrations have run. Managed automatically. |

## Changing the schema

1. Add a new file in `src/main/db/migrations/`, e.g. `003_time_tracking.js`, exporting `{ version: 3, name, sql }` (and/or an `up(db)` function).
2. Add it to the list in `src/main/db/migrations/index.js`.
3. Never edit a migration that has already shipped; always add a new one. Each migration runs in a transaction, so a failure leaves the database unchanged.
4. Run `npm test`.

## Not in step 1 (planned)

Time tracking, file attachments, custom fields, task dependencies, recurring tasks and saved views are left for later migrations so this first schema stays small.
