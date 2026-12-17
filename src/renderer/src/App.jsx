import { useEffect, useState } from 'react';
import {
  Content,
  Header,
  HeaderContainer,
  HeaderGlobalAction,
  HeaderGlobalBar,
  HeaderMenuButton,
  HeaderName,
  SideNav,
  SideNavDivider,
  SideNavItems,
  SideNavLink,
  SkipToContent,
  Theme
} from '@carbon/react';
import {
  Dashboard,
  Folders,
  Help,
  Settings,
  TaskComplete,
  UserAvatar,
  UserMultiple
} from '@carbon/icons-react';
import HomePage from './pages/HomePage.jsx';

const NAV = [
  { id: 'home', label: 'Home', icon: Dashboard },
  { id: 'my-tasks', label: 'My tasks', icon: TaskComplete, soon: true },
  { id: 'spaces', label: 'Spaces', icon: Folders, soon: true },
  { id: 'clients', label: 'Clients', icon: UserMultiple, soon: true }
];

export default function App() {
  const [page, setPage] = useState('home');
  const [appInfo, setAppInfo] = useState(null);

  useEffect(() => {
    window.granite?.app.info().then(setAppInfo);
  }, []);

  return (
    <HeaderContainer
      render={({ isSideNavExpanded, onClickSideNavExpand }) => (
        <>
          <Theme theme="g100">
            <Header aria-label="Granite">
              <SkipToContent />
              <HeaderMenuButton
                aria-label={isSideNavExpanded ? 'Close menu' : 'Open menu'}
                onClick={onClickSideNavExpand}
                isActive={isSideNavExpanded}
                aria-expanded={isSideNavExpanded}
              />
              <HeaderName href="#" prefix="">
                Granite
              </HeaderName>
              <HeaderGlobalBar>
                <HeaderGlobalAction aria-label="Help" tooltipAlignment="end">
                  <Help size={20} />
                </HeaderGlobalAction>
                <HeaderGlobalAction aria-label="Profile" tooltipAlignment="end">
                  <UserAvatar size={20} />
                </HeaderGlobalAction>
              </HeaderGlobalBar>
              <SideNav
                aria-label="Main navigation"
                expanded={isSideNavExpanded}
                onSideNavBlur={onClickSideNavExpand}
                isRail
              >
                <SideNavItems>
                  {NAV.map((item) => (
                    <SideNavLink
                      key={item.id}
                      renderIcon={item.icon}
                      href="#"
                      isActive={page === item.id}
                      onClick={(e) => {
                        e.preventDefault();
                        if (!item.soon) setPage(item.id);
                      }}
                    >
                      {item.label}
                    </SideNavLink>
                  ))}
                  <SideNavDivider />
                  <SideNavLink renderIcon={Settings} href="#" onClick={(e) => e.preventDefault()}>
                    Settings
                  </SideNavLink>
                </SideNavItems>
              </SideNav>
            </Header>
          </Theme>
          <Theme theme="g10" className="granite-main">
            <Content id="main-content" className="granite-content">
              <HomePage appInfo={appInfo} />
            </Content>
          </Theme>
        </>
      )}
    />
  );
}
