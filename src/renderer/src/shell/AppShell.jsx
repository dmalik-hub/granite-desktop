import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Content,
  Header,
  HeaderGlobalAction,
  HeaderGlobalBar,
  HeaderName,
  SkipToContent,
  Theme
} from '@carbon/react';
import { Help, Notification, Search as SearchIcon, StopFilledAlt, Time, UserAvatar } from '@carbon/icons-react';
import Sidebar from './Sidebar.jsx';
import CreateSpaceModal from './CreateSpaceModal.jsx';
import HomePage from '../pages/HomePage.jsx';
import PlaceholderPage from '../pages/PlaceholderPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';
import TemplatesPage from '../pages/TemplatesPage.jsx';
import DashboardsPage from '../pages/DashboardsPage.jsx';
import GoalsPage, { GoalPage } from '../pages/GoalsPage.jsx';
import TimesheetsPage from '../pages/TimesheetsPage.jsx';
import { TimerProvider, useTimer } from './timer.jsx';
import { clock } from '../work/format.js';
import WorkPage from '../work/WorkPage.jsx';
import TaskPage from '../work/TaskPage.jsx';
import { useWorkDialogs } from '../work/WorkDialogs.jsx';
import { workMenuItems } from '../work/workMenu.js';
import { api } from '../api.js';

/** Everything after sign-in: header, sidebar and the current page. */
export default function AppShell({ user, account, onSignOut }) {
  const [route, setRoute] = useState({ page: 'home' });
  const [sidebar, setSidebar] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const searchRef = useRef(null);

  const refresh = useCallback(() => api.sidebar().then(setSidebar).catch(console.error), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const canCreateSpace = user.permissions.includes('spaces.create');

  // Bumped after every create, rename or delete so open pages reload.
  const [version, setVersion] = useState(0);
  const routeRef = useRef(route);
  routeRef.current = route;

  const dialogs = useWorkDialogs((action, result) => {
    refresh();
    setVersion((v) => v + 1);
    const here = routeRef.current;
    if (action.kind === 'create-folder') setRoute({ page: 'folder', id: result.id });
    if (action.kind === 'create-project') setRoute({ page: 'project', id: result.id });
    if (action.kind === 'delete') {
      const { type, id } = action;
      if (type === 'space' && (here.page === 'space' ? here.id === id : true)) setRoute({ page: 'home' });
      if (type === 'folder') setRoute({ page: 'space', id: action.spaceId });
      if (type === 'project') {
        setRoute(action.folderId ? { page: 'folder', id: action.folderId } : { page: 'space', id: action.spaceId });
      }
      if (type === 'task' && here.page === 'task' && here.id === id) {
        setRoute(
          action.parentTaskId
            ? { page: 'task', id: action.parentTaskId, projectId: action.projectId }
            : { page: 'project', id: action.projectId }
        );
      }
    }
  });
  const menuItems = useCallback((node) => workMenuItems(node, user, dialogs), [user, dialogs]);

  // Commands from the native menu bar (File, View...).
  useEffect(
    () =>
      window.granite?.onMenuCommand(({ command, payload }) => {
        if (command === 'navigate') setRoute({ page: payload });
        if (command === 'new-space' && canCreateSpace) setCreateOpen(true);
        if (command === 'sign-out') onSignOut();
        if (command === 'focus-search') searchRef.current?.focus();
      }),
    [canCreateSpace, onSignOut]
  );

  const unread = sidebar?.counts?.inbox ?? 0;

  return (
    <TimerProvider>
      <Theme theme="g100">
        <Header aria-label="Granite">
          <SkipToContent />
          <HeaderName
            href="#"
            prefix=""
            onClick={(e) => {
              e.preventDefault();
              setRoute({ page: 'home' });
            }}
          >
            Granite
          </HeaderName>
          <HeaderGlobalBar>
            <HeaderTimer navigate={setRoute} />
            <HeaderGlobalAction aria-label="Search" onClick={() => searchRef.current?.focus()}>
              <SearchIcon size={20} />
            </HeaderGlobalAction>
            <HeaderGlobalAction
              aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
              isActive={route.page === 'inbox'}
              onClick={() => setRoute({ page: 'inbox' })}
              className={unread ? 'granite-has-unread' : undefined}
            >
              <Notification size={20} />
            </HeaderGlobalAction>
            <HeaderGlobalAction aria-label="Help" isActive={route.page === 'help'} onClick={() => setRoute({ page: 'help' })}>
              <Help size={20} />
            </HeaderGlobalAction>
            <HeaderGlobalAction
              aria-label="Profile"
              tooltipAlignment="end"
              isActive={route.page === 'profile'}
              onClick={() => setRoute({ page: 'profile' })}
            >
              <UserAvatar size={20} />
            </HeaderGlobalAction>
          </HeaderGlobalBar>
        </Header>
      </Theme>

      <Sidebar
        user={user}
        account={account}
        sidebar={sidebar}
        route={route}
        navigate={setRoute}
        onCreateSpace={() => setCreateOpen(true)}
        searchRef={searchRef}
        menuItems={menuItems}
      />

      <Theme theme="g10" className="granite-main">
        <Content id="main-content" className="granite-content">
          <Page
            route={route}
            user={user}
            account={account}
            sidebar={sidebar}
            onSignOut={onSignOut}
            navigate={setRoute}
            dialogs={dialogs}
            version={version}
          />
        </Content>
      </Theme>

      {dialogs.element}

      <CreateSpaceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(space) => {
          setCreateOpen(false);
          refresh();
          setRoute({ page: 'space', id: space.id });
        }}
      />
    </TimerProvider>
  );
}

