import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionableNotification, Content, Header, HeaderGlobalAction, HeaderGlobalBar, HeaderName, SkipToContent, Theme, ToastNotification, Grid, Column } from '@carbon/react';
import { Help, Notification, Search as SearchIcon, StopFilledAlt, Time, UserAvatar } from '@carbon/icons-react';
import Sidebar from './Sidebar.jsx';
import Rail from './Rail.jsx';
import { areaOf } from '../routes.js';
import CreateSpaceModal from './CreateSpaceModal.jsx';
import HomePage from '../pages/HomePage.jsx';
import PlaceholderPage from '../pages/PlaceholderPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';
import TemplatesPage from '../pages/TemplatesPage.jsx';
import DashboardsPage from '../pages/DashboardsPage.jsx';
import GoalsPage, { GoalPage } from '../pages/GoalsPage.jsx';
import ClientsPage, { ClientPage } from '../pages/ClientsPage.jsx';
import ClientReportPage from '../reports/ClientReportPage.jsx';
import InvoicesPage from '../invoices/InvoicesPage.jsx';
import InvoicePage from '../invoices/InvoicePage.jsx';
import TimesheetsPage from '../pages/TimesheetsPage.jsx';
import TeamTimesheetsPage from '../pages/TeamTimesheetsPage.jsx';
import TimesheetApprovalsPage from '../pages/TimesheetApprovalsPage.jsx';
import TimeReportPage from '../pages/TimeReportPage.jsx';
import DeletedTimePage from '../pages/DeletedTimePage.jsx';
import TimeDialogs from '../time/TimeDialogs.jsx';
import { Clock } from '../time/bits.jsx';
import { AssignedCommentsPage, InboxPage, RepliesPage } from '../pages/InboxPages.jsx';
import MyTasksPage from '../pages/MyTasksPage.jsx';
import SearchPage from '../pages/SearchPage.jsx';
import DocsPage from '../pages/DocsPage.jsx';
import ManualPage from '../manual/ManualPage.jsx';
import { TimerProvider, useTimer } from './timer.jsx';
import { AppearanceProvider } from './appearance.jsx';
import SettingsPage from '../pages/SettingsPage.jsx';
import WorkPage from '../work/WorkPage.jsx';
import TaskPage from '../work/TaskPage.jsx';
import { useWorkDialogs } from '../work/WorkDialogs.jsx';
import { workMenuItems } from '../work/workMenu.js';
import { api } from '../api.js';
import logoUrl from '../assets/logo.svg';

