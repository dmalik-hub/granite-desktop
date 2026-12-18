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
import { Help, Notification, Search as SearchIcon, UserAvatar } from '@carbon/icons-react';
import Sidebar from './Sidebar.jsx';
import CreateSpaceModal from './CreateSpaceModal.jsx';
import HomePage from '../pages/HomePage.jsx';
import PlaceholderPage from '../pages/PlaceholderPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';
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
    <>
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
      />

      <Theme theme="g10" className="granite-main">
        <Content id="main-content" className="granite-content">
          <Page route={route} user={user} account={account} sidebar={sidebar} onSignOut={onSignOut} navigate={setRoute} />
        </Content>
      </Theme>

      <CreateSpaceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(space) => {
          setCreateOpen(false);
          refresh();
          setRoute({ page: 'space', id: space.id });
        }}
      />
    </>
  );
}

function findInTree(sidebar, route) {
  for (const s of sidebar?.spaces ?? []) {
    const space = { page: 'space', id: s.id, name: s.name };
    if (route.page === 'space' && s.id === route.id) return { trail: [], name: s.name };
    for (const f of s.folders) {
      const folder = { page: 'folder', id: f.id, name: f.name };
      if (route.page === 'folder' && f.id === route.id) return { trail: [space], name: f.name };
      const p = f.projects.find((x) => x.id === route.id);
      if (route.page === 'project' && p) return { trail: [space, folder], name: p.name };
    }
    const p = s.projects.find((x) => x.id === route.id);
    if (route.page === 'project' && p) return { trail: [space], name: p.name };
  }
  return null;
}

function Page({ route, user, account, sidebar, onSignOut, navigate }) {
  if (route.page === 'home') return <HomePage user={user} account={account} />;
  if (route.page === 'profile') {
    return <ProfilePage user={user} account={account} onSignOut={onSignOut} navigate={navigate} />;
  }
  if (['space', 'folder', 'project'].includes(route.page)) {
    const found = findInTree(sidebar, route);
    const kind = { space: 'Space', folder: 'Folder', project: 'Project' }[route.page];
    return (
      <PlaceholderPage
        key={`${route.page}:${route.id}`}
        pageKey={route.page}
        title={found?.name ?? kind}
        trail={found?.trail}
        navigate={navigate}
        description={`${kind} views (list, board, calendar, Gantt and table) arrive in step 3.`}
      />
    );
  }
  return <PlaceholderPage key={route.page} pageKey={route.page} query={route.query} navigate={navigate} />;
}
