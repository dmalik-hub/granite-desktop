// Invoices from tracked time, and the billing details of clients.
//
// Draft: lines can change, the time on it is held, and names and addresses
// follow the client and account. Issued: it gets its number and dates, and
// everything on it is fixed. From there it is paid, or void (which frees its
// time but keeps the number). Only drafts can be deleted.
//
// Everything needs invoices.manage, except a client's billing address, which
// goes with the client (clients.view to read, clients.manage to change).
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { PROJECT_CLIENT, clientRow, requireView, visibleMarks } from './clients.js';
import { checkCurrency, currencyDigits, decimalText, mulDiv, parseDecimal, percentText } from './money.js';
import { addDays, isIsoDate, localToday } from './recurrence.js';
import { localDate } from './tracking.js';
import { safeName } from './transfer.js';
import { taxRate } from './users.js';
import { log, notFound, requirePermission } from './work.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Largest amount kept exact and printable, in minor units. */
const MAX_AMOUNT = 1e14;

const requireInvoices = (db, userId) => requirePermission(db, userId, 'invoices.manage', 'Your role cannot see invoices.');

const optional = (value, field, label, max = 120) => {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v.length > max) throw new AuthError(`Keep the ${label} under ${max} characters.`, field);
  return v || null;
};

function requiredDate(value, field) {
  if (!isIsoDate(value)) throw new AuthError('Choose a date.', field);
  return value;
}

// ---------------------------------------------------------------------------
// Billing details of a client
// ---------------------------------------------------------------------------
const BILLING_FIELDS = {
  billingName: ['billing_name', 'name'],
  billingEmail: ['billing_email', 'email', 254],
  addressLine1: ['address_line1', 'address'],
  addressLine2: ['address_line2', 'address'],
  city: ['city', 'city', 80],
  region: ['region', 'state or region', 80],
  postalCode: ['postal_code', 'postal code', 20],
  country: ['country', 'country', 80],
  taxId: ['tax_id', 'tax ID', 40]
};
const BILLING_COLUMNS = Object.entries(BILLING_FIELDS).map(([k, [c]]) => `${c} AS ${k}`).join(', ');

const accountCurrency = (db) => db.prepare('SELECT currency FROM account WHERE id = 1').get()?.currency ?? 'USD';

/** Billing details; the hourly rate is left out for roles that can't see invoices. */
export function clientBilling(db, userId, clientId) {
  requireView(db, userId);
  clientRow(db, clientId);
  const { hourlyRate, currency, ...address } = db
    .prepare(`SELECT ${BILLING_COLUMNS}, currency, hourly_rate AS hourlyRate FROM clients WHERE id = ?`)
    .get(clientId);
  const canInvoice = hasPermission(db, userId, 'invoices.manage');
  return {
    ...address,
    currency,
    accountCurrency: accountCurrency(db),
    ...(canInvoice ? { hourlyRate } : {}),
    canInvoice,
    canManage: hasPermission(db, userId, 'clients.manage')
  };
}

/** An hourly rate as typed, checked against the currency; returns minor units or null. */
function rateUnits(value, currency) {
  if (!String(value ?? '').trim()) return null;
  const digits = currencyDigits(currency);
  const units = parseDecimal(value, digits);
  if (units === null || units <= 0) {
    throw new AuthError(`Enter an amount in ${currency}, like ${digits ? `85.${'5'.padEnd(digits, '0')}` : '85'}.`, 'hourlyRate');
  }
  return units;
}

