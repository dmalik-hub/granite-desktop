import {
  Dropdown,
  IconButton,
  Search,
  SideNav,
  SideNavDivider,
  SideNavItems,
  SideNavLink,
  SideNavMenu,
  SideNavMenuItem,
  Tag
} from '@carbon/react';
import { useEffect, useState } from 'react';
import { Add, Settings, Star } from '@carbon/icons-react';
import { PAGES, TOP_NAV } from '../routes.js';
import { DocTree } from '../pages/DocsPage.jsx';
import { api } from '../api.js';
import SpacesTree, { nodeId } from './SpacesTree.jsx';

const AREA_TITLES = { home: 'Home', spaces: 'Spaces', clients: 'Clients', docs: 'Docs', dashboards: 'Dashboards', goals: 'Goals', timesheets: 'Timesheets' };
import Initials from './Initials.jsx';

const BADGES = { inbox: 'inbox', 'assigned-comments': 'assignedComments' };

/**
 * Left panel beside the icon rail. Its content follows the rail's area:
 * Home (switcher, search, Home links, Favorites), Spaces (tree), Clients, Docs, Dashboards,
 * Goals or Timesheets. The profile footer stays in every area.
 */
export default function Sidebar({ user, account, sidebar, area, route, navigate, onCreateSpace, searchRef, menuItems, listsKey }) {
  const workspace = { id: 'local', label: account?.businessName ?? 'My workspace' };
  const currentNode = ['space', 'folder', 'project'].includes(route.page)
    ? nodeId(route.page, route.id)
    : route.page === 'task' && route.projectId
      ? nodeId('project', route.projectId)
      : null;
  const canCreateSpace = user.permissions.includes('spaces.create');
  const lists = useAreaList(area, listsKey);
  const currentClients = lists.clients?.filter((c) => !c.archivedAt);

  const link = (key) => {
    const page = PAGES[key];
    const count = BADGES[key] ? sidebar?.counts?.[BADGES[key]] : 0;
    return (
      <SideNavLink
        key={key}
        href="#"
        renderIcon={page.icon}
        isActive={route.page === key}
        onClick={(e) => {
          e.preventDefault();
          navigate({ page: key });
        }}
      >
        <span className="granite-navlabel">
          {page.title}
          {count > 0 && (
            <Tag size="sm" type="blue" className="granite-navcount">
              {count}
            </Tag>
          )}
        </span>
      </SideNavLink>
    );
  };

  // "All docs", "All goals"...: the area's own page, then its items.
  const allLink = (key) => (
    <SideNavLink
      href="#"
      renderIcon={PAGES[key].icon}
      isActive={route.page === key && !route.id}
      onClick={(e) => {
        e.preventDefault();
        navigate({ page: key });
      }}
    >
      {`All ${PAGES[key].title.toLowerCase()}`}
    </SideNavLink>
  );
  const itemLink = (page, item, active = route.page === page && route.id === item.id) => (
    <SideNavLink
      key={item.id}
      href="#"
      isActive={active}
      onClick={(e) => {
        e.preventDefault();
        navigate({ page, id: item.id });
      }}
    >
      {item.name}
    </SideNavLink>
  );
  const header = (title, action) => (
    <div className="granite-panel__header">
      <span className="granite-type-label-01">{title}</span>
      {action}
    </div>
  );
  const addButton = (label, onClick) => (
    <IconButton kind="ghost" size="sm" label={label} align="right" onClick={onClick}>
      <Add />
    </IconButton>
  );
  const empty = (text) => <li className="granite-sidenav__empty granite-panel__empty">{text}</li>;

  return (
    <SideNav aria-label={`${AREA_TITLES[area] ?? 'Main'} navigation`} expanded isFixedNav isChildOfHeader className="granite-sidenav">
      {area === 'home' && (
        <div className="granite-sidenav__top">
          <Dropdown
            id="workspace-switcher"
            titleText="Workspace"
            hideLabel
            label="Workspace"
            items={[workspace]}
            selectedItem={workspace}
            itemToString={(item) => item?.label ?? ''}
            size="lg"
          />
          <Search
            ref={searchRef}
            id="sidebar-search"
            size="md"
            labelText="Search"
            placeholder="Search tasks, docs, people"
            closeButtonLabelText="Clear search"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                navigate({ page: 'search', query: e.currentTarget.value.trim() });
              }
            }}
          />
        </div>
      )}

      {area === 'home' && (
        <SideNavItems>
          {TOP_NAV.map(link)}
          <SideNavDivider />
          <SideNavMenu title="Favorites" renderIcon={Star} defaultExpanded>
            {sidebar?.favorites?.length ? (
              sidebar.favorites.map((f) => (
                <SideNavMenuItem
                  key={`${f.type}:${f.id}`}
                  href="#"
                  isActive={route.page === f.type && route.id === f.id}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate({ page: f.type, id: f.id });
                  }}
                >
                  {f.name}
                </SideNavMenuItem>
              ))
            ) : (
              <li className="granite-sidenav__empty">Star a space or project to pin it here.</li>
            )}
          </SideNavMenu>
        </SideNavItems>
      )}

      {area === 'spaces' && (
        <>
          {header('Spaces', canCreateSpace && addButton('Create space', onCreateSpace))}
          <SideNavItems>
            <li className="granite-panel__tree">
              {sidebar?.spaces?.length ? (
                <SpacesTree
                  spaces={sidebar.spaces}
                  current={currentNode}
                  onOpen={({ type, id }) => navigate({ page: type, id })}
                  menuItems={menuItems}
                />
              ) : (
                <p className="granite-sidenav__empty granite-panel__empty">
                  No spaces yet.{canCreateSpace ? ' Use + to create one for a client or an internal team.' : ''}
                </p>
              )}
            </li>
          </SideNavItems>
        </>
      )}

      {area === 'clients' && (
        <>
          {header(
            'Clients',
            user.permissions.includes('clients.manage') && addButton('New client', () => navigate({ page: 'clients', create: Date.now() }))
          )}
          <SideNavItems>
            {allLink('clients')}
            {user.permissions.includes('invoices.manage') && link('invoices')}
            <SideNavDivider />
            {currentClients?.length ? currentClients.map((c) => itemLink('client', c, ['client', 'client-report'].includes(route.page) && route.id === c.id)) : currentClients && empty('No clients yet.')}
          </SideNavItems>
        </>
      )}

      {area === 'docs' && (
        <>
          {header('Docs', lists.docs?.canCreate && addButton('New doc', () => navigate({ page: 'docs', create: Date.now() })))}
          <SideNavItems>
            {allLink('docs')}
            <SideNavDivider />
            <li className="granite-panel__tree">
              {lists.docs?.docs?.length ? (
                <DocTree
                  docs={lists.docs.docs}
                  selected={route.page === 'doc' ? route.id : null}
                  onOpen={(id) => navigate({ page: 'doc', id })}
                />
              ) : (
                lists.docs && <p className="granite-sidenav__empty granite-panel__empty">No docs yet.</p>
              )}
            </li>
          </SideNavItems>
        </>
      )}

      {area === 'dashboards' && (
        <>
          {header('Dashboards', addButton('New dashboard', () => navigate({ page: 'dashboards', create: Date.now() })))}
          <SideNavItems>
            {/* No route id = the page shows the first dashboard. */}
            {lists.dashboards?.map((d, i) =>
              itemLink('dashboards', d, route.page === 'dashboards' && (route.id ? route.id === d.id : i === 0))
            )}
          </SideNavItems>
        </>
      )}

      {area === 'goals' && (
        <>
          {header(
            'Goals',
            user.permissions.includes('goals.manage') && addButton('New goal', () => navigate({ page: 'goals', create: Date.now() }))
          )}
          <SideNavItems>
            {allLink('goals')}
            <SideNavDivider />
            {lists.goals?.length ? lists.goals.map((g) => itemLink('goal', g)) : lists.goals && empty('No goals yet.')}
          </SideNavItems>
        </>
      )}

      {area === 'timesheets' && (
        <>
          {header('Timesheets')}
          <SideNavItems>
            {link('timesheets')}
            {lists.timesheets?.team && link('team-timesheets')}
            {lists.timesheets?.review && link('timesheet-approvals')}
            {link('time-report')}
            {link('deleted-time')}
          </SideNavItems>
        </>
      )}

      <div className="granite-sidenav__footer">
        <button type="button" className="granite-profile" onClick={() => navigate({ page: 'profile' })}>
          <Initials name={user.displayName} />
          <span className="granite-profile__text">
            <span className="granite-profile__name">{user.displayName}</span>
            <span className="granite-profile__meta">
              {user.roleName} · {account?.businessName}
            </span>
          </span>
        </button>
        <IconButton kind="ghost" size="md" label="Settings" align="top-end" onClick={() => navigate({ page: 'settings' })}>
          <Settings />
        </IconButton>
      </div>
    </SideNav>
  );
}

/** Loads the list an area's panel shows (clients, docs, dashboards, goals, or which timesheet pages the user has); reloads when listsKey changes. */
function useAreaList(area, listsKey) {
  const [lists, setLists] = useState({});
  useEffect(() => {
    const loaders = { clients: () => api.clients(), docs: () => api.docs(), dashboards: () => api.dashboards(), goals: () => api.goals(), timesheets: () => api.timesheetPages() };
    if (!loaders[area]) return undefined;
    let live = true;
    loaders[area]()
      .then((data) => live && setLists((l) => ({ ...l, [area]: data })))
      .catch(console.error);
    return () => {
      live = false;
    };
  }, [area, listsKey]);
  return lists;
}
