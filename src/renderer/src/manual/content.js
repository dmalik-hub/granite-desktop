// The Granite manual: every topic shown under Help > Granite manual (F1).
// Written in US English. Keep it in step with the app: when a feature ships
// or changes, update its topic in the same release.
//
// Each topic: { id, title, summary, sections: [{ id, title, body, image? }] }.
// body is Markdown (see shell/Markdown.jsx): paragraphs, - and 1. lists,
// **bold** and `code`. image is a key of SHOTS (assets/manual/*.png).

import signIn from '../assets/manual/sign-in.png';
import home from '../assets/manual/home.png';
import spaces from '../assets/manual/spaces.png';
import list from '../assets/manual/list.png';
import board from '../assets/manual/board.png';
import calendar from '../assets/manual/calendar.png';
import timeline from '../assets/manual/timeline.png';
import task from '../assets/manual/task.png';
import fields from '../assets/manual/fields.png';
import repeat from '../assets/manual/repeat.png';
import trackTime from '../assets/manual/track-time.png';
import timesheets from '../assets/manual/timesheets.png';
import timeReport from '../assets/manual/time-report.png';
import goal from '../assets/manual/goal.png';
import dashboard from '../assets/manual/dashboard.png';
import doc from '../assets/manual/doc.png';
import automations from '../assets/manual/automations.png';
import inbox from '../assets/manual/inbox.png';
import myTasks from '../assets/manual/my-tasks.png';
import search from '../assets/manual/search.png';
import profile from '../assets/manual/profile.png';
import settings from '../assets/manual/settings.png';
import users from '../assets/manual/users.png';
import members from '../assets/manual/members.png';
import backup from '../assets/manual/backup.png';
import clients from '../assets/manual/clients.png';
import client from '../assets/manual/client.png';
import clientLink from '../assets/manual/client-link.png';
import clientReport from '../assets/manual/client-report.png';
import invoices from '../assets/manual/invoices.png';
import invoiceDraft from '../assets/manual/invoice-draft.png';

export const SHOTS = {
  signIn: { src: signIn, alt: 'The Granite sign-in screen' },
  home: { src: home, alt: 'Home, with the icon rail, the side panel and the work overview' },
  spaces: { src: spaces, alt: 'The Spaces panel with a space, a folder and projects' },
  list: { src: list, alt: 'A project in List view, with tasks grouped by status' },
  board: { src: board, alt: 'A project in Board view, with one column per status' },
  calendar: { src: calendar, alt: 'A project in Calendar view' },
  timeline: { src: timeline, alt: 'A project in Timeline view, with bars and dependency arrows' },
  task: { src: task, alt: 'A task page with details, subtasks, checklists and comments' },
  fields: { src: fields, alt: 'The Custom fields dialog' },
  repeat: { src: repeat, alt: 'The Repeat dialog of a task' },
  trackTime: { src: trackTime, alt: 'The Track time dialog, with a timer running' },
  timesheets: { src: timesheets, alt: 'A week on the Timesheets page' },
  timeReport: { src: timeReport, alt: 'The Time report, grouped by person and project' },
  goal: { src: goal, alt: 'A goal with its targets and progress' },
  dashboard: { src: dashboard, alt: 'A dashboard with number tiles and charts' },
  doc: { src: doc, alt: 'A doc in side by side mode, with the Markdown text and its preview' },
  automations: { src: automations, alt: 'The Automations dialog with one rule' },
  inbox: { src: inbox, alt: 'The Inbox with notifications' },
  myTasks: { src: myTasks, alt: 'My Tasks, grouped by when tasks are due' },
  search: { src: search, alt: 'Search results grouped by kind' },
  profile: { src: profile, alt: 'The Profile page' },
  settings: { src: settings, alt: 'Settings, with the Appearance tab open' },
  users: { src: users, alt: 'Settings, Users tab: the list of people with their role and status' },
  members: { src: members, alt: 'The Members and access dialog of a space' },
  backup: { src: backup, alt: 'Settings, Backup tab: Back up now, automatic backups, the backup folder and the list of backups' },
  clients: { src: clients, alt: 'The Clients page: a table of clients with their status, industry, main contact, projects and open tasks' },
  client: { src: client, alt: 'A client’s page with its details and contacts' },
  clientLink: { src: clientLink, alt: 'The dialog that links a space or project to a client' },
  clientReport: { src: clientReport, alt: 'A client’s progress report, with the Export to PDF button' },
  invoices: { src: invoices, alt: 'The Invoices page: time to invoice for each client, and a table of invoices with their status and total' },
  invoiceDraft: { src: invoiceDraft, alt: 'A draft invoice with its addresses, lines, tax and total' }
};