/** Saves the whole form. The rate only changes for roles that can see it. */
export function updateClientBilling(db, userId, clientId, input = {}) {
  requirePermission(db, userId, 'clients.manage', 'Your role cannot change clients.');
  const { name } = clientRow(db, clientId);
  const values = {};
  for (const [key, [col, label, max]] of Object.entries(BILLING_FIELDS)) values[col] = optional(input[key], key, label, max);
  if (values.billing_email && !EMAIL_RE.test(values.billing_email)) throw new AuthError('Enter a valid email address.', 'billingEmail');
  if (hasPermission(db, userId, 'invoices.manage')) {
    values.currency = input.currency ? checkCurrency(input.currency) : null;
    const currency = values.currency ?? accountCurrency(db);
    const units = rateUnits(input.hourlyRate, currency);
    values.hourly_rate = units === null ? null : decimalText(units, currencyDigits(currency));
  }
  const sets = Object.keys(values).map((c) => `${c} = @${c}`).join(', ');
  db.transaction(() => {
    db.prepare(`UPDATE clients SET ${sets}, updated_at = ${NOW} WHERE id = @id`).run({ ...values, id: clientId });
    log(db, userId, 'client', clientId, 'billing_updated', { name });
  })();
  return clientBilling(db, userId, clientId);
}

// ---------------------------------------------------------------------------
// Time that is not invoiced yet
// ---------------------------------------------------------------------------
/** Finished entries not on an invoice, for work in spaces the user can open. */
function openTime(db, userId, clientId = null) {
  const { ids, marks } = visibleMarks(db, userId);
  return db
    .prepare(
      `SELECT e.id, e.started_at AS startedAt, e.duration_seconds AS seconds, e.is_billable AS billable,
              t.id AS taskId, t.title AS taskTitle, p.id AS projectId, p.name AS projectName, ${PROJECT_CLIENT} AS clientId
         FROM time_entries e JOIN tasks t ON t.id = e.task_id JOIN projects p ON p.id = t.project_id
         JOIN spaces s ON s.id = p.space_id
        WHERE e.ended_at IS NOT NULL AND e.duration_seconds > 0 AND e.invoice_line_id IS NULL
          AND p.space_id IN (${marks}) AND ${PROJECT_CLIENT} IS NOT NULL AND (? IS NULL OR ${PROJECT_CLIENT} = ?)
        ORDER BY p.name COLLATE NOCASE, p.id, e.started_at`
    )
    .all(...ids, clientId, clientId)
    .map((e) => ({ ...e, billable: !!e.billable, date: localDate(e.startedAt) }));
}

/** Seconds as hundredths of an hour, the way invoices show time. */
const hundredths = (seconds) => mulDiv(seconds, 100, 3600);

/** Per client: billable time not invoiced yet and what it is worth at the client's rate. */
export function unbilledByClient(db, userId) {
  requireInvoices(db, userId);
  const fallback = accountCurrency(db);
  const totals = new Map();
  for (const e of openTime(db, userId)) {
    const t = totals.get(e.clientId) ?? { billableSeconds: 0, otherSeconds: 0 };
    t[e.billable ? 'billableSeconds' : 'otherSeconds'] += e.seconds;
    totals.set(e.clientId, t);
  }
  return db
    .prepare('SELECT id, name, currency, hourly_rate AS hourlyRate FROM clients ORDER BY name COLLATE NOCASE')
    .all()
    .filter((c) => totals.has(c.id))
    .map((c) => {
      const t = totals.get(c.id);
      const currency = c.currency ?? fallback;
      // Set in another currency before the account's changed: maybe not valid now.
      const rate = c.hourlyRate ? parseDecimal(c.hourlyRate, currencyDigits(currency)) : null;
      return { id: c.id, name: c.name, currency, ...t, value: rate === null ? null : mulDiv(hundredths(t.billableSeconds), rate, 100) };
    });
}

/**
 * options: { from, to (both optional), groupBy: 'task' | 'project',
 * includeNonBillable, hourlyRate }. Groups open time into invoice lines.
 */