/** Everything after sign-in: header, sidebar and the current page. */
export default function AppShell({ user, account, onSignOut, onRefresh }) {
  const [route, setRoute] = useState({ page: 'home' });
  const [sidebar, setSidebar] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const searchRef = useRef(null);

  // Icon rail area: follows the page (a project opens Spaces, a doc opens Docs...);
  // pages outside the rail (search, profile, settings) keep the current area.
  const [area, setArea] = useState('home');
  useEffect(() => {
    const next = areaOf(route.page);
    if (next) setArea(next);
  }, [route.page]);
  const pickArea = (a) => {
    setArea(a.key);
    if (a.page) setRoute({ page: a.page });
  };
  // The search box lives in the Home panel: open it, then focus the box.
  const [searchTick, setSearchTick] = useState(0);
  const focusSearch = useCallback(() => {
    setArea('home');
    setSearchTick((t) => t + 1);
  }, []);
  useEffect(() => {
    if (searchTick) searchRef.current?.focus();
  }, [searchTick]);
  // Bumped when docs, goals or dashboards change, so the panel's list reloads.
  const [listsKey, setListsKey] = useState(0);
  const listsChanged = useCallback(() => setListsKey((k) => k + 1), []);

  const refresh = useCallback(() => api.sidebar().then(setSidebar).catch(console.error), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const canCreateSpace = user.permissions.includes('spaces.create');

  // Bumped after every create, rename or delete so open pages reload.
  const [version, setVersion] = useState(0);
  const workChanged = useCallback(() => {
    refresh();
    setVersion((v) => v + 1);
  }, [refresh]);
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

  // Inbox refresh: bumped when the main process adds notifications.
  const [inboxKey, setInboxKey] = useState(0);
  // Message after an export (CSV, or a report or invoice as PDF).
  const [toast, setToast] = useState(null);
  const exportCsv = useCallback(async (run) => {
    try {
      const result = await run();
      if (result?.saved) {
        const subtitle = result.rowCount === undefined ? `Saved as ${result.fileName}.` : `${result.rowCount} rows saved to ${result.fileName}.`;
        setToast({ kind: 'success', title: 'Export saved', subtitle, reveal: true });
      }
    } catch (e) {
      setToast({ kind: 'error', title: 'Export failed', subtitle: e.message });
    }
  }, []);

  // Commands from the native menu bar (File, View...).
  useEffect(
    () =>
      window.granite?.onMenuCommand(({ command, payload }) => {
        if (command === 'navigate') {
          if (payload === 'clients' && !user.permissions.includes('clients.view')) {
            setToast({ kind: 'info', title: 'Clients', subtitle: 'Your role cannot see clients.' });
          } else setRoute({ page: payload });
        }
        if (command === 'open-manual') setRoute({ page: 'help', topic: payload?.topic });
        if (command === 'new-space' && canCreateSpace) setCreateOpen(true);
        if (command === 'sign-out') onSignOut();
        if (command === 'focus-search') focusSearch();
        if (command === 'inbox-changed') {
          refresh();
          setInboxKey((k) => k + 1);
        }
        if (command === 'open-timesheet' && payload) {
          const [personId, weekStart] = payload.split('|');
          setRoute({ page: 'timesheets', personId, weekStart });
        }
        if (command === 'open-task' && payload) setRoute({ page: 'task', id: payload.taskId ?? payload, projectId: payload.projectId });
        if (command === 'export-tasks') exportCsv(() => api.exportTasks({ type: 'all' }));
        if (command === 'export-time') exportCsv(() => api.exportTime({}));
        if (command === 'open-backup') {
          if (user.permissions.includes('backup.manage')) setRoute({ page: 'settings', tab: 'backup', at: Date.now() });
          else setToast({ kind: 'info', title: 'Backup and restore', subtitle: 'Only the Owner and Admins can back up or restore Granite.' });
        }
      }),
    [canCreateSpace, onSignOut, refresh, exportCsv, focusSearch, user]
  );

  const unread = sidebar?.counts?.inbox ?? 0;

  return (
    <AppearanceProvider user={user}>
    <TimerProvider user={user}>
      {/* The header stays Gray 100 in every theme: Carbon's inline-theming example
          of a high-contrast UI shell (carbon-website elements/color/usage.mdx). */}
      <Theme theme="g100">
        <Header aria-label="Granite">
          <SkipToContent />
          <HeaderName
            className="granite-header-name"
            href="#"
            prefix=""
            onClick={(e) => {
              e.preventDefault();
              setRoute({ page: 'home' });
            }}
          >
            <img src={logoUrl} alt="" width={20} height={20} className="granite-header-logo" />
            Granite
          </HeaderName>
          <HeaderGlobalBar>
            <HeaderTimer />
            <HeaderGlobalAction aria-label="Search" onClick={focusSearch}>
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

      <Rail user={user} area={area} onPick={pickArea} />
      <Sidebar
        user={user}
        account={account}
        sidebar={sidebar}
        area={area}
        listsKey={`${listsKey}:${version}`}
        route={route}
        navigate={setRoute}
        onCreateSpace={() => setCreateOpen(true)}
        searchRef={searchRef}
        menuItems={menuItems}
      />

      <div className="granite-main">
        <Content id="main-content" className="granite-content">
          {/* Every page sits on Carbon's 2x Grid; layouts inside pages are subgrids. */}
          <Grid>
            <Column sm={4} md={8} lg={16}>
          <Page
            route={route}
            user={user}
            account={account}
            sidebar={sidebar}
            onSignOut={onSignOut}
            onRefresh={onRefresh}
            navigate={setRoute}
            dialogs={dialogs}
            version={version}
            inboxKey={inboxKey}
            onCountsChanged={refresh}
            onListsChanged={listsChanged}
            onWorkChanged={workChanged}
            exportCsv={exportCsv}
          />
            </Column>
          </Grid>
        </Content>
      </div>

      {dialogs.element}
      <TimeDialogs user={user} navigate={setRoute} />

      {toast && (
        <div className="granite-toast">
          {/* Carbon: a toast can't hold a button, so one with an action is an
              ActionableNotification, which stays until it is dismissed
              (carbon-website components/notification/usage.mdx, "Actionable"). */}
          {toast.reveal ? (
            <ActionableNotification
              key={toast.subtitle}
              kind={toast.kind}
              title={toast.title}
              subtitle={toast.subtitle}
              actionButtonLabel="Show in folder"
              onActionButtonClick={() => api.showExport()}
              onClose={() => setToast(null)}
            />
          ) : (
            <ToastNotification key={toast.subtitle} kind={toast.kind} title={toast.title} subtitle={toast.subtitle} onClose={() => setToast(null)} />
          )}
        </div>
      )}

      <CreateSpaceModal
        user={user}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(space) => {
          setCreateOpen(false);
          refresh();
          setRoute({ page: 'space', id: space.id });
        }}
      />
    </TimerProvider>
    </AppearanceProvider>
  );
}

