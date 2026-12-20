import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { GlobalTheme } from '@carbon/react';
import { api } from '../api.js';

// Carbon's four themes (carbon-website elements/themes/overview.mdx).
export const THEME_LABELS = { white: 'White', g10: 'Gray 10', g90: 'Gray 90', g100: 'Gray 100' };

const DARK = (q) => window.matchMedia?.(q)?.matches ?? false;
const QUERY = '(prefers-color-scheme: dark)';

const AppearanceContext = createContext(null);

/** Follows Windows light or dark mode (Carbon: "Respecting our users preferences"). */
function usePrefersDark() {
  const [dark, setDark] = useState(() => DARK(QUERY));
  useEffect(() => {
    const mq = window.matchMedia?.(QUERY);
    if (!mq) return undefined;
    const onChange = (e) => setDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return dark;
}

/** The Carbon theme to show, from the saved settings and the Windows mode. */
export function resolveTheme(settings, prefersDark) {
  if (settings.mode === 'system') return prefersDark ? settings.dark : settings.light;
  return settings.theme;
}

/**
 * Applies the signed-in person's theme to the whole app, the way Carbon's
 * Theme.mdx "Setting the global theme" shows: GlobalTheme for React context and
 * data-carbon-theme on <html> for the Sass tokens (see styles.scss).
 */
export function AppearanceProvider({ user, children }) {
  const [settings, setSettings] = useState({
    theme: user.theme ?? 'white',
    mode: user.themeMode ?? 'fixed',
    light: user.themeLight ?? 'white',
    dark: user.themeDark ?? 'g100'
  });
  const prefersDark = usePrefersDark();
  const theme = resolveTheme(settings, prefersDark);

  useEffect(() => {
    document.documentElement.dataset.carbonTheme = theme;
  }, [theme]);
  // Sign-in and setup keep their own fixed look, so drop the theme on sign out.
  useEffect(() => () => delete document.documentElement.dataset.carbonTheme, []);

  const update = useCallback(async (patch) => {
    setSettings((s) => ({ ...s, ...patch }));
    try {
      setSettings(await api.setAppearance(patch));
    } catch (err) {
      api.appearance().then(setSettings).catch(() => {});
      throw err;
    }
  }, []);

  return (
    <AppearanceContext.Provider value={{ settings, theme, update }}>
      <GlobalTheme theme={theme}>{children}</GlobalTheme>
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