function timeLines(db, userId, clientId, options) {
  const from = options.from ? requiredDate(options.from, 'period') : null;
  const to = options.to ? requiredDate(options.to, 'period') : null;
  if (from && to && from > to) throw new AuthError('The start date must be on or before the end date.', 'period');
  const inPeriod = openTime(db, userId, clientId).filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  const entries = options.includeNonBillable ? inPeriod : inPeriod.filter((e) => e.billable);
  const byProject = options.groupBy === 'project';
  const groups = new Map();
  for (const e of entries) {
    const key = byProject ? e.projectId : e.taskId;
    if (!groups.has(key)) {
      groups.set(key, { description: byProject ? e.projectName : e.taskTitle, detail: byProject ? null : e.projectName, seconds: 0, entryIds: [] });
    }
    const g = groups.get(key);
    g.seconds += e.seconds;
    g.entryIds.push(e.id);
  }
  // Under 18 seconds in all rounds to 0.00 hours: nothing to bill.
  const lines = [...groups.values()].map((g) => ({ ...g, quantity: hundredths(g.seconds) })).filter((g) => g.quantity > 0);
  const dates = entries.map((e) => e.date).sort();
  return {
    lines,
    from: from ?? dates[0] ?? null,
    to: to ?? dates.at(-1) ?? null,
    nonBillableSeconds: inPeriod.filter((e) => !e.billable).reduce((n, e) => n + e.seconds, 0)
  };
}

function invoiceCurrency(db, clientId) {
  return db.prepare('SELECT currency FROM clients WHERE id = ?').get(clientId).currency ?? accountCurrency(db);
}

/** What an invoice with these options would hold, for the "New invoice" dialog. */
export function previewInvoice(db, userId, clientId, options = {}) {
  requireInvoices(db, userId);
  clientRow(db, clientId);
  const currency = invoiceCurrency(db, clientId);
  const { lines, nonBillableSeconds } = timeLines(db, userId, clientId, options);
  const rate = parseDecimal(options.hourlyRate, currencyDigits(currency));
  return {
    currency,
    lineCount: lines.length,
    quantity: lines.reduce((n, l) => n + l.quantity, 0),
    nonBillableSeconds,
    amount: rate > 0 ? lines.reduce((n, l) => n + mulDiv(l.quantity, rate, 100), 0) : null
  };
}

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------
const INVOICE_COLUMNS = `i.id, i.client_id AS clientId, c.name AS clientName, i.status, i.number, i.currency,
  i.period_from AS periodFrom, i.period_to AS periodTo, i.issue_date AS issueDate, i.due_date AS dueDate,
  i.paid_on AS paidOn, i.tax_rate AS taxRate, i.notes, i.created_at AS createdAt`;

function invoiceRow(db, invoiceId) {
  const row = db
    .prepare(`SELECT ${INVOICE_COLUMNS}, i.parties FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.id = ?`)
    .get(invoiceId ?? null);
  if (!row) throw notFound('invoice');
  return row;
}

function draftRow(db, invoiceId) {
  const row = invoiceRow(db, invoiceId);
  if (row.status !== 'draft') throw new AuthError('This invoice has been issued, so it can’t be changed.');
  return row;
}

const withTotals = (subtotal, rate) => {
  const tax = mulDiv(subtotal, rate, 10000);
  return { subtotal, tax, total: subtotal + tax };
};
const pastDue = (i) => i.status === 'issued' && i.dueDate < localToday();

/** Newest first, drafts on top. clientId narrows to one client. */
export function listInvoices(db, userId, clientId = null) {
  requireInvoices(db, userId);
  return db
    .prepare(
      `SELECT ${INVOICE_COLUMNS}, COALESCE((SELECT SUM(l.amount) FROM invoice_lines l WHERE l.invoice_id = i.id), 0) AS subtotal
         FROM invoices i JOIN clients c ON c.id = i.client_id
        WHERE ? IS NULL OR i.client_id = ?
        ORDER BY i.status = 'draft' DESC, i.issue_date DESC, i.created_at DESC`
    )
    .all(clientId, clientId)
    .map(({ subtotal, notes, ...i }) => ({ ...i, ...withTotals(subtotal, i.taxRate), pastDue: pastDue(i) }));
}

