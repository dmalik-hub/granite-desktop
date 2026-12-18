# Granite

Granite is an offline Windows desktop app for organising internal and client marketing projects: spaces, folders, projects and tasks, with users, roles and profiles. All data stays in a local database on your PC. The interface is built with the [IBM Carbon Design System](https://carbondesignsystem.com/).

![Granite home screen](docs/home-screen.png)

> **Status: step 1 of 4.** This is the project scaffold and data model. Login, task screens, the installer and the in-app updater come in later steps.

## Run it on Windows

### 1. Install the tools (one time)

- **Node.js 22 LTS or newer**: download the Windows installer from [nodejs.org](https://nodejs.org/) and keep the default options.
- **Git**: from [git-scm.com](https://git-scm.com/download/win).

No Visual Studio or C++ build tools are needed; the SQLite driver ships ready-made Windows binaries.

### 2. Get the code

Open **PowerShell** or **Command Prompt** and run:

```powershell
git clone https://github.com/dmalik-hub/granite-desktop.git
cd granite-desktop
npm install
```

### 3. Start the app

```powershell
npm start
```

A Granite window opens. The home screen shows the local database file, its schema version and record counts, which proves the app and database are working.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Builds the app and opens it. |
| `npm run dev` | Opens the app with live reload while you edit code. |
| `npm run build` | Builds the app into `out/`. |
| `npm test` | Runs the database tests. |

## Where your data lives

```
%APPDATA%\Granite\granite.db
```

Paste `%APPDATA%\Granite` into File Explorer's address bar to open the folder. Deleting `granite.db` resets the app to empty (do this only if you mean to). The database is created and upgraded automatically on start-up.

## Project layout

```
src/
  main/            Electron main process (window, database, IPC)
    db/
      migrations/  Numbered schema migrations
      migrate.js   Migration runner
      index.js     Opens the database
  preload/         Safe bridge between the UI and the main process
  renderer/        React + Carbon user interface
docs/schema.md     Data model
test/              Database tests (node:test)
```

## Tech stack

- [Electron](https://www.electronjs.org/) desktop shell, built with [electron-vite](https://electron-vite.org/)
- [React](https://react.dev/) and [Carbon](https://github.com/carbon-design-system/carbon) (`@carbon/react`, `@carbon/icons-react`)
- [SQLite](https://sqlite.org/) through [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)

The UI runs with `contextIsolation` and `sandbox` on; it can only reach data through the functions in `src/preload/index.js`.

See [docs/schema.md](docs/schema.md) for the data model.
