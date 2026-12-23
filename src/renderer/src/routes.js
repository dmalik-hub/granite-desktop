// Pages reachable from the sidebar. Placeholder pages say which step fills them in.
import {
  Chat,
  Dashboard,
  Document,
  Email,
  Enterprise,
  Grid,
  Home,
  Help,
  Receipt,
  Report,
  Search,
  Settings,
  Task,
  TaskApproved,
  Template,
  Time,
  TrashCan,
  Trophy,
  UserAvatar,
  UserFollow,
  UserMultiple
} from '@carbon/icons-react';

export const PAGES = {
  home: { title: 'Home', icon: Home },
  inbox: { title: 'Inbox', icon: Email, description: 'Notifications about tasks you follow, assignments and mentions.' },
  replies: { title: 'Replies', icon: Chat, description: 'Replies to your comments and threads you take part in.' },
  'assigned-comments': {
    title: 'Assigned comments',
    icon: UserFollow,
    description: 'Comments assigned to you as action items.'
  },
  'my-tasks': { title: 'My Tasks', icon: Task, description: 'Every task assigned to you, across all spaces.' },
  clients: { title: 'Clients', icon: Enterprise, description: 'Client records, contacts and the work linked to them.' },
  invoices: { title: 'Invoices', icon: Receipt, description: 'Invoices from tracked time or fixed prices.' },
  docs: { title: 'Docs', icon: Document, description: 'Wiki pages and documents inside your spaces.' },
  dashboards: { title: 'Dashboards', icon: Dashboard, description: 'Charts, workload and progress across spaces.' },
  goals: { title: 'Goals', icon: Trophy, description: 'Goals with progress targets linked to tasks.' },
  timesheets: { title: 'Timesheets', icon: Time, description: 'A week of tracked time per task and day.' },
  'team-timesheets': { title: 'All timesheets', icon: UserMultiple, description: 'Everyone’s week, with capacity and approval status.' },
  'timesheet-approvals': { title: 'Approvals', icon: TaskApproved, description: 'Submitted timesheets to approve or send back.' },
  'time-report': { title: 'Time report', icon: Report, description: 'Tracked, billable and estimated time in groups.' },
  'deleted-time': { title: 'Recently deleted', icon: TrashCan, description: 'Time entries deleted in the last 30 days.' },
  templates: { title: 'Templates', icon: Template, description: 'Saved task and project templates.' },
  search: { title: 'Search', icon: Search, description: 'Find tasks, docs and people.' },
  settings: { title: 'Settings', icon: Settings, description: 'Users, roles, the account holder profile and app preferences.' },
  help: { title: 'Granite manual', icon: Help, description: 'How to use Granite: guides, keyboard shortcuts and how to get updates.' },
  profile: { title: 'Profile', icon: UserAvatar, description: 'Your personal profile and password.' }
};

export const TOP_NAV = ['home', 'inbox', 'replies', 'assigned-comments', 'my-tasks'];

// Icon rail (ClickUp-style): each area opens its own list in the panel beside it.
// `page` is where clicking the area's icon goes; Spaces only switches the panel.
// `permission` hides the area from roles without it.
export const AREAS = [
  { key: 'home', label: 'Home', icon: Home, page: 'home' },
  { key: 'spaces', label: 'Spaces', icon: Grid, page: null },
  { key: 'clients', label: 'Clients', icon: Enterprise, page: 'clients', permission: 'clients.view' },
  { key: 'docs', label: 'Docs', icon: Document, page: 'docs' },
  { key: 'dashboards', label: 'Dashboards', icon: Dashboard, page: 'dashboards' },
  { key: 'goals', label: 'Goals', icon: Trophy, page: 'goals' },
  { key: 'timesheets', label: 'Timesheets', icon: Time, page: 'timesheets' }
];

const AREA_OF_PAGE = {
  home: 'home',
  inbox: 'home',
  replies: 'home',
  'assigned-comments': 'home',
  'my-tasks': 'home',
  space: 'spaces',
  folder: 'spaces',
  project: 'spaces',
  task: 'spaces',
  clients: 'clients',
  client: 'clients',
  'client-report': 'clients',
  invoices: 'clients',
  invoice: 'clients',
  docs: 'docs',
  doc: 'docs',
  dashboards: 'dashboards',
  goals: 'goals',
  goal: 'goals',
  timesheets: 'timesheets',
  'team-timesheets': 'timesheets',
  'timesheet-approvals': 'timesheets',
  'time-report': 'timesheets',
  'deleted-time': 'timesheets'
};

/** The rail area a page belongs to, or null for pages outside the rail (search, profile, settings...). */
export const areaOf = (page) => AREA_OF_PAGE[page] ?? null;
