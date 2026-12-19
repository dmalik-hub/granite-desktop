# Gem logo and favicon pack

Logo mark for the CRM: the faceted gem in Carbon purples (no wordmark).

## Files

| File | Use |
|---|---|
| `logo.svg` | Logo mark in the app UI (sidebar, header, login screen). Transparent background, scales to any size. |
| `logo-512.png`, `logo-1024.png` | Raster logo for places that can't take SVG (emails, docs). |
| `favicon.svg` | Browser tab icon (modern browsers). |
| `favicon.ico` | Browser tab fallback (16, 32, 48 px). |
| `apple-touch-icon.png` | iPhone/iPad home screen (180 px). |
| `icon-192.png`, `icon-512.png` | Android / installable web app icons. |
| `icon-maskable-512.png` | Android adaptive icon (extra padding so the OS can crop it). |
| `site.webmanifest` | Web app manifest that points to the icons. Change `name` and `short_name` to the app's real name. |

## Where to put them

Put every file in the app's public/static root folder (e.g. `public/` in Vite, Next.js or Create React App), so each is served from `/`.

## Add to the HTML `<head>`

```html
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#491d8b">
```

## Use the logo in the UI

```html
<img src="/logo.svg" alt="" width="32" height="32">
```

Add `alt="[App name]"` if the logo is shown on its own without the app name next to it.

## Brand colours (Carbon purple)

| Token | Hex | Facet |
|---|---|---|
| Purple 100 | `#1c0f30` | Darkest, lower right |
| Purple 90 | `#31135e` | Bottom |
| Purple 80 | `#491d8b` | Upper right, lower left (main brand colour) |
| Purple 70 | `#6929c4` | Top |
| Purple 60 | `#8a3ffc` | Left |
| Purple 30 | `#d4bbff` | Light centre facet |

Don't recolour, stretch or rotate the mark; keep the facet colours exactly as above.
