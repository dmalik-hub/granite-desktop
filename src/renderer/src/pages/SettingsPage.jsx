import { useState } from 'react';
import { Breadcrumb, BreadcrumbItem, InlineNotification, RadioButton, RadioButtonGroup, Stack, Toggle } from '@carbon/react';
import { CrumbLink } from './PlaceholderPage.jsx';
import { THEME_LABELS, useAppearance } from '../shell/appearance.jsx';
import HelpLink from '../manual/HelpLink.jsx';

const THEMES = ['white', 'g10', 'g90', 'g100'];

/**
 * Settings > Appearance. Only Carbon's four themes (carbon-website
 * elements/themes/overview.mdx) and Carbon's light or dark mode
 * (elements/color/usage.mdx, "Light or dark mode").
 */
export default function SettingsPage({ navigate }) {
  const { settings, theme, update } = useAppearance();
  const [error, setError] = useState(null);
  const save = (patch) => {
    setError(null);
    update(patch).catch((e) => setError(e.message));
  };
  const system = settings.mode === 'system';

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Settings</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Settings</h1>
          <p className="granite-type-body-01 granite-muted">Your preferences for Granite. Changes apply right away.</p>
        </div>
        <div className="granite-page__actions">
          <HelpLink topic="appearance" navigate={navigate} />
        </div>
      </div>

      <section aria-labelledby="settings-appearance">
        <Stack gap={7}>
          <div>
            <h2 id="settings-appearance" className="granite-type-heading-03">Appearance</h2>
            <p className="granite-type-body-01 granite-muted">
              Choose one of Carbon’s four themes. Only you see your choice.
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
    </div>
  );
}
