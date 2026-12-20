// Settings > Appearance: each person's Carbon theme.
// Carbon ships four themes (carbon-website elements/themes/overview.mdx):
// White, Gray 10, Gray 90 and Gray 100. Light or dark mode pairs one light
// theme with one dark theme (elements/color/usage.mdx, "Designing for modes").
import { AuthError } from './auth.js';

export const THEMES = ['white', 'g10', 'g90', 'g100'];
export const LIGHT_THEMES = ['white', 'g10'];
export const DARK_THEMES = ['g90', 'g100'];
export const MODES = ['fixed', 'system'];

const DEFAULTS = { theme: 'white', mode: 'fixed', light: 'white', dark: 'g100' };

/** The signed-in person's appearance settings. */
export function getAppearance(db, userId) {
  const row = db
    .prepare('SELECT theme, theme_mode AS mode, theme_light AS light, theme_dark AS dark FROM user_profiles WHERE user_id = ?')
    .get(userId);
  return { ...DEFAULTS, ...(row ?? {}) };
}

/** Saves any of { theme, mode, light, dark } and returns the full settings. */
export function setAppearance(db, userId, patch = {}) {
  const next = { ...getAppearance(db, userId), ...pick(patch) };
  if (!THEMES.includes(next.theme)) throw new AuthError('Choose one of the four Carbon themes.', 'theme');
  if (!MODES.includes(next.mode)) throw new AuthError('Choose a theme or use the Windows setting.', 'mode');
  if (!LIGHT_THEMES.includes(next.light)) throw new AuthError('The light theme must be White or Gray 10.', 'light');
  if (!DARK_THEMES.includes(next.dark)) throw new AuthError('The dark theme must be Gray 90 or Gray 100.', 'dark');

  const user = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
  if (!user) throw new AuthError('Please sign in again.');
  db.prepare(
    `INSERT INTO user_profiles (user_id, display_name, theme, theme_mode, theme_light, theme_dark)
     VALUES (@userId, @name, @theme, @mode, @light, @dark)
     ON CONFLICT(user_id) DO UPDATE SET theme = excluded.theme, theme_mode = excluded.theme_mode,
       theme_light = excluded.theme_light, theme_dark = excluded.theme_dark,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
  ).run({ userId, name: user.username, ...next });
  return getAppearance(db, userId);
}

function pick(patch) {
  const out = {};
  for (const k of ['theme', 'mode', 'light', 'dark']) if (patch[k] !== undefined) out[k] = patch[k];
  return out;
}
