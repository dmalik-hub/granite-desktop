# Granite

Granite is an offline Windows desktop app for organising internal and client marketing projects: spaces, folders, projects and tasks, with users, roles and profiles. All data stays in a local database on your PC. The interface is built with the [IBM Carbon Design System](https://carbondesignsystem.com/).

![Granite list view](docs/list-view.png)

> **Status (0.5.0):** step 3 is complete. Granite has the app shell, local sign-in, the Windows installer and in-app updates, folders, projects, tasks and subtasks, list, board, calendar and timeline views, task details, comments with @mentions, checklists, attachments, dependencies, custom fields, repeating tasks, templates, time tracking, timesheets, goals and dashboards, docs, automations, search, filters and saved views, the Inbox with reminders, and CSV import and export.

## Install on Windows (no PowerShell needed)

1. Open the [Releases page](https://github.com/dmalik-hub/granite-desktop/releases/latest) and download **Granite-Setup-&lt;version&gt;.exe**.
2. Double-click it. Granite isn't code-signed yet, so Windows SmartScreen may say *"Windows protected your PC"*: click **More info**, then **Run anyway**.
3. If asked who to install for, keep **Only for me**. Then pick the install folder (for example `D:\Softwares\GRANITE`) and click **Install**.
4. Granite starts when setup finishes. After that, open it from the **Granite** shortcut on your desktop or in the Start menu.

Your data stays in `%APPDATA%\Granite` (see below), so installing, updating or uninstalling Granite never deletes it.

### Updating

Use **Help > Update app**. Granite checks GitHub for a newer version, downloads the whole installer (a panel in the bottom-right corner shows MB downloaded, speed in MB/s, time left and a **Cancel** button; the taskbar icon shows progress too), then asks to **Restart now**. It installs into the same folder and opens again. If you pick **Later**, the update installs the next time you close Granite. Checking for updates is the only time Granite goes online. Update messages are saved to `%APPDATA%\Granite\logs\updater.log`. You can also install a newer version by running its Setup .exe from the releases page: it installs over the old one and keeps your data.

### Uninstalling

**Settings > Apps > Installed apps > Granite > Uninstall**. This removes the program but keeps your data in `%APPDATA%\Granite`.

## Releasing a new version

Everything happens on GitHub; nothing needs to be built on your PC.

1. Merge the changes you want into `main`.
2. Open the repository's **Actions** tab, pick **Build and release Granite**, click **Run workflow**, type the new version (for example `0.2.0`, higher than the last one) and click the green **Run workflow** button.
3. About 10 minutes later a new release **Granite 0.2.0** appears on the Releases page with the installer. Every installed copy now finds it through **Help > Update app**.

(Pushing a tag such as `v0.2.0` does the same.) Every pull request also builds the installer: open the PR's **Checks** tab, then the **Build and release Granite** run, and download it under **Artifacts** to try the change before merging.

## Run from source (for development)

### 1. Install the tools (one time)

- **Node.js 24 LTS** (22.13 or newer also works): download the Windows installer from [nodejs.org](https://nodejs.org/) and keep the default options.
- **Git**: from [git-scm.com](https://git-scm.com/download/win).

No Python, Visual Studio or C++ build tools are needed. Granite uses the SQLite engine built into Node.js and Electron (`node:sqlite`), so there is nothing native to compile.

### 2. Get the code

Open **PowerShell** or **Command Prompt** and run:

```powershell
git clone https://github.com/dmalik-hub/granite-desktop.git
cd granite-desktop
npm install
```

### 3. Start the app

```powershell
npm start
```

A Granite window opens. (`npm install` and `npm start` download the Electron runtime, about 100 MB, if it isn't there yet, so the first run takes a minute. If npm says it skipped install scripts for some packages, that's fine: Granite fetches Electron itself and doesn't need the others.)

**First run:** you see **Set up Granite**. Enter your business name (this becomes the workspace name), your name, a username and a password of at least 8 characters, then click **Create workspace**. This creates the account holder profile and you as the **Owner**, and signs you in.

![First-run setup](docs/first-run-setup.png)

**Every run after that:** you see **Sign in**. Use your username (or email, if you gave one) and password.

### 4. Try it out

- **Create a space:** click **+** next to **Spaces** in the sidebar, or use **File > New space** (Ctrl+Shift+N). Pick Internal or Client. The space appears in the tree and opens.
- **Move around:** the sidebar links (Home, Inbox, Replies, Assigned comments, My Tasks, Docs, Dashboards, Goals, Timesheets) open placeholder pages. The header icons open Search, Notifications, Help and your Profile.
- **Menu bar:** File, Edit, View, Help and About. **View** has shortcuts (Ctrl+1 Home, Ctrl+2 Inbox, Ctrl+3 My Tasks, Ctrl+4 Dashboards, Ctrl+K Search). **Help > Update app** installs the latest release (in the installed app; when run from source it points you to the Releases page). **About > About Granite** shows the version and where your data is stored.
- **Sign out:** **File > Sign out**, or the button on your Profile page.

### Working with tasks (0.2.0)

- **Folders and projects:** right-click a space, folder or project in the sidebar tree for **New folder**, **New project**, **New task**, **Rename** and **Delete**. The same actions are in the **⋮** menu at the top right of each page. Deleting a folder deletes the projects and tasks inside it.
- **List view:** tasks grouped by status. Click **Add task** at the bottom of a group to type a task straight in (Enter saves, Escape cancels). The chevron next to a task shows its subtasks. The **⋮** at the end of a row moves the task to another status, adds a subtask, renames or deletes it.
- **Board view:** one column per status. Drag a card to another column, or between cards, to change its status and order.
- **Filter:** the box above the views filters by task name or tag.
- **Task details:** click a task's name. Change the status, priority, start and due dates, assignees (several people) and tags on the right. On the left: description, subtasks, checklists, attachments (files are copied into Granite's data folder), comments and the task's activity.
- **@mentions:** type `@` in a comment and pick a person (arrow keys and Enter, or click). They get a notification, which shows as the Inbox count. Ctrl+Enter sends the comment.

| Board | Task details |
| --- | --- |
| ![Board view](docs/board-view.png) | ![Task details](docs/task-details.png) |

### Planning (0.3.0)

- **Calendar view:** tasks on their due date, by month or week. Drag a task to another day to move it (a task with a start date keeps its length). **+** on a day adds a task due that day. Tasks without dates wait in **Unscheduled**; drag one onto a day to schedule it, or drag a task back to clear its dates.
- **Timeline view:** a Gantt chart with one bar per task from its start to its due date. Drag a bar to move it, or drag either end to change the dates. With the keyboard, focus a bar and use Left/Right (Shift+Left/Right changes the due date). Click an empty row to schedule an undated task on that day. Arrows show tasks waiting on other tasks; a red dashed arrow means a task is planned to start before the task it waits on is due.
- **Dependencies:** on a task, **Add dependency**, then pick whether this task is *waiting on*, *blocking* or just *linked to* another task in the space. Loops are refused. When the last task something waits on is done, the people on the waiting task get a notification. A lock icon in the list shows how many unfinished tasks a task waits on.
- **Custom fields:** **⋮ > Custom fields…** on a space, folder or project. Fields set on a space apply to every folder and project in it (a whole-workspace option is there for admins). Types: short and long text, number, money (with currency), date, checkbox, dropdown, labels, email, phone, website, rating, progress and people. Values are edited on the task page and shown as columns in the list view.
- **Repeating tasks:** **Repeat** on a task's details panel (or **⋮ > Repeat…**). Every n days, weeks (optionally on chosen weekdays), months or years; counted from the due date or from the day it is done; create a new copy or reopen the same task; stop never, after a date or after a number of times. The next copy keeps the assignees, tags, checklists (unticked), custom field values and subtasks.
- **Templates:** **⋮ > Save as template…** on a task or project. Pick the template under **Start from** when creating a task or project. **File > Templates** lists them to rename or delete.

| Calendar | Timeline |
| --- | --- |
| ![Calendar view](docs/calendar-view.png) | ![Timeline view](docs/timeline-view.png) |

### Time, goals and dashboards (0.4.0)

- **Time tracking:** the **Time** panel on a task has the time estimate (type it like `2h 30m`, `90m`, `1.5h` or `1:30`), **Start timer** and **Add time**. One timer runs at a time; starting another stops the first. While it runs, the header shows the elapsed time, a clock button that opens the task and a stop button. Entries can be marked billable, edited or deleted. Tracked time shows against the estimate.
- **Timesheets:** a week per person, with a row per task and a column per day, totals and the billable share. Use the arrows to change week. Managers (anyone with *view all time*) can pick another person.
- **Goals:** a goal has dates and targets. A target is a number, an amount of money, done or not done, or a set of tasks (reached when every linked task is done). Progress is the average of the targets; the tag shows *On track*, *At risk* (behind the time elapsed), *Past due* or *Complete*.
- **Dashboards:** the first visit makes an **Agency overview** dashboard like the approved mockup: open, overdue and completed tasks and time tracked (each compared with the period before), tasks by status, billable and non-billable hours over the last 14 days, workload against a 40 hour week (from estimates of open tasks this week, split between assignees; red means over capacity), overdue tasks, goals and recent activity. Pick the period and space at the top. **Add widget** adds another; each widget's **⋮** moves or removes it; the page **⋮** makes, renames or deletes dashboards. Charts use [Carbon Charts](https://charts.carbondesignsystem.com/).

| Dashboard | Timesheet |
| --- | --- |
| ![Dashboard](docs/dashboard.png) | ![Timesheet](docs/timesheet.png) |

### Start again from scratch

Close Granite, then delete the database (this removes all your Granite data):

```powershell
Remove-Item "$env:APPDATA\Granite\granite.db*"
```

The next start shows **Set up Granite** again.

### Updating your copy

```powershell
git pull
npm install
npm start
```

## Commands

| Command | What it does |
|---|---|
| `npm start` | Builds the app and opens it. |
| `npm run dev` | Opens the app with live reload while you edit code. |
| `npm run build` | Builds the app into `out/`. |
| `npm test` | Runs the database, sign-in and sidebar tests. |
| `npm run dist` | Builds the Windows installer into `release/` (on Windows; GitHub Actions does this for releases). |

## Where your data lives

```
%APPDATA%\Granite\granite.db
```

Files attached to tasks are copied to `%APPDATA%\Granite\attachments\`.

Paste `%APPDATA%\Granite` into File Explorer's address bar to open the folder. Deleting `granite.db` resets the app to empty (do this only if you mean to). The database is created and upgraded automatically on start-up.

### Time tracking (0.5.12)

- **Timers:** start one from the header clock (Ctrl+T), a task page, a list row, a board card or a right-click on a task, with or without a task. Description, labels and billable can be set while it runs.
- **Manual time:** a duration, or a start and end time, on any date. Managers and above can add time for others. Deleted entries can be restored for 30 days.
- **Estimates:** per task and per assignee, with subtasks added up, and a *Time tracked* filter.
- **Timesheets:** weekly by task or by entry, with capacity and days off, and everyone's week in **All timesheets**.
- **Approvals:** submit a week, which locks its time; approvers approve it or request changes, one at a time or several at once. Deadlines and reminders are in **Settings > Time tracking**.
- **Time report:** by person, space, folder, project, task, label or day, with CSV export and a dashboard widget.
- **Defaults:** billable by default per workspace or space; time tracking can be turned off per space.

### Invoices (0.5.11)

- **Invoices:** under **Clients** in the side panel. Shows billable time not invoiced yet and its value per client, and every invoice with its status. Each client's page lists its own.
- **From tracked time:** pick the period, one line per task or per project, and the hourly rate. An entry can be on one invoice only, and can't be edited while it is. Fixed-price lines and discounts can be added.
- **Steps:** draft, issued (gets its number; lines, names and addresses are fixed), paid or void. Voiding, or deleting a draft, frees the time.
- **Billing details:** address, tax ID, currency and hourly rate on each client; currency, days to pay, tax rate and payment details in **Settings > Account**.
- **Access:** Owner, Admin and Manager (*invoices.manage*). Members see billing addresses but no rates or invoices.

### Client progress reports (0.5.10)

- **Progress report:** on a client's page. Pick the period, the projects and whether to show tracked time. It shows totals, overall progress and each project's tasks (done in the period, plus all open ones). It never includes people, priorities, comments, descriptions or estimates.
- **Export to PDF:** saves the report on A4, or on US Letter where that is the Windows region's standard paper. Needs the *Export data* permission (Owner, Admin and Manager).

### Clients and contacts (0.5.9)

- **Clients:** the **Clients** icon on the rail (Ctrl+6) lists the companies you work for, with status, industry, main contact, projects and open tasks. Each client has a page with its details, any number of contacts, and its linked spaces and projects.
- **Linking work:** **Link work** on a client's page, **Client** in a space or project's menu, or the client picker when creating a client space. Projects use their space's client unless they have their own.
- **Access:** Owner, Admin and Manager can change clients, Members can see them, Guests cannot. Project and task counts include only spaces the person can open.

### Docs, inbox, automations, search and CSV (0.5.0)

- **Inbox:** assignments, @mentions, comments on your tasks, status changes, due today and overdue notices, reminders and automation messages. **New**, **Unread** and **Cleared** tabs; each item can be marked read or unread, cleared or restored. Windows also shows a notification; clicking it opens the task. **Replies** lists comments by others on tasks you created, are assigned to or commented on. **Assigned comments** lists comments that @mention you until you mark them done.
- **My Tasks:** everything assigned to you, grouped into Overdue, Today, Later this week, Later, No due date and Done in the last 7 days, plus your **reminders**. Set a reminder from **New reminder** or from a task's **⋮ > Remind me…**.
- **Docs:** wiki pages inside a space, with sub-pages. Write in Markdown (headings, bold, italic, lists, `- [ ]` checklists, quotes, code, links); the page saves as you type. **Write**, **Side by side** and **Preview** modes. Private docs are only visible to you.
- **Automations:** on a space, folder or project, **⋮ > Automations…**. *When* a task is created, its status or priority changes, someone is assigned, a comment is added, all subtasks are done, the due date arrives or it becomes overdue, *then* change the status or priority, assign or unassign, add a tag, post a comment, notify people or set the due date. Rules on a space also apply to its folders and projects. Rules that keep starting each other stop after 3 rounds.
- **Search:** type in the sidebar search (Ctrl+K) and press Enter. Finds tasks, docs, comments, spaces, folders, projects and people; words match from their start.
- **Filters and saved views:** under the view tabs, filter by status, assignee, priority and due date, or hide done tasks. **Save view** keeps the filters and the layout; managers can share a view with everyone.
- **CSV:** **File > Export all tasks to CSV…** and **Export time entries to CSV…**, or **⋮ > Export tasks to CSV…** on a space, folder or project. **⋮ > Import tasks from CSV…** on a project: pick the file, match its columns to task fields and import. Files open in Excel.

| Inbox | Docs |
| --- | --- |
| ![Inbox](docs/inbox.png) | ![Doc page](docs/doc-page.png) |
| ![My Tasks](docs/my-tasks.png) | ![Automations](docs/automations.png) |

## Project layout

```
src/
  main/            Electron main process
    index.js       Window and app start-up
    menu.js        Native menu bar (File, Edit, View, Help, About)
    updater.js     Help > Update app (electron-updater + GitHub Releases)
    ipc.js         Handlers the UI calls; keeps the signed-in user
    attachments.js Copies attached files into the data folder
    services/      Sign-in, password hashing, sidebar data, spaces,
                   work.js (folders, projects, tasks, comments, checklists),
                   planning.js (dependencies, custom fields, repeats, templates),
                   recurrence.js (repeat rules and date maths),
                   tracking.js (time, timesheets, goals, dashboards),
                   inbox.js (notifications, reminders, My Tasks),
                   docs.js, automations.js, search.js (search, saved
                   views), transfer.js (CSV import and export)
    db/
      migrations/  Numbered schema migrations
      migrate.js   Migration runner
      index.js     Opens the database
  preload/         Safe bridge between the UI and the main process
  renderer/        React + Carbon user interface
    src/auth/      First-run setup and sign-in screens
    src/shell/     Header, sidebar, Spaces tree, create-space dialog
    src/pages/     Home, Profile, Templates, Dashboards, Goals,
                   Timesheets, Inbox, Replies, Assigned comments,
                   My Tasks, Docs, Search and placeholder pages
    src/work/      Space/folder/project page (list, board, calendar and
                   timeline views), task page, checklists, comments,
                   attachments, dependencies, custom fields, repeat,
                   time tracking, dialogs
build/icon.ico     App and installer icon (from the brand pack)
build/icon.png     1024 px app icon
assets/brand/      The Granite logo pack (logo, favicon, app icons).
                   Use these files as they are: do not recolour,
                   stretch or redraw the logo.
electron-builder.yml  Windows installer settings
.github/workflows/release.yml  Builds the installer and publishes releases
docs/schema.md     Data model
test/              Tests (node:test)
```

## Tech stack

- [Electron](https://www.electronjs.org/) desktop shell, built with [electron-vite](https://electron-vite.org/)
- [electron-builder](https://www.electron.build/) for the Windows installer (NSIS) and [electron-updater](https://www.electron.build/auto-update) for Help > Update app
- [React](https://react.dev/) and [Carbon](https://github.com/carbon-design-system/carbon) (`@carbon/react`, `@carbon/icons-react`, `@carbon/charts-react`)
- [SQLite](https://sqlite.org/) through Node's built-in [`node:sqlite`](https://nodejs.org/api/sqlite.html) (wrapped in `src/main/db/sqlite.js`)

Carbon's packages send anonymous IBM usage telemetry when they are installed. Set `IBM_TELEMETRY_DISABLED=true` before `npm install` to turn it off (the release workflow does). The app itself sends nothing.

The UI runs with `contextIsolation` and `sandbox` on; it can only reach data through the functions in `src/preload/index.js`.

## Accounts and security

- Passwords are hashed with **scrypt** (Node's built-in `crypto`, random salt per password) and never stored or logged in plain text.
- Who is signed in is kept in the main process, not the UI. Every data request checks it, and actions check the user's role permissions (for example, only roles with `spaces.create` see the **+** button and can create spaces).
- A wrong password gives the same message whether or not the username exists, and failed attempts are counted on the user record.

See [docs/schema.md](docs/schema.md) for the data model.
