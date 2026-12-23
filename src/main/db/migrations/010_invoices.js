// Migration 010: invoices made from tracked time, and the billing details
// they need. Money is stored as whole minor units (cents) of the invoice's
// currency, hours as hundredths and tax rates as hundredths of a percent, so
// totals never depend on floating point.
//
// A time entry points at the invoice line that bills it, so it can be billed
// once only. Deleting the line or a draft invoice frees the entry again.
const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";

export default {
  version: 10,
  name: 'invoices',
  sql: `
ALTER TABLE clients ADD COLUMN billing_name  TEXT;  -- when it differs from name
ALTER TABLE clients ADD COLUMN billing_email TEXT;
ALTER TABLE clients ADD COLUMN address_line1 TEXT;
ALTER TABLE clients ADD COLUMN address_line2 TEXT;
ALTER TABLE clients ADD COLUMN city          TEXT;
ALTER TABLE clients ADD COLUMN region        TEXT;
ALTER TABLE clients ADD COLUMN postal_code   TEXT;
ALTER TABLE clients ADD COLUMN country       TEXT;
ALTER TABLE clients ADD COLUMN tax_id        TEXT;
ALTER TABLE clients ADD COLUMN currency      TEXT;  -- empty = the account's
ALTER TABLE clients ADD COLUMN hourly_rate   TEXT;  -- plain decimal, e.g. '85.50'

ALTER TABLE account ADD COLUMN invoice_terms_days INTEGER NOT NULL DEFAULT 30 CHECK (invoice_terms_days BETWEEN 0 AND 365);
ALTER TABLE account ADD COLUMN invoice_tax_rate   INTEGER NOT NULL DEFAULT 0 CHECK (invoice_tax_rate BETWEEN 0 AND 10000);
ALTER TABLE account ADD COLUMN payment_details    TEXT;

CREATE TABLE invoices (
  id          TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL REFERENCES clients(id),  -- a client with invoices can't be deleted
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'paid', 'void')),
  number      TEXT UNIQUE COLLATE NOCASE,            -- given when issued
  currency    TEXT NOT NULL,
  period_from TEXT,                                  -- the work it covers, if from tracked time
  period_to   TEXT,
  issue_date  TEXT,
  due_date    TEXT,
  paid_on     TEXT,
  tax_rate    INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 10000),
  notes       TEXT,
  parties     TEXT,                                  -- JSON: both addresses as they were when issued
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  updated_at  TEXT NOT NULL DEFAULT ${NOW},
  CHECK (status = 'draft' OR (number IS NOT NULL AND issue_date IS NOT NULL AND due_date IS NOT NULL AND parties IS NOT NULL)),
  CHECK (status <> 'paid' OR paid_on IS NOT NULL)
);
CREATE INDEX idx_invoices_client ON invoices(client_id);

CREATE TABLE invoice_lines (
  id          TEXT PRIMARY KEY,
  invoice_id  TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  detail      TEXT,                                  -- e.g. the task's project
  quantity    INTEGER NOT NULL CHECK (quantity > 0), -- hundredths
  unit        TEXT NOT NULL DEFAULT 'item' CHECK (unit IN ('hour', 'item')),
  unit_price  INTEGER NOT NULL,                      -- minor units; below zero for a discount
  amount      INTEGER NOT NULL,                      -- minor units
  sort_order  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_invoice_lines_invoice ON invoice_lines(invoice_id);

ALTER TABLE time_entries ADD COLUMN invoice_line_id TEXT REFERENCES invoice_lines(id) ON DELETE SET NULL;
CREATE INDEX idx_time_entries_invoice_line ON time_entries(invoice_line_id);

INSERT INTO permissions (key, area, description) VALUES ('invoices.manage', 'Clients', 'See and create invoices and hourly rates');
INSERT INTO role_permissions (role_id, permission_key)
SELECT id, 'invoices.manage' FROM roles WHERE id IN ('role_owner', 'role_admin', 'role_manager');
`
};