/** Running timer in the header: elapsed time, open the task, stop. */
function HeaderTimer({ navigate }) {
  const { timer, elapsed, stop } = useTimer();
  if (!timer) return null;
  return (
    <>
      <span className="granite-header-timer" aria-hidden="true">
        {clock(elapsed)}
      </span>
      <HeaderGlobalAction
        aria-label={`Timer running on ${timer.taskTitle}. Open the task`}
        onClick={() => navigate({ page: 'task', id: timer.taskId, projectId: timer.projectId })}
      >
        <Time size={20} />
      </HeaderGlobalAction>
      <HeaderGlobalAction aria-label="Stop timer" onClick={() => stop().catch(console.error)}>
        <StopFilledAlt size={20} />
      </HeaderGlobalAction>
    </>
  );
}

function Page({ route, user, account, onSignOut, navigate, dialogs, version }) {
  if (route.page === 'home') return <HomePage user={user} account={account} />;
  if (route.page === 'profile') {
    return <ProfilePage user={user} account={account} onSignOut={onSignOut} navigate={navigate} />;
  }
  if (route.page === 'templates') return <TemplatesPage key={version} navigate={navigate} />;
  if (route.page === 'dashboards') return <DashboardsPage key={version} route={route} user={user} navigate={navigate} />;
  if (route.page === 'goals') return <GoalsPage key={version} user={user} navigate={navigate} />;
  if (route.page === 'goal') return <GoalPage key={route.id} route={route} user={user} navigate={navigate} />;
  if (route.page === 'timesheets') return <TimesheetsPage key={version} user={user} navigate={navigate} />;
  if (['space', 'folder', 'project'].includes(route.page)) {
    return <WorkPage key={`${route.page}:${route.id}`} route={route} user={user} navigate={navigate} dialogs={dialogs} version={version} />;
  }
  if (route.page === 'task') {
    return <TaskPage key={route.id} route={route} user={user} navigate={navigate} dialogs={dialogs} version={version} />;
  }
  return <PlaceholderPage key={route.page} pageKey={route.page} query={route.query} navigate={navigate} />;
}
