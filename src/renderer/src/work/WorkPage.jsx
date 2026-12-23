import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  InlineNotification,
  Link,
  OverflowMenu,
  OverflowMenuItem,
  Search,
  SkeletonText,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Tile
} from '@carbon/react';
import { Add, Calendar, Column, ListBulleted, Roadmap } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import { workMenuItems } from './workMenu.js';
import ListView from './ListView.jsx';
import BoardView from './BoardView.jsx';
import CalendarView from './CalendarView.jsx';
import TimelineView from './TimelineView.jsx';
import CustomFieldsModal from './CustomFieldsModal.jsx';
import FilterBar, { EMPTY_FILTERS, applyFilters, filtersActive } from './FilterBar.jsx';
import AutomationsModal from './AutomationsModal.jsx';
import ImportModal from './ImportModal.jsx';
import { useTimer } from '../shell/timer.jsx';
import { formatDuration } from './format.js';
import { api } from '../api.js';
import HelpLink from '../manual/HelpLink.jsx';

const VIEWS = ['list', 'board', 'calendar', 'timeline'];
const viewKey = (scope) => `granite.view.${scope.type}.${scope.id}`;

/**
 * A space, folder or project: header with actions, then List and Board
 * views of every task inside it.
 */
export default function WorkPage({ route, user, navigate, dialogs, version, exportCsv }) {
  const scope = useMemo(() => ({ type: route.page, id: route.id }), [route.page, route.id]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [view, setView] = useState(() => {
    const saved = localStorage.getItem(viewKey(scope));
    return VIEWS.includes(saved) ? saved : 'list';
  });
  const [fieldsOpen, setFieldsOpen] = useState(false);

  const load = useCallback(
    () =>
      api
        .work(scope)
        .then((d) => {
          setData({ ...d, loadedAt: Date.now() });
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [scope]
  );
  const { changes } = useTimer();
  useEffect(() => {
    load();
  }, [load, version, changes]);

  const chooseLayout = (name) => {
    if (!VIEWS.includes(name)) return;
    setView(name);
    localStorage.setItem(viewKey(scope), name);
  };
  const chooseView = (index) => chooseLayout(VIEWS[index]);

  /** Saves a change to a task, showing it at once and undoing it on error. */
  const updateTask = useCallback(
    async (id, patch) => {
      setData((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
      try {
        await api.updateTask(id, patch);
        load();
      } catch (e) {
        setError(e.message);
        load();
      }
    },
    [load]
  );

  const createTask = useCallback(
    async (input) => {
      try {
        await api.createTask(input);
        await load();
        return true;
      } catch (e) {
        setError(e.message);
        return false;
      }
    },
    [load]
  );

  if (!data) {
    return error ? (
      <InlineNotification kind="error" title="Could not open this page" subtitle={error} hideCloseButton />
    ) : (
      <SkeletonText heading width="40%" />
    );
  }

  const title = data.project?.name ?? data.folder?.name ?? data.space.name;
  const node = {
    type: scope.type,
    id: scope.id,
    name: title,
    spaceId: data.space.id,
    folderId: data.folder?.id ?? null
  };
  const can = (key) => user.permissions.includes(key);
  const menu = [
    ...(can('custom_fields.manage') && data.access !== 'view' ? [{ label: 'Custom fields…', onClick: () => setFieldsOpen(true) }] : []),
    ...(can('automations.manage') && data.access !== 'view' ? [{ label: 'Automations…', onClick: () => setAutomationsOpen(true) }] : []),
    ...(can('data.export') ? [{ label: 'Export tasks to CSV…', onClick: () => exportCsv?.(() => api.exportTasks(scope)) }] : []),
    ...(scope.type === 'project' && can('data.import') && can('tasks.create') && data.access !== 'view'
      ? [{ label: 'Import tasks from CSV…', onClick: () => setImportOpen(true) }]
      : []),
    ...(scope.type === 'project' && can('templates.manage')
      ? [{ label: 'Save as template…', onClick: () => dialogs.open({ kind: 'save-template', type: 'project', id: scope.id, name: title }) }]
      : []),
    ...workMenuItems(node, user, dialogs)
  ];
  // Field locations offered when adding a field here: this page, then outwards.
  const locations = [
    data.project && { type: 'project', id: data.project.id, name: data.project.name },
    data.folder && { type: 'folder', id: data.folder.id, name: data.folder.name },
    { type: 'space', id: data.space.id, name: data.space.name },
    { type: 'workspace', id: null, name: 'Whole workspace' }
  ].filter(Boolean);
  const canCreateTask = user.permissions.includes('tasks.create') && data.access !== 'view' && data.projects.length > 0;
  const topLevel = data.tasks.filter((t) => !t.parentTaskId);
  const q = filtersActive(filters);
  const visible = applyFilters(data, filters);

  const newTask = (extra = {}) =>
    dialogs.open({
      kind: 'create-task',
      projects: data.projects,
      projectId: data.project?.id,
      ...extra
    });

  const sum = (key) => data.tasks.reduce((n, t) => n + (t[key] ?? 0), 0);
  const [tracked, billable, estimate] = [sum('trackedSeconds'), sum('billableSeconds'), sum('timeEstimateMinutes') * 60];
  const kindLabel = { space: data.space.kind === 'client' ? 'Client space' : 'Internal space', folder: 'Folder', project: 'Project' }[scope.type];
  const summary = [
    kindLabel,
    scope.type !== 'project' && `${data.projects.length} ${data.projects.length === 1 ? 'project' : 'projects'}`,
    `${topLevel.length} ${topLevel.length === 1 ? 'task' : 'tasks'}`,
    tracked > 0 && `${formatDuration(tracked)}${estimate ? ` of ${formatDuration(estimate)}` : ''} tracked`,
    billable > 0 && `${formatDuration(billable)} billable`,
    data.access === 'view' && 'View only'
  ].filter(Boolean);

  return (
    <div className="granite-page granite-work">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        {scope.type !== 'space' && <CrumbLink onClick={() => navigate({ page: 'space', id: data.space.id })}>{data.space.name}</CrumbLink>}
        {scope.type === 'project' && data.folder && (
          <CrumbLink onClick={() => navigate({ page: 'folder', id: data.folder.id })}>{data.folder.name}</CrumbLink>
        )}
        <BreadcrumbItem isCurrentPage>{title}</BreadcrumbItem>
      </Breadcrumb>

      <div className="granite-work__head">
        <div>
          <h1 className="granite-page__title">{title}</h1>
          <p className="granite-type-body-compact-01 granite-muted">
            {summary.join(' · ')}
            {data.client && (
              <>
                {' · Client: '}
                <Link
                  href="#"
                  inline
                  onClick={(e) => {
                    e.preventDefault();
                    navigate({ page: 'client', id: data.client.id });
                  }}
                >
                  {data.client.name}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="granite-work__actions">
          {canCreateTask && (
            <Button renderIcon={Add} onClick={() => newTask()}>
              Add task
            </Button>
          )}
          <HelpLink topic="spaces" navigate={navigate} />
          {menu.length > 0 && (
            <OverflowMenu aria-label={`${title} actions`} iconDescription={`${title} actions`} flipped size="lg">
              {menu
                .filter((m) => m !== 'divider')
                .map((m, i, all) => (
                  <OverflowMenuItem
                    key={m.label}
                    itemText={m.label}
                    isDelete={m.kind === 'danger'}
                    hasDivider={m.kind === 'danger' && i > 0 && all[i - 1].kind !== 'danger'}
                    onClick={m.onClick}
                  />
                ))}
            </OverflowMenu>
          )}
        </div>
      </div>

      {error && (
        <InlineNotification
          kind="error"
          title="That change was not saved"
          subtitle={error}
          lowContrast
          onClose={() => setError(null)}
          className="granite-gap"
        />
      )}

      {data.projects.length === 0 ? (
        <Tile className="granite-empty">
          <ListBulleted size={32} className="granite-empty__icon" aria-hidden="true" />
          <h2 className="granite-type-heading-03">No projects yet</h2>
          <p className="granite-type-body-01">
            Tasks live in projects. Create a project{scope.type === 'space' ? ' here or in a folder' : ''} to start adding tasks.
          </p>
          {user.permissions.includes('projects.create') && data.access !== 'view' && (
            <Button
              kind="tertiary"
              renderIcon={Add}
              onClick={() => dialogs.open({ kind: 'create-project', spaceId: data.space.id, folderId: data.folder?.id })}
            >
              New project
            </Button>
          )}
        </Tile>
      ) : (
        <Tabs selectedIndex={Math.max(0, VIEWS.indexOf(view))} onChange={({ selectedIndex }) => chooseView(selectedIndex)}>
          <div className="granite-work__bar">
            <TabList aria-label="Views">
              <Tab renderIcon={ListBulleted}>List</Tab>
              <Tab renderIcon={Column}>Board</Tab>
              <Tab renderIcon={Calendar}>Calendar</Tab>
              <Tab renderIcon={Roadmap}>Timeline</Tab>
            </TabList>
            <Search
              id="work-filter"
              size="md"
              labelText="Filter tasks"
              placeholder="Filter by name or tag"
              closeButtonLabelText="Clear filter"
              value={filters.text}
              onChange={(e) => setFilters((f) => ({ ...f, text: e.target.value }))}
              className="granite-work__filter"
            />
          </div>
          <FilterBar
            scope={scope}
            data={data}
            user={user}
            filters={filters}
            onFilters={setFilters}
            layout={view}
            onLayout={chooseLayout}
          />
          <TabPanels>
            <TabPanel className="granite-work__panel">
              {view === 'list' && (
                <ListView
                  data={visible}
                  filtered={!!q}
                  canCreate={canCreateTask}
                  showProject={scope.type !== 'project'}
                  onOpen={(t) => navigate({ page: 'task', id: t.id, projectId: t.projectId })}
                  onCreate={createTask}
                  onNewTask={newTask}
                  onUpdate={updateTask}
                  dialogs={dialogs}
                />
              )}
            </TabPanel>
            <TabPanel className="granite-work__panel">
              {view === 'board' && (
                <BoardView
                  data={visible}
                  canCreate={canCreateTask}
                  showProject={scope.type !== 'project'}
                  onOpen={(t) => navigate({ page: 'task', id: t.id, projectId: t.projectId })}
                  onNewTask={newTask}
                  onUpdate={updateTask}
                  dialogs={dialogs}
                />
              )}
            </TabPanel>
            <TabPanel className="granite-work__panel">
              {view === 'calendar' && (
                <CalendarView
                  data={visible}
                  canCreate={canCreateTask}
                  onOpen={(t) => navigate({ page: 'task', id: t.id, projectId: t.projectId })}
                  onNewTask={newTask}
                  onUpdate={updateTask}
                  dialogs={dialogs}
                />
              )}
            </TabPanel>
            <TabPanel className="granite-work__panel">
              {view === 'timeline' && (
                <TimelineView
                  data={visible}
                  showProject={scope.type !== 'project'}
                  onOpen={(t) => navigate({ page: 'task', id: t.id, projectId: t.projectId })}
                  onUpdate={updateTask}
                  dialogs={dialogs}
                />
              )}
            </TabPanel>
          </TabPanels>
        </Tabs>
      )}

      <CustomFieldsModal
        open={fieldsOpen}
        fields={data.fields}
        locations={locations}
        canManageWorkspace={can('spaces.manage')}
        onClose={() => setFieldsOpen(false)}
        onChanged={load}
      />
      {automationsOpen && (
        <AutomationsModal scope={scope} title={title} onClose={() => setAutomationsOpen(false)} />
      )}
      {importOpen && (
        <ImportModal
          projectId={scope.id}
          title={title}
          onClose={() => setImportOpen(false)}
          onImported={load}
        />
      )}
    </div>
  );
}
