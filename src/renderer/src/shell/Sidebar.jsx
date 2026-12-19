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
import { Add, Settings, Star } from '@carbon/icons-react';
import { BOTTOM_NAV, PAGES, TOP_NAV } from '../routes.js';
import SpacesTree, { nodeId } from './SpacesTree.jsx';
import Initials from './Initials.jsx';

const BADGES = { inbox: 'inbox', 'assigned-comments': 'assignedComments' };

/** Left sidebar: workspace switcher, search, navigation, favourites, spaces tree and profile. */
export default function Sidebar({ user, account, sidebar, route, navigate, onCreateSpace, searchRef, menuItems }) {
  const workspace = { id: 'local', label: account?.businessName ?? 'My workspace' };
  const currentNode = ['space', 'folder', 'project'].includes(route.page)
    ? nodeId(route.page, route.id)
    : route.page === 'task' && route.projectId
      ? nodeId('project', route.projectId)
      : null;
  const canCreateSpace = user.permissions.includes('spaces.create');

  const link = (key) => {
    const page = PAGES[key];
    const count = BADGES[key] ? sidebar?.counts?.[BADGES[key]] : 0;
    return (
      <SideNavLink
        key={key}
        href="#"
        renderIcon={page.icon}
        isActive={route.page === key || (key === 'goals' && route.page === 'goal') || (key === 'docs' && route.page === 'doc')}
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

  return (
    <SideNav aria-label="Main navigation" expanded isFixedNav isChildOfHeader className="granite-sidenav">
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
        <SideNavDivider />
        <li className="granite-spaces">
          <div className="granite-spaces__header">
            <span className="granite-type-label-01">Spaces</span>
            {canCreateSpace && (
              <IconButton kind="ghost" size="sm" label="Create space" align="right" onClick={onCreateSpace}>
                <Add />
              </IconButton>
            )}
          </div>
          {sidebar?.spaces?.length ? (
            <SpacesTree
              spaces={sidebar.spaces}
              current={currentNode}
              onOpen={({ type, id }) => navigate({ page: type, id })}
              menuItems={menuItems}
            />
          ) : (
            <p className="granite-sidenav__empty">
              No spaces yet.{canCreateSpace ? ' Use + to create one for a client or an internal team.' : ''}
            </p>
          )}
        </li>
        <SideNavDivider />
        {BOTTOM_NAV.map(link)}
      </SideNavItems>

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
