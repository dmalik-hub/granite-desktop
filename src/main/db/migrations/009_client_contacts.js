// Migration 009: people at a client. The clients table (001) holds the
// company and its general email and phone; each client can have many contacts,
// at most one of them the main contact. A name already typed into the old
// single contact_name column becomes that client's main contact.
export default {
  version: 9,
  name: 'client_contacts',
  sql: `
CREATE TABLE client_contacts (
  id         TEXT PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  job_title  TEXT,
  email      TEXT,
  phone      TEXT,
  notes      TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_client_contacts_client ON client_contacts(client_id);
CREATE UNIQUE INDEX idx_client_contacts_primary ON client_contacts(client_id) WHERE is_primary = 1;

INSERT INTO client_contacts (id, client_id, name, email, phone, is_primary)
SELECT lower(hex(randomblob(16))), id, trim(contact_name), email, phone, 1
  FROM clients WHERE trim(COALESCE(contact_name, '')) <> '';
UPDATE clients SET contact_name = NULL;
`
};
