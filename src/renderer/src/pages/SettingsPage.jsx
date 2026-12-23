import { useEffect, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  InlineNotification,
  RadioButton,
  RadioButtonGroup,
  Stack,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Toggle
} from '@carbon/react';
import { CrumbLink } from './PlaceholderPage.jsx';
import { THEME_LABELS, useAppearance } from '../shell/appearance.jsx';
import HelpLink from '../manual/HelpLink.jsx';
import UsersTab from '../settings/UsersTab.jsx';
import RolesTab from '../settings/RolesTab.jsx';
import AccountTab from '../settings/AccountTab.jsx';
import BackupTab from '../settings/BackupTab.jsx';
import TimeTab from '../settings/TimeTab.jsx';

const THEMES = ['white', 'g10', 'g90', 'g100'];

/**
 * Settings, as line tabs (carbon-website components/tabs/usage.mdx: tabs
 * "organize content such as forms, settings"; line tabs for full-page
 * content). Users and Roles only show for roles with users.view.
 */
export default function SettingsPage({ user, navigate, route, onRefresh }) {
  const canSeeUsers = user.permissions.includes('users.view');
  const canTime = user.permissions.includes('time.manage');
  const canBackup = user.permissions.includes('backup.manage');
  const tabs = [
    { key: 'appearance', label: 'Appearance', help: 'appearance' },
    ...(canSeeUsers
      ? [
          { key: 'users', label: 'Users', help: 'access' },
          { key: 'roles', label: 'Roles', help: 'access' }
        ]
      : []),
    { key: 'account', label: 'Account', help: 'access' },
    ...(canTime ? [{ key: 'time', label: 'Time tracking', help: 'time' }] : []),
    ...(canBackup ? [{ key: 'backup', label: 'Backup', help: 'backup' }] : [])
  ];
  const [tab, setTab] = useState(() => Math.max(0, tabs.findIndex((t) => t.key === route?.tab)));
  // File > Backup and restore… can open this page on a tab while it is already showing.
  useEffect(() => {
    const index = tabs.findIndex((t) => t.key === route?.tab);
    if (index >= 0) setTab(index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.tab, route?.at]);
  const current = tabs[tab] ?? tabs[0];

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Settings</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Settings</h1>
          <p className="granite-type-body-01 granite-muted">People, roles, the account holder, backups and your preferences.</p>
        </div>
        <div className="granite-page__actions">
          <HelpLink topic={current.help} navigate={navigate} />
        </div>
      </div>

      <Tabs selectedIndex={tab} onChange={({ selectedIndex }) => setTab(selectedIndex)}>
        <TabList aria-label="Settings">
          {tabs.map((t) => (
            <Tab key={t.key}>{t.label}</Tab>
          ))}
        </TabList>
        <TabPanels>
          {tabs.map((t) => (
            <TabPanel key={t.key} className="granite-tab-panel">
              {t.key === 'appearance' && <AppearanceSettings />}
              {t.key === 'users' && tab === tabs.indexOf(t) && <UsersTab user={user} />}
              {t.key === 'roles' && tab === tabs.indexOf(t) && <RolesTab />}
              {t.key === 'account' && tab === tabs.indexOf(t) && <AccountTab onSaved={onRefresh} />}
              {t.key === 'time' && tab === tabs.indexOf(t) && <TimeTab />}
              {t.key === 'backup' && tab === tabs.indexOf(t) && <BackupTab />}
            </TabPanel>
          ))}
        </TabPanels>
      </Tabs>
    </div>
  );
}

/**
 * Appearance. Only Carbon's four themes (carbon-website
 * elements/themes/overview.mdx) and Carbon's light or dark mode
 * (elements/color/usage.mdx, "Light or dark mode").
 */
function AppearanceSettings() {
  const { settings, theme, update } = useAppearance();
  const [error, setError] = useState(null);
  const save = (patch) => {
    setError(null);
    update(patch).catch((e) => setError(e.message));
  };
  const system = settings.mode === 'system';

  return (
      <section aria-labelledby="settings-appearance">
        <Stack gap={7}>
          <div>
            <h2 id="settings-appearance" className="granite-type-heading-03">Appearance</h2>
            <p className="granite-type-body-01 granite-muted">
              Choose one of Carbon’s four themes. Only you see your choice, and it applies right away.
            </p>
          </div>

          {error && (
            <InlineNotification kind="error" title="Not saved" subtitle={error} onCloseButtonClick={() => setError(null)} />
          )}

          <Toggle
            id="settings-theme-system"
            labelText="Match Windows light or dark mode"
            labelA="Off"
            labelB="On"
            toggled={system}
            onToggle={(on) => save({ mode: on ? 'system' : 'fixed' })}
          />

          {system ? (
            <>
              <RadioButtonGroup
                legendText="Light theme, when Windows is in light mode"
                name="settings-theme-light"
                orientation="vertical"
                valueSelected={settings.light}
                onChange={(light) => save({ light })}
              >
                {['white', 'g10'].map((t) => (
                  <RadioButton key={t} id={`settings-light-${t}`} value={t} labelText={THEME_LABELS[t]} />
                ))}
              </RadioButtonGroup>
              <RadioButtonGroup
                legendText="Dark theme, when Windows is in dark mode"
                name="settings-theme-dark"
                orientation="vertical"
                valueSelected={settings.dark}
                onChange={(dark) => save({ dark })}
                helperText={`Showing ${THEME_LABELS[theme]} now.`}
              >
                {['g90', 'g100'].map((t) => (
                  <RadioButton key={t} id={`settings-dark-${t}`} value={t} labelText={THEME_LABELS[t]} />
                ))}
              </RadioButtonGroup>
            </>
          ) : (
            <RadioButtonGroup
              legendText="Theme"
              name="settings-theme"
              orientation="vertical"
              valueSelected={settings.theme}
              onChange={(t) => save({ theme: t })}
              helperText="White and Gray 10 are light. Gray 90 and Gray 100 are dark."
            >
              {THEMES.map((t) => (
                <RadioButton key={t} id={`settings-theme-${t}`} value={t} labelText={THEME_LABELS[t]} />
              ))}
            </RadioButtonGroup>
          )}
        </Stack>
      </section>
  );
}