/** The names and addresses to print: kept with an issued invoice, current for a draft. */
function currentParties(db, clientId) {
  const from = db
    .prepare(
      `SELECT COALESCE(legal_name, business_name) AS name, email, phone, website, tax_id AS taxId, payment_details AS paymentDetails,
              address_line1 AS addressLine1, address_line2 AS addressLine2, city, region, postal_code AS postalCode, country
         FROM account WHERE id = 1`
    )
    .get();
  const { billingName, billingEmail, ...to } = db.prepare(`SELECT name, email, ${BILLING_COLUMNS} FROM clients WHERE id = ?`).get(clientId);
  return { from: from ?? { name: '' }, to: { ...to, name: billingName ?? to.name, email: billingEmail ?? to.email } };
}

/** "INV-0009" -> "INV-0010": the last issued number plus one. */
function nextNumber(db) {
  const last = db.prepare('SELECT number FROM invoices WHERE number IS NOT NULL ORDER BY issue_date DESC, rowid DESC LIMIT 1').get()?.number;
  let next = last ?? 'INV-0000';
  do {
    next = /\d+$/.test(next) ? next.replace(/\d+$/, (n) => String(BigInt(n) + 1n).padStart(n.length, '0')) : `${next}-1`;
  } while (db.prepare('SELECT 1 FROM invoices WHERE number = ?').get(next));
  return next;
}

export function getInvoice(db, userId, invoiceId) {
  requireInvoices(db, userId);
  const { parties, ...i } = invoiceRow(db, invoiceId);
  const digits = currencyDigits(i.currency);
  const lines = db
    .prepare(
      `SELECT l.id, l.description, l.detail, l.quantity, l.unit, l.unit_price AS unitPrice, l.amount,
              EXISTS (SELECT 1 FROM time_entries e WHERE e.invoice_line_id = l.id) AS fromTime
         FROM invoice_lines l WHERE l.invoice_id = ? ORDER BY l.sort_order, l.rowid`
    )
    .all(invoiceId)
    // The *Text values are what the edit form shows.
    .map((l) => ({ ...l, fromTime: !!l.fromTime, quantityText: decimalText(l.quantity, 2), unitPriceText: decimalText(l.unitPrice, digits) }));
  const terms = db.prepare('SELECT invoice_terms_days AS days FROM account WHERE id = 1').get()?.days ?? 30;
  return {
    ...i,
    ...withTotals(lines.reduce((n, l) => n + l.amount, 0), i.taxRate),
    taxRateText: percentText(i.taxRate),
    pastDue: pastDue(i),
    parties: parties ? JSON.parse(parties) : currentParties(db, i.clientId),
    lines,
    ...(i.status === 'draft' ? { suggested: { number: nextNumber(db), issueDate: localToday(), dueDate: addDays(localToday(), terms), termsDays: terms } } : {})
  };
}

function checkTotals(db, invoiceId) {
  const { n, size } = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(ABS(amount)), 0) AS size FROM invoice_lines WHERE invoice_id = ?').get(invoiceId);
  if (size > MAX_AMOUNT) throw new AuthError('This invoice’s total is too large.');
  return n;
}

const insertLine = (db, invoiceId, line, order) => {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO invoice_lines (id, invoice_id, description, detail, quantity, unit, unit_price, amount, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, invoiceId, line.description, line.detail ?? null, line.quantity, line.unit, line.unitPrice, mulDiv(line.quantity, line.unitPrice, 100), order);
  return id;
};

/**
 * Makes a draft. options: { fromTime, ...the time options above }. Without
 * fromTime it starts empty, for fixed prices.
 */
