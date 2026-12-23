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
clients ──< spaces ──< folders ──< projects ──< tasks ──< tasks (subtasks)
              │   └───────(folderless)──┘          │
              ├──< statuses ◄──────────────────────┤ status_id
              ├──< tags ──< task_tags──────────────┤
              ├──< docs (nested pages)             ├──< task_assignees, task_watchers >── users
              └──< space_members                   ├──< task_comments (threaded) ──< attachments, mentions
                                                   ├──< checklists ──< checklist_items
                                                   ├──< task_custom_values >── custom_fields
                                                   ├──< task_dependencies (blocks / waiting on)
                                                   ├──< time_entries
                                                   └── task_recurrences
```

Hierarchy, like ClickUp: **Space** (a client or an internal area) > **Folder** (optional) > **Project** (ClickUp's "List") > **Task** > **Subtask**. A project can sit in a folder or directly in its space.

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
| `account` | **Account holder profile**: the business that owns this install. Exactly one row. Business and legal name, contact details, address, tax id, currency, logo, and `account_holder_user_id` pointing to the Owner user. Invoice defaults (migration 010): `invoice_terms_days`, `invoice_tax_rate`, `payment_details`. |

### Clients and work

| Table | Purpose |
|---|---|
| `clients` | Client companies: general email and phone, website, industry, notes, `status` (`lead`, `active`, `paused`, `former`), `archived_at`. Billing details (migration 010): name, email, address, tax id, `currency` (empty = the account's) and `hourly_rate`. |
| `client_contacts` | People at a client (migration 009): name, job title, email, phone, notes. At most one per client is the main contact (`is_primary`). Deleted with the client. |
| `invoices` | Migration 010. `status` (`draft`, `issued`, `paid`, `void`), unique `number` given when issued, `currency`, dates, `tax_rate` in hundredths of a percent, `parties` (JSON copy of both addresses from when it was issued). A client with invoices cannot be deleted. |
| `invoice_lines` | Lines of an invoice: `quantity` in hundredths of an hour or item, `unit_price` and `amount` in minor units (cents) of the invoice's currency. Deleted with the invoice. |
| `spaces` | Top-level containers. `kind` is `internal` or `client` (with `client_id`). Can be private (then only `space_members` see it). |
| `folders` | Optional groups of projects inside a space (e.g. "Campaigns", "Retainers"). Deleting a folder deletes its projects, as in ClickUp; move projects out first to keep them. A trigger makes sure a project's folder is in the same space. |
| `statuses` | Task statuses, customisable per space. `category` (`todo`, `in_progress`, `done`, `closed`) drives behaviour such as marking a task complete and board columns. New spaces get *To do, In progress, In review, Done*. |
| `projects` | Projects inside a space, optionally in a `folder_id` (ClickUp's "Lists"). Optional `client_id`, owner, start and due dates, `status` (`planned`, `active`, `on_hold`, `completed`, `cancelled`). A project's client is its own `client_id`, or else its space's. |
| `tasks` | Title, description, `status_id`, `priority` (1 Urgent, 2 High, 3 Normal, 4 Low, empty = none), start and due dates, time estimate, `parent_task_id` for subtasks, `sort_order` for drag-and-drop ordering, `completed_at`. |
| `task_assignees` | Many users can be assigned to a task. |
| `tags`, `task_tags` | Per-space labels on tasks. |
| `task_comments` | Comments on tasks. `parent_comment_id` for replies, `resolved_at` to resolve. |

### System

| Table | Purpose |
|---|---|
| `activity_log` | Audit trail: who did what to which record, with JSON details. Feeds task history and the admin activity screen. |
| `app_settings` | Key/value app settings (e.g. last backup time). |
| `schema_migrations` | Which migrations have run. Managed automatically. |

### Step 3 features (migration 004)

Several of these can live at a space, folder or project level, as in ClickUp. Those tables have `space_id`, `folder_id` and `project_id` columns with a check that at most one is set; none set means everywhere (or, for views, a personal view).

| # | Feature | Tables |
|---|---|---|
| 1, 11 | Views (list, board, calendar, Gantt, table) and saved views | `views`: type plus JSON `config` for filters, sorting, grouping and columns. Can be private, pinned or the default. |
| 2 | Custom fields | `custom_fields` (text, long text, number, money, date, checkbox, dropdown, labels, email, phone, URL, rating, progress, user), `custom_field_options` for dropdown and label choices, `task_custom_values` (one value per task per field). |
| 3 | Task details | `checklists` and `checklist_items` (nestable, assignable), `attachments` (on a task, comment or doc; files copied into the app data folder), `mentions` (@mentions), `task_watchers`. Dates, multiple assignees, tags and comments were already in 001. |
| 4 | Dependencies | `task_dependencies`: one row means *A blocks B* (so B is waiting on A); `relates_to` links without blocking. A task cannot depend on itself. |
| 5 | Time tracking and estimates | `time_entries` (start, end, duration, billable, note, and `invoice_line_id` for the invoice line that bills it; `task_id` is empty for time without a task). Only one running timer per user. Estimates use `tasks.time_estimate_minutes`. See *Time tracking (migration 011)* below. |
| 6 | Recurring tasks and templates | `task_recurrences` (RFC 5545 rule such as `FREQ=WEEKLY;BYDAY=MO`, repeat on schedule or on completion), `templates` (JSON snapshot of a task, project, folder, space, doc or checklist). |
| 7 | Docs and wiki pages | `docs`: belong to a space (optionally a folder or project), nest via `parent_doc_id`, markdown content. |
| 8 | Goals | `goal_folders`, `goals`, `goal_targets` (number, currency, true/false, or tasks), `goal_target_tasks` for task-based targets. |
| 9 | Dashboards | `dashboards` and `dashboard_widgets` (bar, line, pie, number, task list, workload, time tracked, time report, goal progress, text) with grid position and JSON config. |
| 10 | Automations | `automations`: trigger type (e.g. `status_changed`), JSON trigger config, conditions and actions (e.g. assign to a user). `automation_runs` logs each run. |
| 11 | Search and My Work | `search_index`: SQLite full-text index over task titles and descriptions, docs and comments, kept up to date by triggers. `user_favorites` for pinned items. My Work is built from assignments, due dates, mentions and notifications. |
| 12 | Notifications and reminders | `notifications` (inbox: read, cleared, snoozed), `notification_preferences` (per type, with optional Windows toast), `reminders` (optional task link, optional repeat rule). |
| 13 | CSV import/export | `data_transfers`: history of each import or export, with the column mapping, row counts and errors. |

### Time tracking (migration 011)

| Table | Purpose |
|---|---|
| `time_labels`, `time_entry_labels` | Labels for time entries, shared by the workspace and separate from task `tags`. |
| `deleted_time_entries` | Deleted entries as JSON, restorable for 30 days. |
| `task_estimates` | An assignee's own estimate on a task. Without rows, the task's estimate is split evenly. |
| `user_capacity`, `days_off` | Planned minutes for Monday to Sunday per person (JSON), and days with no capacity for everyone. |
| `timesheets`, `timesheet_comments` | One row per person and submitted week: `pending`, `changes`, `approved` or `withdrawn`, the reviewer, and comments. A week without a row has not been submitted. |
| `timesheet_submitters`, `timesheet_approvers`, `timesheet_reminders` | Who is reminded to submit, who approves them, and which reminders were sent. |

`spaces` gained `billable_default` (empty = the workspace's setting) and `time_tracking` (0 = off). Workspace settings are in `app_settings`. The new permission `time.manage` (Owner, Admin) covers time settings, everyone's capacity, approving any timesheet and changing submitted time.

New permissions for these (folders, custom fields, shared views, docs, templates, time tracking, goals, dashboards, automations, import, export) are granted to the built-in roles: Owner and Admin get all, Manager gets most, Member can share views, write docs and track time, Guest gets none.

## Changing the schema

1. Add a new file in `src/main/db/migrations/`, e.g. `005_something.js`, exporting `{ version: 5, name, sql }` (and/or an `up(db)` function).
2. Add it to the list in `src/main/db/migrations/index.js`.
3. Never edit a migration that has already shipped; always add a new one. Each migration runs in a transaction, so a failure leaves the database unchanged.
4. Run `npm test`.

## Later (once online)

Real-time multi-user sync, chat, email and integrations will need their own migrations when that work starts.