export const TOPICS = [
  {
    id: 'getting-started',
    title: 'Getting started',
    summary: 'Set up Granite, sign in and edit your profile.',
    sections: [
      {
        id: 'first-run',
        title: 'Set up Granite the first time',
        body: `The first time Granite opens, it asks you to create your workspace and the owner account.

1. Enter your **business or workspace name**. It shows in the side panel and on your profile.
2. Enter **your name**, a **username** and, if you like, your email.
3. Choose a **password** of at least 8 characters and type it again to confirm it.
4. Select **Create workspace**.

The person who sets up Granite is the **Owner**: the account holder, with full access.`
      },
      {
        id: 'sign-in',
        title: 'Sign in and sign out',
        image: 'signIn',
        body: `Enter your username or email and your password, then select **Sign in**.

Granite keeps you signed in until you sign out, even after you close the app or restart the computer. To sign out, choose **File > Sign out**, or open your profile and select **Sign out**.

If an Admin gave you a temporary password, Granite asks you to choose your own password right after you sign in. Forgot your password? Ask the Owner or an Admin to reset it.`
      },
      {
        id: 'profile',
        title: 'Your profile',
        image: 'profile',
        body: `Select your name at the bottom of the side panel, or the profile icon at the top right, to open your profile.

1. Under **Personal details**, change your display name, first and last name, job title, email, phone or a few lines about you. The display name is the only one you must fill in.
2. Select **Save profile**.

Your username can't be changed. Your role shows under your name; only the Owner or an Admin can change it.

To change your password, select **Change password**, enter your current password, then the new one twice (at least 8 characters). Granite keeps you signed in on this PC and signs you out everywhere else.`
      },
      {
        id: 'account-holder',
        title: 'The account holder',
        body: `The account holder is the business or workspace that owns this copy of Granite. Its name comes from setup and shows under your name in the side panel. The Owner role belongs to the account holder and cannot be removed.

To see or change the business details, open **Settings** and select the **Account** tab. The Owner can change the business name, legal name, tax ID, contact details, address and what new invoices start with, then select **Save account details**. Everyone else sees these details read-only.`
      }
    ]
  },
  {
    id: 'finding-your-way',
    title: 'Finding your way',
    summary: 'The icon rail, the side panel, Home and search.',
    sections: [
      {
        id: 'layout',
        title: 'The parts of the window',
        image: 'home',
        body: `- **Header** (top): the Granite name takes you Home. On the right are Track time, Search, Notifications, Help and your Profile. When a timer runs, its time shows here too.
- **Icon rail** (far left): one icon per area of the app.
- **Side panel**: the list for the area you picked on the rail.
- **Page**: everything else, where you do your work.`
      },
      {
        id: 'rail',
        title: 'The icon rail',
        body: `Point at an icon to see its name. Select it to switch the side panel:

- **Home**: the search box, Home, Inbox, Replies, Assigned comments, My Tasks and Favorites.
- **Spaces**: the tree of your spaces, folders and projects.
- **Clients**: the companies you work for. Guests don't see this icon.
- **Docs**: all docs, by space.
- **Dashboards**: your dashboards.
- **Goals**: all goals.
- **Timesheets**: your weekly timesheet, everyone's timesheets, approvals and the time report.

The rail follows you: when you open a project, it moves to Spaces; when you open a doc, it moves to Docs.`
      },
      {
        id: 'home',
        title: 'Home',
        body: `Home is an overview of your work. The tiles count your open tasks that are **Overdue**, **Due today**, **Due in the next 7 days** and **In progress**. Below them, **Up next** lists your open tasks, soonest due first, and **Goals** shows open goals with their progress. Select a task to open it.`
      },
      {
        id: 'favorites',
        title: 'Favorites',
        body: `The Favorites list in the Home panel is for pinned spaces and projects. In this version there is no button to pin one yet, so the list stays empty.`
      },
      {
        id: 'search',
        title: 'Search',
        image: 'search',
        body: `Press **Ctrl+K**, or select the search icon in the header, to jump to the search box in the Home panel. Type and press **Enter**.

The Search page finds tasks, docs, comments, spaces, folders, projects, clients and people, and groups the results by kind. Clients are found by their name, or by a contact's name or email. It searches as you type, so you can change the words on the page. Select a result to open it.`
      }
    ]
  },
  {
    id: 'spaces',
    title: 'Spaces, folders, projects and tasks',
    summary: 'How work is organized, and how to add and change it.',
    sections: [
      {
        id: 'structure',
        title: 'How work is organized',
        image: 'spaces',
        body: `Work in Granite has four levels:

1. **Space**: a client or an internal team.
2. **Folder** (optional): a group of projects inside a space.
3. **Project**: a list of tasks.
4. **Task**: one piece of work. A task can have subtasks.

Every new space starts with the statuses **To do**, **In progress**, **In review** and **Done**.`
      },
      {
        id: 'create-space',
        title: 'Create a space',
        body: `1. Choose **File > New space…** (Ctrl+Shift+N), or select **+** at the top of the Spaces panel.
2. Enter a name and choose **Internal** or **Client**. For a client space you can also choose which client it is for (see Clients and contacts).
3. To keep it to yourself and the people you add, select **Private**.
4. Select **Create space**.`
      },
      {
        id: 'folders-projects',
        title: 'Add folders and projects',
        body: `Right-click a space in the Spaces panel, or open it and select the **⋮** actions menu next to **Add task**. Choose **New folder** or **New project**. Right-click a folder to add a project inside it.

The same menus have **Rename** and **Delete**. Deleting a space, folder or project asks you to confirm first.`
      },
      {
        id: 'tasks',
        title: 'Add and change tasks',
        body: `- Select **Add task** at the top of a space, folder or project.
- Or, in List view, type a name in the row at the end of a status group and press **Enter**.
- Right-click a project in the Spaces panel and choose **New task**.

Select a task to open its page. In List view, each task's **⋮** menu can open, rename, move it to another status, add a subtask, track time or delete it. Right-click a task in any view for its main actions.`
      },
      {
        id: 'filters',
        title: 'Filter and save views',
        body: `Above the tasks, type in **Filter by name or tag** to narrow the list. The filter bar adds **Status**, **Assignee**, **Priority**, **Due date** and **Time tracked** filters, and **Show done tasks**.

To keep a set of filters, select **Save view**, name it and, if you like, share it with everyone who can see this place. Saved views remember the layout too (list, board, calendar or timeline). Pick one from **Saved view**.`
      }
    ]
  },
  {
    id: 'clients',
    title: 'Clients and contacts',
    summary: 'Keep client records, link them to your work and share progress reports.',
    sections: [
      {
        id: 'client-list',
        title: 'The list of clients',
        image: 'clients',
        body: `Select **Clients** on the icon rail, or press **Ctrl+6**. The table shows each client's status, industry, main contact, projects and open tasks. Select a column name to sort by it.

- **Show** picks all current clients, one status, or archived clients.
- **Search clients** looks at the name, industry and main contact.
- Select a client's name to open its page.

The Owner, Admins and Managers can add and change clients. Members can see them. Guests can't. Everyone sees only the projects and task counts of spaces they can open.`
      },
      {
        id: 'add-client',
        title: 'Add a client',
        body: `1. Select **Add client** on the Clients page, or **+** at the top of the Clients panel.
2. Enter the name. It is the only field you must fill in, and no two clients can share one.
3. Choose a status: **Lead**, **Active**, **Paused** or **Former**.
4. If you like, add the industry, website, general email, phone and notes.
5. Select **Add client**. Granite opens the client's page.`
      },
      {
        id: 'client-page',
        title: 'A client’s page and contacts',
        image: 'client',
        body: `The page has the client's **Details**, **Billing** details, **Contacts**, **Spaces and projects** and, if your role allows it, **Invoices**. Select **Edit client** to change the details, or **Edit billing** to change where invoices go (see Invoices). An email address opens a new message in your email app, and a website opens in your browser.

To add a person, select **Add contact**, enter their name and, if you like, their job title, email, phone and notes. The first contact you add is the **main contact**, who shows in the list of clients.

Open the menu at the end of a contact's row to **Edit** them, choose **Make main contact**, or **Delete** them.`
      },
      {
        id: 'link-work',
        title: 'Link spaces and projects to a client',
        image: 'clientLink',
        body: `You can link work in three ways:

- On the client's page, select **Link work** and choose a space or project.
- Right-click a space or project in the Spaces panel, or open its page's **⋮** menu, and choose **Client**.
- When you create a space, choose **Client** as its type, then pick the client.

Linking a space covers all its projects. A project can have its own client instead, for example when one space holds work for several clients. The client's name shows at the top of its spaces, folders, projects and tasks; select it to open the client.

To take a link away, choose **Remove link** in the row's menu on the client's page, or clear the client in the **Client** dialog. The work itself stays. You can link the spaces and projects you're allowed to rename.`
      },
      {
        id: 'progress-report',
        title: 'Share a progress report',
        image: 'clientReport',
        body: `Open the client and select **Progress report**. The report shows how many tasks are done, in progress, to do and past due, the overall progress, and a table of tasks for each project.

1. Choose the **Period**. Pick **Custom dates** to set your own start and end dates.
2. To cover only some of the work, choose them under **Projects**. With none chosen, the report covers all the client's projects.
3. Turn on **Time tracked** to add the hours tracked in the period. It is off to begin with.
4. Select **Export to PDF**, choose where to save the file, then select **Show in folder** to find it.

The tables list the tasks done in the period and all open tasks. Tasks done at other times count toward progress but aren't listed. Open work and totals are always as of the day you make the report.

The report is made for your client to read, so it leaves out people, priorities, comments, descriptions and estimates. Task and project names do show, so check them before you share it.

Anyone who can see clients can read the report. The Owner, Admins and Managers can export it. It covers only the spaces you can open.`
      },
      {
        id: 'archive-client',
        title: 'Archive or delete a client',
        body: `Open the **⋮** menu on the client's page.

- **Archive client**: for a client you no longer work with. It leaves the current list and can't be linked to new work. Its contacts, spaces and projects stay. To bring it back, choose **Archived** under **Show**, open the client and choose **Restore client**.
- **Delete client**: deletes the client and its contacts for good. Its spaces, projects and tasks stay, without a client. A client with invoices can't be deleted; archive it instead.`
      }
    ]
  },
  {
    id: 'invoices',
    title: 'Invoices',
    summary: 'Bill clients for tracked time or fixed prices, and keep track of what is paid.',
    sections: [
      {
        id: 'invoice-list',
        title: 'The Invoices page',
        image: 'invoices',
        body: `Open **Clients** on the icon rail and select **Invoices** in the panel.

- **Time to invoice** shows, for each client, the billable time that isn't on an invoice yet and what it is worth at the client's hourly rate. **Not marked billable** is the rest of their tracked time.
- **Invoices** lists every invoice. **Show** picks one status. An issued invoice becomes **Past due** the day after its due date.

A client's own invoices also show on the client's page. The Owner, Admins and Managers can see and create invoices and hourly rates. Members and Guests can't. **Time to invoice** covers only the spaces you can open.`
      },
      {
        id: 'billing-setup',
        title: 'Before your first invoice',
        body: `1. In **Settings > Account**, the Owner enters your business address and, under **Invoices**, the currency, days to pay, tax rate and payment details. Payment details, such as a bank account, are printed on every invoice.
2. On the client's page, select **Edit billing** and enter their address and hourly rate. Choose a **Currency** only if you bill this client in a different one.

Granite adds one tax rate to the whole invoice. Check with your accountant what an invoice must show in your country.`
      },
      {
        id: 'new-invoice',
        title: 'Create an invoice',
        body: `1. Select **New invoice** on the Invoices page or on a client's page.
2. Under **Start with**, choose **Tracked time**, or an empty invoice for fixed prices.
3. For tracked time, choose the **Period**, whether each line is a task or a project, and the hourly rate.
4. Billable time only is included. To bill everything, select **Include time not marked billable**.
5. Select **Create draft**.

Hours are rounded to two decimals on each line. Time on an invoice is held, so it can't be billed twice.`
      },
      {
        id: 'edit-draft',
        title: 'Check a draft and issue it',
        image: 'invoiceDraft',
        body: `- To change or remove a line, open the **⋮** menu at its end. Time on a removed line can be invoiced again.
- **Add line** adds a fixed price, such as stock photos. For a discount, enter a price that starts with a minus sign.
- **Tax and notes** changes the tax rate and adds a note.

When it is right, select **Issue invoice** and check the number and dates. Granite suggests the next number. After that the invoice, its names and its addresses can't be changed.`
      },
      {
        id: 'after-issue',
        title: 'Send it, mark it paid or void it',
        body: `Granite works offline, so it doesn't send invoices. Select **Export to PDF**, save the file and send it yourself.

- When the money arrives, select **Mark as paid** and choose the date. **Mark as unpaid**, in the **⋮** menu, takes it back.
- If an issued invoice is wrong, choose **Void invoice** in the **⋮** menu. It stays in the list with its number, and its time can be invoiced again.
- Only drafts can be deleted, with **Delete draft** in the **⋮** menu.`
      }
    ]
  },
  {
    id: 'views',
    title: 'Views: list, board, calendar and timeline',
    summary: 'Four ways to see the same tasks.',
    sections: [
      {
        id: 'switch',
        title: 'Switch views',
        body: `Every space, folder and project has four tabs: **List**, **Board**, **Calendar** and **Timeline**. Granite remembers the last view you used in each place.`
      },
      {
        id: 'list',
        title: 'List',
        image: 'list',
        body: `One table per status. Subtasks sit under their task. Use the row at the end of a group to add a task with that status.`
      },
      {
        id: 'board',
        title: 'Board',
        image: 'board',
        body: `One column per status. Drag a card to another column to change its status, or between cards to change its place.`
      },
      {
        id: 'calendar',
        title: 'Calendar',
        image: 'calendar',
        body: `Tasks show on their due date, or on their start date if they have no due date.

- Drag a task onto a day to give it that due date.
- Drag it back to **Unscheduled tasks** to clear its dates.
- Select the add button on a day to add a task due that day.`
      },
      {
        id: 'timeline',
        title: 'Timeline',
        image: 'timeline',
        body: `One row per task, with a bar from its start date to its due date. Arrows show "waiting on" dependencies. An arrow turns red when a task is planned to start before the task it waits on is due.

- Drag a bar to move it. Drag either end to change the start or due date.
- Click an empty row to schedule an undated task on that day.
- With the keyboard: focus a bar, then **Left** and **Right** move it by a day, **Shift+Left** and **Shift+Right** change its due date, and **Enter** opens the task.
- Switch between **Weeks** and **Months**, and use **Earlier** and **Later** to move through time.`
      }
    ]
  },
  {
    id: 'task-details',
    title: 'Task details',
    summary: 'Dates, people, checklists, files, comments and dependencies.',
    sections: [
      {
        id: 'details',
        title: 'Status, priority, dates and people',
        image: 'task',
        body: `The **Details** panel on a task page holds:

- **Status** and **Priority** (Urgent, High, Normal, Low or none).
- **Start date** and **Due date**. A task past its due date shows **Overdue**.
- **Assignees**: pick one or more people. They get a notification.
- **Tags**: words that help you filter and find tasks.

Changes save as soon as you make them.`
      },
      {
        id: 'subtasks-checklists',
        title: 'Subtasks and checklists',
        body: `- **Subtasks** are tasks of their own, with their own status and people. Type a name in **New subtask** and press **Enter**.
- **Checklists** are simple to-do lists inside a task. Add a checklist, then type items and press **Enter**. Tick an item when it is done; the progress bar fills up.`
      },
      {
        id: 'attachments',
        title: 'Attachments',
        body: `Select **Attach files** and pick one or more files. Granite copies them into its data folder, so they stay with the task even if you move or delete the original. Use a file's **⋮** menu to open it, show it in its folder or remove it.`
      },
      {
        id: 'comments',
        title: 'Comments and @mentions',
        body: `Write in the comment box and press **Ctrl+Enter** to send. Type **@** to mention someone: pick a name with the arrow keys and **Enter** or **Tab**. The person you mention gets a notification, and the comment shows on their **Assigned comments** page.

Use a comment's menu to edit or delete it.`
      },
      {
        id: 'dependencies',
        title: 'Dependencies',
        body: `In **Dependencies**, choose how this task relates to another one, then find the other task by name:

- **Waiting on**: this task can't start until the other one is done.
- **Blocking**: the other task waits on this one.
- **Linked to**: the tasks are related, with no order.

When a task is done, the people on tasks waiting on it get a notification that their task is ready to start.`
      },
      {
        id: 'reminders',
        title: 'Remind me',
        body: `From a task's actions menu, choose **Remind me…** and pick a date and time. You get a notification at that time. Your reminders are listed on **My Tasks**.`
      }
    ]
  },
  {
    id: 'fields-templates',
    title: 'Custom fields, repeating tasks and templates',
    summary: 'Add your own fields, repeat tasks and reuse work.',
    sections: [
      {
        id: 'custom-fields',
        title: 'Custom fields',
        image: 'fields',
        body: `1. Open a space, folder or project and choose **Custom fields…** from the **⋮** actions menu.
2. Select **Add field**, then enter a **Field name** and pick a **Type**: short text, long text, number, money, date, checkbox, dropdown (pick one), labels (pick many), email, phone, website, rating, progress or people.
3. In **Applies to**, choose where the field shows: this project, its folder, its space or the whole workspace.

The field then shows on every task there, in the **Custom fields** panel of the task page and as a column in List view. A field's type can't change once it has values. Deleting a field deletes its value on every task.`
      },
      {
        id: 'repeat',
        title: 'Repeating tasks',
        image: 'repeat',
        body: `On a task page, select **Set up repeat** in the Details panel.

1. Choose how often: every so many days, weeks, months or years, and on which days if you like.
2. Count the next date from **the due date** (a fixed schedule) or from **the day it is marked done**.
3. Choose what happens when the task is done: **create a new copy** for the next date, or **reopen this task** with the next date.
4. Choose when to stop: never, after a number of times or after a date.

To stop, select **Stop repeating**.`
      },
      {
        id: 'templates',
        title: 'Templates',
        body: `- To save a task as a template, choose **Save as template…** from the task's actions menu.
- To save a whole project, choose **Save as template…** from the project's **⋮** menu.
- When you add a task or project, pick a template in **Start from**.

**File > Templates** lists every template. You can rename or delete them there. Tasks and projects already made from a template stay as they are.`
      }
    ]
  },
  {
    id: 'time',
    title: 'Time tracking and timesheets',
    summary: 'Timers, manual entries, estimates, timesheets, approvals and reports.',
    sections: [
      {
        id: 'track',
        title: 'Start and stop a timer',
        image: 'trackTime',
        body: `Select the clock in the header, or press **Ctrl+T**, to open **Track time**. Pick a task, or leave it empty for time without a task, then select **Start timer**. You can add a description, labels and **Billable** before or while the timer runs. The same dialog lists your recent time.

You can also start a timer:

- On a task page, in the **Time** panel.
- With the timer button on a row in List view or a card in Board view.
- By right-clicking a task in any view and choosing **Start timer**.
- From a past entry: choose **Start timer again** to track the same task, description and labels.

While a timer runs, its time shows in the header with a stop button. Only one timer runs at a time: starting another stops the first and saves it. To correct a running timer, change its **Start time** in **Track time**.`
      },
      {
        id: 'manual',
        title: 'Add and change time by hand',
        body: `Select **Add time** on a task page or on the Timesheets page, or right-click a task and choose **Add time…**.

- Enter the **Time spent**, like 1h 30m, 45m, 1.5h or 1:30.
- Or enter a **Start time** and **End time** on the 24-hour clock. An end before the start is on the next day.
- Pick the date and, if you like, add a description and labels.
- If your role can see everyone's time, pick the **Person** the time is for.

Use an entry's edit and delete buttons, or its **⋮** menu, to change it later. An entry marked **Invoiced** is on an invoice and can't be changed.`
      },
      {
        id: 'billable',
        title: 'Billable time and labels',
        body: `**Billable** marks time a client pays for. New time starts as billable or not as set for the space, or for the workspace in **Settings > Time tracking**. You can change it on every entry.

**Labels** say what kind of work it was, such as Design or Meetings. Type a label and press **Enter** to add it. Labels are shared by the whole workspace and are separate from task tags.`
      },
      {
        id: 'estimates',
        title: 'Estimates and time on tasks',
        body: `In the **Time** panel of a task page:

- **Time estimate** is how long the whole task should take.
- When a task has more than one assignee, each has their own estimate. It is an even split until you change it.
- **Tracked** compares the time spent with the estimate and shows when it is over.
- **With subtasks** adds the time and estimates of the subtasks.

List view and board cards show each task's tracked time. The **Time tracked** filter finds tasks with any time, no time, or more time than estimated.`
      },
      {
        id: 'timesheets',
        title: 'Timesheets',
        image: 'timesheets',
        body: `Open **Timesheets** on the icon rail. It shows a week of tracked time per task and day, with the day totals, the billable time and your capacity.

- Use the arrows to change week, and **This week** to come back.
- Select a day's time, or the dash on an empty day, to add time there.
- Open a row to see, change or delete its entries, or switch to **Entries** for one list of everything.
- Filter by **Billable**, **Labels** or **Time on the task**.
- If your role allows it, pick another person to see their timesheet.

**Set capacity…** in the **⋮** menu sets how many hours you plan to work on each day.`
      },
      {
        id: 'team',
        title: 'All timesheets',
        body: `**All timesheets** shows everyone's week in one table: time per day, total, capacity, billable time and status. Select a person to open their timesheet. The Owner, Admins and Managers see everyone; other approvers see the people they approve. The Owner and Admins can set anyone's capacity here.`
      },
      {
        id: 'approvals',
        title: 'Submit and approve timesheets',
        body: `Approvals are off until the Owner or an Admin turns them on in **Settings > Time tracking**.

1. On your timesheet, go to the week and select **Submit timesheet**. You can add a comment. The approvers are notified and the week's time is locked.
2. An approver opens **Approvals**, selects one or more timesheets, and chooses **Approve** or **Request changes**. They can also do this on the timesheet itself.
3. If changes are needed, you get a notification. The week opens again, so you can correct it and submit it again.

**Withdraw** takes back a timesheet that hasn't been reviewed yet. You and your approvers can add comments to a submitted week. The Owner and Admins can approve any timesheet and can still change locked time.`
      },
      {
        id: 'report',
        title: 'Time report',
        image: 'timeReport',
        body: `**Time report** adds up tracked, billable and estimated time for a period.

- **Group by** person, space, folder, project, task, label or day, and **Then by** a second one.
- Filter by space, billable time, people, labels or timesheet status.
- **Export to CSV** saves the entries behind the report, if your role can export data.

An entry with two labels counts under both, so label groups can add up to more than the total. Managers and above see everyone's time in the spaces they can open; others see their own. To keep a report in view, add the **Time report (table)** widget to a dashboard.`
      },
      {
        id: 'deleted',
        title: 'Restore deleted time',
        body: `Deleted time entries stay in **Timesheets > Recently deleted** for 30 days. Select **Restore** to bring one back.`
      },
      {
        id: 'time-settings',
        title: 'Time tracking settings',
        body: `The Owner and Admins set these in **Settings > Time tracking**:

- **New time is billable**: how new time starts in every space that has no setting of its own.
- **Approvals**: when timesheets are due, reminders before and after the deadline, who submits timesheets and who approves them.
- **Days off**: public holidays and other days without capacity.
- **Labels**: rename or delete labels.

For one space, right-click it in the Spaces panel and choose **Time tracking**. There you can turn off time tracking for the space, or choose whether its new time is billable.`
      },
      {
        id: 'export-time',
        title: 'Export time',
        body: `Choose **File > Export time entries to CSV…** to save time entries as a spreadsheet file. To export only some of them, use **Export to CSV** on the Time report.`
      }
    ]
  },
  {
    id: 'goals-dashboards',
    title: 'Goals and dashboards',
    summary: 'Measure progress and see it at a glance.',
    sections: [
      {
        id: 'goals',
        title: 'Goals and targets',
        image: 'goal',
        body: `1. Open **Goals** on the icon rail and select **New goal** (or **+** in the panel).
2. Give it a name, dates and, if you like, a description. A private goal is seen only by its owner.
3. On the goal page, add **targets**. Each target is measured by a **number**, **money**, **done or not done**, or **tasks completed**. A task target is reached when every linked task is done.

Update a target's value as work moves on. The goal's progress is the average of its targets, and its tag shows how it is doing.`
      },
      {
        id: 'dashboards',
        title: 'Dashboards',
        image: 'dashboard',
        body: `Open **Dashboards** on the icon rail. A new dashboard can start with the standard widgets.

- Choose a **Space** and a **Period** to change what the widgets count.
- Select **Add widget** to add a number tile (open, overdue, completed or time tracked), tasks by status, time tracked, workload, overdue tasks, goals, recent activity or a time report.
- Use a widget's options to move it earlier or later, or remove it.
- Share a dashboard with everyone in the workspace, rename it or delete it from the dashboard options. Deleting a dashboard removes only its widgets, never your tasks, time or goals.`
      }
    ]
  },
  {
    id: 'docs',
    title: 'Docs',
    summary: 'Write wiki pages, briefs and notes inside a space.',
    sections: [
      {
        id: 'create',
        title: 'Create a doc',
        body: `1. Open **Docs** on the icon rail and select **New doc** (or **+** in the panel).
2. Pick a **Space**, enter a **Title** and choose whether it is **Private**.
3. Select **Create**.

To add a page under a doc, choose **Add sub-page** from the doc options. The Docs panel shows docs by space, with sub-pages under their parent.`
      },
      {
        id: 'write',
        title: 'Write and format',
        image: 'doc',
        body: `Switch between **Write**, **Side by side** and **Preview**. Docs use Markdown:

- \`# Heading\` for headings
- \`**bold**\` and \`*italic*\`
- \`- \` for lists and \`- [ ] \` for to-dos
- \`> \` for quotes
- \`[text](https://example.com)\` for links

To delete a doc, choose **Delete doc** from the doc options.`
      }
    ]
  },
  {
    id: 'automations',
    title: 'Automations',
    summary: 'Let Granite do routine steps for you.',
    sections: [
      {
        id: 'rules',
        title: 'When this happens, do that',
        image: 'automations',
        body: `An automation is a rule: **when** something happens to a task, **then** Granite does one or more things.

1. Open a space, folder or project and choose **Automations…** from the **⋮** actions menu.
2. Give the rule a name, then pick a **Trigger**: a task is created, status changes, priority changes, someone is assigned, a comment is added, all subtasks are done, the due date arrives, or a task becomes overdue.
3. Add one or more actions: change status, set priority, assign someone, remove all assignees, add a tag, post a comment, send a notification or set the due date.
4. Select **Add automation**.

Each rule has an on and off switch. A rule in a space also runs for every folder and project inside it.`
      }
    ]
  },
  {
    id: 'inbox',
    title: 'Inbox, notifications and reminders',
    summary: 'Stay on top of what changed and what is due.',
    sections: [
      {
        id: 'inbox',
        title: 'Inbox',
        image: 'inbox',
        body: `The **Inbox** collects notifications: when you are assigned, mentioned, when a task you are on changes status, when a task you wait on is done, about timesheets, and from automations and reminders. Granite also shows a Windows notification.

- Choose **New**, **Unread** or **Cleared**.
- Clear a notification when you are done with it, or move it back to the inbox.
- Use **Mark all read** or **Clear all** for the whole list.

The bell in the header and the count in the Home panel show how many are new.`
      },
      {
        id: 'replies',
        title: 'Replies and assigned comments',
        body: `- **Replies**: new comments on tasks you are assigned to, created or commented on.
- **Assigned comments**: comments that @mention you. Mark one done when you have dealt with it.`
      },
      {
        id: 'my-tasks',
        title: 'My Tasks and reminders',
        image: 'myTasks',
        body: `**My Tasks** lists everything assigned to you across all spaces, grouped as **Overdue**, **Today**, **Later this week**, **Later**, **No due date** and **Done in the last 7 days**.

The **Reminders** list on the same page shows your reminders. Select **New reminder** to set one with a date, time and note. It arrives in your Inbox and as a Windows notification at that time.`
      }
    ]
  },
  {
    id: 'csv',
    title: 'CSV import and export',
    summary: 'Move tasks and time in and out as spreadsheet files.',
    sections: [
      {
        id: 'export',
        title: 'Export',
        body: `- **File > Export all tasks to CSV…** saves every task you can see.
- **Export tasks to CSV…** in a space, folder or project's **⋮** menu saves only the tasks there.
- **File > Export time entries to CSV…** saves time entries.

When the file is saved, select **Show in folder** to find it.`
      },
      {
        id: 'import',
        title: 'Import tasks',
        body: `1. Open a project and choose **Import tasks from CSV…** from its **⋮** menu.
2. Pick the CSV file. Granite shows its first rows.
3. Match each column to a task field: task name (required), description, status, priority, assignees, tags, start date, due date or time estimate. Choose **Don't import** for columns you don't need.
4. Import. Granite tells you how many tasks it created and lists any rows it skipped, with the reason.

Dates can be written as 2026-12-31 or as month/day/year, the way Excel writes them in the US.`
      }
    ]
  },
  {
    id: 'access',
    title: 'Users, roles and access',
    summary: 'Add people, choose their roles and decide who can open each space.',
    sections: [
      {
        id: 'roles',
        title: 'Built-in roles',
        body: `Every user has one role:

- **Owner**: the account holder. Full access; cannot be removed.
- **Admin**: manages users, clients and all work.
- **Manager**: runs spaces and projects, and manages clients and invoices.
- **Member**: works on tasks in the spaces they belong to.
- **Guest**: read-only access to spaces they are invited to; can comment.

Granite hides actions your role can't use, and checks your access again before it saves anything. To see exactly what each role can do, open **Settings** and select the **Roles** tab.`
      },
      {
        id: 'private',
        title: 'Private spaces, docs and goals',
        body: `A private space is seen only by the people added to it. A private doc is seen only by you, and a private goal only by its owner. Where you can only view a place, its page says **View only**.`
      },
      {
        id: 'users',
        title: 'Adding users',
        image: 'users',
        body: `The Owner and Admins add people in **Settings > Users**. Managers and Members can see the list but not change it.

1. Select **Add user**.
2. Enter the person's name and a username. The username can't be changed later.
3. If you like, add their email and job title.
4. Choose their role.
5. Enter a temporary password twice, then select **Add user**.

Granite works offline, so it sends no invitation. Give the person their username and temporary password. When they first sign in, Granite asks them to choose their own password before anything else opens.

Nobody can give a role above their own, and there is only one Owner.`
      },
      {
        id: 'manage-users',
        title: 'Changing, resetting or deactivating a user',
        body: `In **Settings > Users**, open the options menu at the end of a person's row:

- **Edit**: change their name, email, job title or role. Making someone a Guest lowers their access in every space to **Can comment**.
- **Reset password**: set a new temporary password. They are signed out, and choose their own password when they next sign in. Use this when someone forgets their password.
- **Deactivate**: for someone who has left. They are signed out and can't sign in, and a running timer of theirs stops. Their tasks, comments and time stay. Choose **Reactivate** to let them back in.

You can't change yourself here (use your Profile), and only the Owner can change the Owner.`
      },
      {
        id: 'space-members',
        title: 'Who can open a space',
        image: 'members',
        body: `Right-click a space in the Spaces panel, or open its page's options menu, and choose **Members and access**. Each person in the list has one access level:

- **Can view**: sees everything, changes nothing.
- **Can comment**: views and comments.
- **Can edit**: works on folders, projects and tasks, as their role allows.
- **Full access**: can also rename the space and change who is in it.

To add someone, choose them under **Add a person**, pick their access and select **Add to space**. To change access, pick a new level in their row. To take someone out, select the remove icon in their row. Changes save right away.

A private space opens only for the people listed. Any other space opens for everyone except guests; add people there to give them a different level, or to let a guest in. Guests can only view or comment. The Owner and Admins can open every space.`
      }
    ]
  },
  {
    id: 'appearance',
    title: 'Settings and appearance',
    summary: 'Choose a light or dark theme, or match Windows.',
    sections: [
      {
        id: 'open-settings',
        title: 'Open Settings',
        image: 'settings',
        body: `Choose **File > Settings** (Ctrl+,), or select the settings icon beside your name at the bottom of the side panel. Settings has up to six tabs: **Appearance**, **Users**, **Roles**, **Account**, **Time tracking** and **Backup**. Users and Roles show only for roles that can see the list of people. Time tracking and Backup show only for the Owner and Admins.

Appearance changes apply right away, and only you see them. Each person who signs in on this PC keeps their own choice.`
      },
      {
        id: 'themes',
        title: 'Choose a theme',
        body: `Granite uses the four themes of IBM's Carbon Design System:

- **White** and **Gray 10**: light themes.
- **Gray 90** and **Gray 100**: dark themes.

Under **Appearance > Theme**, select one. The top bar stays dark in every theme.`
      },
      {
        id: 'match-windows',
        title: 'Match Windows light or dark mode',
        body: `1. Turn on **Match Windows light or dark mode**.
2. Pick the **light theme** to use when Windows is in light mode: White or Gray 10.
3. Pick the **dark theme** to use when Windows is in dark mode: Gray 90 or Gray 100.

Granite switches by itself when you change Windows' mode (Windows **Settings > Personalization > Colors**). The line under the choices says which theme is showing now.`
      },
      {
        id: 'accent',
        title: 'Why there are no accent colors',
        body: `Carbon uses blue for actions such as buttons, links and selected items, and keeps red, yellow and green for errors, warnings and success. Carbon has no accent color option yet, so Granite stays with blue.`
      }
    ]
  },
  {
    id: 'backup',
    title: 'Backup and restore',
    summary: 'Keep copies of your work and bring one back.',
    sections: [
      {
        id: 'open-backup',
        title: 'Open Backup',
        image: 'backup',
        body: `Choose **File > Backup and restore…**, or open **Settings** and select the **Backup** tab. Only the Owner and Admins can back up or restore.

A backup is one file that ends in \`.granitebackup\`. It holds everything in Granite: spaces, folders, projects, tasks, clients and contacts, docs, goals, dashboards, time entries, users and their passwords, and all attachments. You can copy it to another drive like any other file.`
      },
      {
        id: 'back-up-now',
        title: 'Back up now',
        body: `1. Open **Settings > Backup**.
2. Select **Back up now**.
3. When the backup is saved, its file name shows at the top of the tab and it appears in the list under **Restore**.

You can keep working while Granite backs up. Backups you make yourself are never deleted by Granite.`
      },
      {
        id: 'automatic',
        title: 'Automatic backups',
        body: `Automatic backups are on when you first install Granite, once a day.

- **Back up automatically**: turn automatic backups on or off.
- **How often**: every day or every week. The line under it says when the next one is due.
- **Automatic backups to keep**: from 1 to 100 (10 at first). When there are more, Granite deletes the oldest automatic backups. Backups you make yourself and the ones made before a restore are kept.

Granite backs up only while it is open. If a backup was due while Granite was closed, it runs a few minutes after you open Granite, whether or not anyone has signed in. If one fails, for example because a USB drive was unplugged, the Backup tab says so and Granite tries again ten minutes later.`
      },
      {
        id: 'folder',
        title: 'Choose where backups are kept',
        body: `Backups go to the **Granite backups** folder in your Documents folder at first.

1. Select **Change folder…** and choose a folder. A folder on another drive, a USB drive or a synced folder such as OneDrive keeps your work safe if this PC fails.
2. **Open folder** shows the folder in File Explorer.
3. **Use the default folder** goes back to Documents\\Granite backups.

Granite doesn't move backups that are already in the old folder. Copy them across in File Explorer if you want them in the list.`
      },
      {
        id: 'restore',
        title: 'Restore a backup',
        body: `Restoring replaces everything in Granite with the backup. Work done after the backup was made is removed.

1. Open **Settings > Backup**.
2. Under **Restore**, open the menu of a backup and choose **Restore…**. To use a backup from somewhere else, such as a USB drive, select **Restore from file…** and pick the file.
3. Check the details: when it was made, by whom, with which version, and what it contains.
4. Select **Restore and restart**.

Before restoring, Granite saves a backup of what you have now, marked **Before a restore** in the list, so you can go back to it. Then Granite restarts with the restored data. Everyone signs in again with the usernames and passwords that were in the backup.

A backup made by a newer version of Granite can't be restored until you update (**Help > Update app…**). A backup from an older version is brought up to date when Granite opens it.`
      }
    ]
  },
  {
    id: 'updates-data',
    title: 'Updating Granite and where your data is kept',
    summary: 'Get the latest version and find your files.',
    sections: [
      {
        id: 'update',
        title: 'Update Granite',
        body: `1. Choose **Help > Update app…**.
2. If a new version is out, Granite downloads it and shows the progress.
3. When it is ready, select **Restart now** to install it, or **Later** to install it the next time you close Granite.

If you have the latest version, Granite says you're up to date. **About > About Granite** shows which version you have.`
      },
      {
        id: 'data',
        title: 'Where your data is kept',
        body: `Granite keeps everything in one database file, \`granite.db\`, in its data folder (usually \`C:\\Users\\<you>\\AppData\\Roaming\\Granite\`). Attachments are copied into the \`attachments\` folder beside it.

- **Help > Open data folder** opens that folder.
- **About > About Granite** shows the database file, its schema version and the SQLite version.

To keep a copy of your work, use **Settings > Backup** (see Backup and restore). The data folder also holds \`backup-settings.json\`, your backup choices.`
      }
    ]
  },
  {
    id: 'shortcuts-faq',
    title: 'Keyboard shortcuts and FAQ',
    summary: 'Work faster, and answers to common questions.',
    sections: [
      {
        id: 'shortcuts',
        title: 'Keyboard shortcuts',
        shortcuts: [
          ['F1', 'Open the Granite manual'],
          ['Ctrl+K', 'Search'],
          ['Ctrl+T', 'Track time'],
          ['Ctrl+1', 'Home'],
          ['Ctrl+2', 'Inbox'],
          ['Ctrl+3', 'My Tasks'],
          ['Ctrl+4', 'Dashboards'],
          ['Ctrl+5', 'Docs'],
          ['Ctrl+6', 'Clients'],
          ['Ctrl+,', 'Settings'],
          ['Ctrl+Shift+N', 'New space'],
          ['Ctrl+Enter', 'Send a comment'],
          ['Enter', 'Save a new task, subtask or checklist item'],
          ['Esc', 'Cancel renaming or adding'],
          ['Left or Right', 'Timeline: move the focused bar by a day'],
          ['Shift+Left or Shift+Right', 'Timeline: change the focused bar’s due date'],
          ['Ctrl+0, Ctrl++ and Ctrl+-', 'Reset, zoom in and zoom out'],
          ['F11', 'Full screen']
        ],
        body: ''
      },
      {
        id: 'faq',
        title: 'Frequently asked questions',
        body: `**Do I need the internet?** No. Granite works offline. You need a connection only to update the app.

**Why can't I see a space or a button?** Your role or the space's privacy hides it. Ask the Owner.

**I deleted something by mistake. Can I get it back?** Only by restoring a backup made before you deleted it (**Settings > Backup**). That replaces everything with the backup, so work done since then is removed. Granite saves a backup of what you have now first.

**Where is my exported file?** Select **Show in folder** on the message that appears after the export.

**How do I find this manual again?** Press **F1**, choose **Help > Granite manual**, or select the help icon in the header. Many pages also have a help button that opens the matching topic.`
      }
    ]
  }
];

/** Lower-case text of a section, for search. */
export function sectionText(topic, section) {
  const extra = (section.shortcuts ?? []).flat().join(' ');
  return `${topic.title} ${section.title} ${section.body} ${extra}`.replace(/[*`#>[\]()]/g, ' ').toLowerCase();
}