export function createInvoice(db, userId, clientId, options = {}) {
  requireInvoices(db, userId);
  const client = clientRow(db, clientId);
  const currency = invoiceCurrency(db, clientId);
  const id = randomUUID();
  db.transaction(() => {
    let time = { lines: [], from: null, to: null };
    let rate = 0;
    if (options.fromTime) {
      time = timeLines(db, userId, clientId, options);
      if (!time.lines.length) throw new AuthError('There is no time to invoice with these choices.');
      rate = rateUnits(options.hourlyRate, currency);
      if (rate === null) throw new AuthError('Enter an hourly rate.', 'hourlyRate');
    }
    const tax = db.prepare('SELECT invoice_tax_rate AS rate FROM account WHERE id = 1').get()?.rate ?? 0;
    db.prepare(
      `INSERT INTO invoices (id, client_id, currency, period_from, period_to, tax_rate, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, clientId, currency, time.from, time.to, tax, userId);
    const hold = db.prepare('UPDATE time_entries SET invoice_line_id = ? WHERE id = ?');
    time.lines.forEach((line, order) => {
      const lineId = insertLine(db, id, { ...line, unit: 'hour', unitPrice: rate }, order);
      for (const entryId of line.entryIds) hold.run(lineId, entryId);
    });
    checkTotals(db, id);
    log(db, userId, 'invoice', id, 'created', { client: client.name });
  })();
  return getInvoice(db, userId, id);
}

/** patch: { taxRate, notes } of a draft. */
export function updateInvoice(db, userId, invoiceId, patch = {}) {
  requireInvoices(db, userId);
  draftRow(db, invoiceId);
  const rate = taxRate(patch.taxRate);
  const notes = optional(patch.notes, 'notes', 'notes', 1000);
  db.prepare(`UPDATE invoices SET tax_rate = ?, notes = ?, updated_at = ${NOW} WHERE id = ?`).run(rate, notes, invoiceId);
  return getInvoice(db, userId, invoiceId);
}

function lineValues(input, currency) {
  const description = optional(input.description, 'description', 'description', 500);
  if (!description) throw new AuthError('Enter a description.', 'description');
  const quantity = parseDecimal(input.quantity, 2);
  if (quantity === null || quantity <= 0) throw new AuthError('Enter a number above 0, like 1 or 2.5.', 'quantity');
  const digits = currencyDigits(currency);
  const unitPrice = parseDecimal(input.unitPrice, digits);
  if (unitPrice === null) throw new AuthError(`Enter an amount in ${currency}, like ${digits ? `120.${'5'.padEnd(digits, '0')}` : '120'}.`, 'unitPrice');
  return { description, quantity, unit: input.unit === 'hour' ? 'hour' : 'item', unitPrice };
}

/** input: { description, quantity, unit: 'hour' | 'item', unitPrice }. A price below zero is a discount. */
export function addInvoiceLine(db, userId, invoiceId, input = {}) {
  requireInvoices(db, userId);
  const line = lineValues(input, draftRow(db, invoiceId).currency);
  db.transaction(() => {
    const { n } = db.prepare('SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM invoice_lines WHERE invoice_id = ?').get(invoiceId);
    insertLine(db, invoiceId, line, n);
    checkTotals(db, invoiceId);
  })();
  return getInvoice(db, userId, invoiceId);
}

function lineRow(db, lineId) {
  const row = db.prepare('SELECT id, invoice_id AS invoiceId FROM invoice_lines WHERE id = ?').get(lineId ?? null);
  if (!row) throw notFound('invoice line');
  return { ...row, invoice: draftRow(db, row.invoiceId) };
}

export function updateInvoiceLine(db, userId, lineId, input = {}) {
  requireInvoices(db, userId);
  const { invoiceId, invoice } = lineRow(db, lineId);
  const v = lineValues(input, invoice.currency);
  db.transaction(() => {
    db.prepare('UPDATE invoice_lines SET description = ?, quantity = ?, unit = ?, unit_price = ?, amount = ? WHERE id = ?').run(
      v.description, v.quantity, v.unit, v.unitPrice, mulDiv(v.quantity, v.unitPrice, 100), lineId
    );
    checkTotals(db, invoiceId);
  })();
  return getInvoice(db, userId, invoiceId);
}

/** Its time, if any, can be invoiced again. */
export function removeInvoiceLine(db, userId, lineId) {
  requireInvoices(db, userId);
  const { invoiceId } = lineRow(db, lineId);
  db.prepare('DELETE FROM invoice_lines WHERE id = ?').run(lineId);
  return getInvoice(db, userId, invoiceId);
}

/** input: { number, issueDate, dueDate }. Fixes the invoice as it is now. */
export function issueInvoice(db, userId, invoiceId, input = {}) {
  requireInvoices(db, userId);
  const { clientId } = draftRow(db, invoiceId);
  const number = optional(input.number, 'number', 'invoice number', 40);
  if (!number) throw new AuthError('Enter an invoice number.', 'number');
  if (db.prepare('SELECT 1 FROM invoices WHERE number = ?').get(number)) throw new AuthError('Another invoice already has this number.', 'number');
  const issueDate = requiredDate(input.issueDate, 'issueDate');
  const dueDate = requiredDate(input.dueDate, 'dueDate');
  if (dueDate < issueDate) throw new AuthError('The due date must be on or after the invoice date.', 'dueDate');
  if (!checkTotals(db, invoiceId)) throw new AuthError('Add at least one line first.');
  if (getInvoice(db, userId, invoiceId).total < 0) throw new AuthError('The total is below zero. Change the lines first.');
  db.transaction(() => {
    db.prepare(
      `UPDATE invoices SET status = 'issued', number = ?, issue_date = ?, due_date = ?, parties = ?, updated_at = ${NOW} WHERE id = ?`
    ).run(number, issueDate, dueDate, JSON.stringify(currentParties(db, clientId)), invoiceId);
    log(db, userId, 'invoice', invoiceId, 'issued', { number });
  })();
  return getInvoice(db, userId, invoiceId);
}

function moveStatus(db, userId, invoiceId, from, to, paidOn, message) {
  requireInvoices(db, userId);
  const row = invoiceRow(db, invoiceId);
  if (row.status !== from) throw new AuthError(message);
  db.transaction(() => {
    db.prepare(`UPDATE invoices SET status = ?, paid_on = ?, updated_at = ${NOW} WHERE id = ?`).run(to, paidOn, invoiceId);
    if (to === 'void') {
      db.prepare('UPDATE time_entries SET invoice_line_id = NULL WHERE invoice_line_id IN (SELECT id FROM invoice_lines WHERE invoice_id = ?)').run(invoiceId);
    }
    log(db, userId, 'invoice', invoiceId, to === 'issued' ? 'unpaid' : to, { number: row.number });
  })();
  return getInvoice(db, userId, invoiceId);
}

export function markInvoicePaid(db, userId, invoiceId, paidOn) {
  requireInvoices(db, userId);
  if (requiredDate(paidOn, 'paidOn') > localToday()) throw new AuthError('The date can’t be in the future.', 'paidOn');
  return moveStatus(db, userId, invoiceId, 'issued', 'paid', paidOn, 'Only an issued invoice can be marked as paid.');
}

export const markInvoiceUnpaid = (db, userId, invoiceId) =>
  moveStatus(db, userId, invoiceId, 'paid', 'issued', null, 'This invoice is not marked as paid.');

/** Cancels an issued invoice. It keeps its number; its time can be invoiced again. */
export const voidInvoice = (db, userId, invoiceId) =>
  moveStatus(db, userId, invoiceId, 'issued', 'void', null, 'Only an issued invoice that isn’t paid can be voided.');

/** Deletes a draft; its time can be invoiced again. */
export function deleteInvoice(db, userId, invoiceId) {
  requireInvoices(db, userId);
  const row = invoiceRow(db, invoiceId);
  if (row.status !== 'draft') throw new AuthError('Only a draft can be deleted. Void this invoice instead.');
  db.transaction(() => {
    db.prepare('DELETE FROM invoices WHERE id = ?').run(invoiceId);
    log(db, userId, 'invoice', invoiceId, 'deleted', { client: row.clientName });
  })();
  return true;
}

/** Checks access before the save dialog opens and suggests a file name. */
export function checkInvoiceExport(db, userId, invoiceId) {
  requirePermission(db, userId, 'data.export', 'Your role cannot export data.');
  const i = getInvoice(db, userId, invoiceId);
  return { fileName: `${safeName(i.number ?? 'Draft-invoice')}-${safeName(i.clientName)}.pdf` };
}

export function recordInvoiceExport(db, userId, invoiceId, fileName) {
  log(db, userId, 'invoice', invoiceId, 'exported', { fileName });
}
