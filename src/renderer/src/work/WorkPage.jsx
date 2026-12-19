import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  InlineNotification,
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
import { Add, Column, ListBulleted } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import { workMenuItems } from './workMenu.js';
import ListView from './ListView.jsx';
import BoardView from './BoardView.jsx';
import { api } from '../api.js';

const VIEWS = ['list', 'board'];
const viewKey = (scope) => `granite.view.${scope.type}.${scope.id}`;

/**
 * A space, folder or project: header with actions, then List and Board
 * views of every task inside it.
 */
export default function WorkPage({ route, user, navigate, dialogs, version }) {
  const scope = useMemo(() => ({ type: route.page, id: route.id }), [route.page, route.id]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState(() => localStorage.getItem(viewKey(scope)) ?? 'list');

  const load = useCallback(
    () =>
      api
        .work(scope)
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [scope]
  );
  useEffect(() => {
    load();
  }, [load, version]);

  const chooseView = (index) => {
    setView(VIEWS[index]);
    localStorage.setItem(viewKey(scope), VIEWS[index]);
  };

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
  const menu = workMenuItems(node, user, dialogs);
  const canCreateTask = user.permissions.includes('tasks.create') && data.access !== 'view' && data.projects.length > 0;
  const topLevel = data.tasks.filter((t) => !t.parentTaskId);
  const q = filter.trim().toLowerCase();
  const visible = q
    ? { ...data, tasks: data.tasks.filter((t) => t.title.toLowerCase().includes(q) || t.tags.some((g) => g.name.toLowerCase().includes(q))) }
    : data;

  const newTask = (extra = {}) =>
    dialogs.open({
      kind: 'create-task',
      projects: data.projects,
      projectId: data.project?.id,
      ...extra
    });

  const kindLabel = { space: data.space.kind === 'client' ? 'Client space' : 'Internal space', folder: 'Folder', project: 'Project' }[scope.type];
  const summary = [
    kindLabel,
    scope.type !== 'project' && `${data.projects.length} ${data.projects.length === 1 ? 'project' : 'projects'}`,
    `${topLevel.length} ${topLevel.length === 1 ? 'task' : 'tasks'}`,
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
          <p className="granite-type-body-compact-01 granite-muted">{summary.join(' · ')}</p>
        </div>
        <div className="granite-work__actions">
          {canCreateTask && (
            <Button renderIcon={Add} onClick={() => newTask()}>
              Add task
            </Button>
          )}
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
            </TabList>
            <Search
              id="work-filter"
              size="md"
              labelText="Filter tasks"
              placeholder="Filter by name or tag"
              closeButtonLabelText="Clear filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="granite-work__filter"
            />
          </div>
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
                />
              )}
            </TabPanel>
          </TabPanels>
        </Tabs>
      )}
    </div>
  );
}
