// Migration 003: Folders, as in ClickUp.
// Hierarchy becomes Space > Folder (optional) > Project > Task > Subtask.
// A project can sit in a folder or directly in its space ("folderless").

export default {
  version: 3,
  name: 'folders',
  sql: `
CREATE TABLE folders (
  id          TEXT PRIMARY KEY,
  space_id    TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  color       TEXT,
  is_private  INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  sort_order  REAL NOT NULL DEFAULT 0,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_folders_space ON folders(space_id, sort_order);

-- Deleting a folder deletes the projects inside it (ClickUp behaviour).
-- To keep them, move them to the space first (set folder_id to NULL).
ALTER TABLE projects ADD COLUMN folder_id TEXT REFERENCES folders(id) ON DELETE CASCADE;
CREATE INDEX idx_projects_folder ON projects(folder_id);

-- A project's folder must belong to the same space as the project.
CREATE TRIGGER trg_projects_folder_space_insert
BEFORE INSERT ON projects
WHEN NEW.folder_id IS NOT NULL
 AND (SELECT space_id FROM folders WHERE id = NEW.folder_id) IS NOT NEW.space_id
BEGIN
  SELECT RAISE(ABORT, 'project folder must be in the same space');
END;

CREATE TRIGGER trg_projects_folder_space_update
BEFORE UPDATE OF folder_id, space_id ON projects
WHEN NEW.folder_id IS NOT NULL
 AND (SELECT space_id FROM folders WHERE id = NEW.folder_id) IS NOT NEW.space_id
BEGIN
  SELECT RAISE(ABORT, 'project folder must be in the same space');
END;
`
};
