// Migration 008: Settings > Appearance. user_profiles.theme (001) already holds
// one of Carbon's four themes. These columns add Carbon's light or dark mode:
// follow the Windows setting, using one light theme (White or Gray 10) and one
// dark theme (Gray 90 or Gray 100), as carbon-website elements/color/usage.mdx
// "Designing for modes" describes.
export default {
  version: 8,
  name: 'appearance',
  sql: `
ALTER TABLE user_profiles ADD COLUMN theme_mode TEXT NOT NULL DEFAULT 'fixed'
  CHECK (theme_mode IN ('fixed', 'system'));
ALTER TABLE user_profiles ADD COLUMN theme_light TEXT NOT NULL DEFAULT 'white'
  CHECK (theme_light IN ('white', 'g10'));
ALTER TABLE user_profiles ADD COLUMN theme_dark TEXT NOT NULL DEFAULT 'g100'
  CHECK (theme_dark IN ('g90', 'g100'));
`
};