/** Track time in the header: opens the dialog; a running timer shows its clock and a stop button. */
function HeaderTimer() {
  const { timer, canTrack, stop, openTrack } = useTimer();
  useEffect(
    () =>
      window.granite?.onMenuCommand(({ command }) => {
        if (command === 'track-time' && canTrack) openTrack();
      }),
    [canTrack, openTrack]
  );
  if (!canTrack) return null;
  return (
    <>
      {timer && (
        <span className="granite-header-timer" aria-hidden="true">
          <Clock startedAt={timer.startedAt} />
        </span>
      )}
      <HeaderGlobalAction aria-label={timer ? `Timer running on ${timer.taskTitle ?? 'no task'}` : 'Track time'} onClick={openTrack}>
        <Time size={20} />
      </HeaderGlobalAction>
      {timer && (
        <HeaderGlobalAction aria-label="Stop timer" onClick={stop}>
          <StopFilledAlt size={20} />
        </HeaderGlobalAction>
      )}
    </>
  );
}

function Page({ route, user, account, onSignOut, onRefresh, navigate, dialogs, version, inboxKey, onCountsChanged, onListsChanged, onWorkChanged, exportCsv }) {
  if (route.page === 'home') return <HomePage key={version} user={user} account={account} navigate={navigate} />;
  if (route.page === 'inbox') return <InboxPage navigate={navigate} onCountsChanged={onCountsChanged} refreshKey={inboxKey} />;
  if (route.page === 'replies') return <RepliesPage key={inboxKey} navigate={navigate} />;
  if (route.page === 'assigned-comments') return <AssignedCommentsPage key={inboxKey} navigate={navigate} onCountsChanged={onCountsChanged} />;
  if (route.page === 'my-tasks') return <MyTasksPage key={`${version}:${inboxKey}`} navigate={navigate} />;
  if (route.page === 'search') return <SearchPage key={route.query ?? ''} route={route} navigate={navigate} />;
  if (route.page === 'docs' || route.page === 'doc') return <DocsPage key={version} route={route} navigate={navigate} onListsChanged={onListsChanged} />;
  if (route.page === 'profile') {
    return <ProfilePage user={user} onSignOut={onSignOut} onRefresh={onRefresh} navigate={navigate} />;
  }
  if (route.page === 'settings') {
    return <SettingsPage key={route.tab ?? ''} user={user} route={route} navigate={navigate} onRefresh={onRefresh} />;
  }
  if (route.page === 'help') return <ManualPage route={route} navigate={navigate} />;
  if (route.page === 'templates') return <TemplatesPage key={version} navigate={navigate} />;
  if (route.page === 'dashboards') return <DashboardsPage key={version} route={route} user={user} navigate={navigate} onListsChanged={onListsChanged} />;
  if (route.page === 'goals') return <GoalsPage key={version} route={route} user={user} navigate={navigate} onListsChanged={onListsChanged} />;
  if (route.page === 'goal') return <GoalPage key={route.id} route={route} user={user} navigate={navigate} onListsChanged={onListsChanged} />;
  if (route.page === 'clients') return <ClientsPage key={version} route={route} user={user} navigate={navigate} onListsChanged={onListsChanged} />;
  if (route.page === 'client') {
    return <ClientPage key={route.id} route={route} user={user} navigate={navigate} version={version} onListsChanged={onListsChanged} onWorkChanged={onWorkChanged} />;
  }
  if (route.page === 'client-report') return <ClientReportPage key={route.id} route={route} user={user} navigate={navigate} version={version} exportFile={exportCsv} />;
  if (route.page === 'invoices') return <InvoicesPage key={version} route={route} navigate={navigate} />;
  if (route.page === 'invoice') return <InvoicePage key={route.id} route={route} user={user} navigate={navigate} exportFile={exportCsv} />;
  if (route.page === 'timesheets') {
    return <TimesheetsPage key={`${route.personId}:${route.weekStart}`} route={route} user={user} navigate={navigate} exportCsv={exportCsv} />;
  }
  if (route.page === 'team-timesheets') return <TeamTimesheetsPage navigate={navigate} />;
  if (route.page === 'timesheet-approvals') return <TimesheetApprovalsPage navigate={navigate} onListsChanged={onListsChanged} />;
  if (route.page === 'time-report') return <TimeReportPage user={user} navigate={navigate} exportCsv={exportCsv} />;
  if (route.page === 'deleted-time') return <DeletedTimePage navigate={navigate} />;
  if (['space', 'folder', 'project'].includes(route.page)) {
    return (
      <WorkPage
        key={`${route.page}:${route.id}`}
        route={route}
        user={user}
        navigate={navigate}
        dialogs={dialogs}
        version={version}
        exportCsv={exportCsv}
      />
    );
  }
  if (route.page === 'task') {
    return <TaskPage key={route.id} route={route} user={user} navigate={navigate} dialogs={dialogs} version={version} />;
  }
  return <PlaceholderPage key={route.page} pageKey={route.page} query={route.query} navigate={navigate} />;
}
