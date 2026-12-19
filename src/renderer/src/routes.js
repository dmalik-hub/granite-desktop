// Pages reachable from the sidebar. Placeholder pages say which step fills them in.
import {
  Chat,
  Dashboard,
  Document,
  Email,
  Home,
  Help,
  Search,
  Settings,
  Task,
  Template,
  Time,
  Trophy,
  UserAvatar,
  UserFollow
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
  docs: { title: 'Docs', icon: Document, description: 'Wiki pages and documents inside your spaces.' },
  dashboards: { title: 'Dashboards', icon: Dashboard, description: 'Charts, workload and progress across spaces.' },
  goals: { title: 'Goals', icon: Trophy, description: 'Goals with progress targets linked to tasks.' },
  timesheets: { title: 'Timesheets', icon: Time, description: 'Time tracked per person, project and day.' },
  templates: { title: 'Templates', icon: Template, description: 'Saved task and project templates.' },
  search: { title: 'Search', icon: Search, description: 'Find tasks, docs and people.' },
  settings: { title: 'Settings', icon: Settings, description: 'Users, roles, the account holder profile and app preferences.' },
  help: { title: 'Help', icon: Help, description: 'Guides, keyboard shortcuts and how to get updates.' },
  profile: { title: 'Profile', icon: UserAvatar, description: 'Your personal profile and password.' }
};

export const TOP_NAV = ['home', 'inbox', 'replies', 'assigned-comments', 'my-tasks'];
export const BOTTOM_NAV = ['docs', 'dashboards', 'goals', 'timesheets'];
