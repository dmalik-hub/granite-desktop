// Invoices: exact totals, billing time once only, the draft/issued/paid/void
// steps, what is fixed when issued, and access.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from '../src/main/db/sqlite.js';
import { openDatabase } from '../src/main/db/index.js';
import { migrations } from '../src/main/db/migrations/index.js';
import { currentVersion, migrate } from '../src/main/db/migrate.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace } from '../src/main/services/workspace.js';
import { addDays, localToday } from '../src/main/services/recurrence.js';
import { currencyDigits, decimalText, mulDiv, parseDecimal } from '../src/main/services/money.js';
import * as work from '../src/main/services/work.js';
import * as people from '../src/main/services/users.js';
import * as clients from '../src/main/services/clients.js';
import * as tracking from '../src/main/services/time.js';
import * as inv from '../src/main/services/invoices.js';

const PW = 'correct horse';
const TODAY = localToday();
const day = (n) => addDays(TODAY, n);

async function seed() {
  const db = openDatabase(':memory:');
  const owner = (await setupOwner(db, { businessName: 'Acme', displayName: 'Dana', username: 'dana', password: PW, confirmPassword: PW })).id;
  const user = async (username, roleId) =>
    (await people.createUser(db, owner, { displayName: username, username, roleId, password: 'temp-pass-1', confirmPassword: 'temp-pass-1' })).id;
  const client = clients.createClient(db, owner, { name: 'Northwind', email: 'hello@northwind.example' });
  const space = createSpace(db, owner, { name: 'Client work', kind: 'client', clientId: client.id });
  const site = work.createProject(db, owner, { spaceId: space.id, name: 'Website' });
  const ads = work.createProject(db, owner, { spaceId: space.id, name: 'Ads' });
  const task = (projectId, title) => work.createTask(db, owner, { projectId, title }).id;
  const time = (taskId, date, duration, billable = true) => tracking.addTimeEntry(db, owner, taskId, { date, duration, billable });
  return { db, owner, user, client, space, site, ads, task, time };
}
const TIME = { fromTime: true, groupBy: 'task', hourlyRate: '85.50' };
const ISSUE = { number: 'INV-0001', issueDate: TODAY, dueDate: day(30) };

test('money is exact', () => {
  assert.equal(parseDecimal('1,200.5', 2), 120050);
  assert.equal(parseDecimal('-3', 2), -300);
  assert.equal(parseDecimal('0.10', 1), 1, 'extra zeros are fine');
  for (const bad of ['', '1.234', '12,34', '1.200,50', 'abc', '1e5', '.', '--1']) assert.equal(parseDecimal(bad, 2), null, bad);
  assert.equal(decimalText(5, 2), '0.05');
  assert.equal(decimalText(-120050, 2), '-1200.50');
  assert.equal(decimalText(85, 0), '85');
  assert.deepEqual(['USD', 'JPY', 'KWD'].map(currencyDigits), [2, 0, 3]);
  assert.equal(mulDiv(5, 1, 10), 1, 'halves round up');
  assert.equal(mulDiv(-5, 1, 10), -1, 'and the same way below zero');
});

test('a draft groups billable time and holds it', async () => {
  const { db, owner, client, site, ads, task, time } = await seed();
  const [home, copy] = [task(site.id, 'Home page'), task(ads.id, 'Ad copy')];
  time(home, day(-9), '1h 20m');
  time(home, day(-3), '1h');
  time(copy, day(-2), '30m');
  time(copy, day(-2), '4h', false);
  tracking.startTimer(db, owner, copy);

  const [open] = inv.unbilledByClient(db, owner);
  assert.deepEqual([open.billableSeconds, open.otherSeconds, open.value], [10200, 14400, null]);
  const preview = inv.previewInvoice(db, owner, client.id, TIME);
  assert.deepEqual([preview.lineCount, preview.quantity, preview.nonBillableSeconds, preview.amount], [2, 283, 14400, 19922 + 4275]);

  const i = inv.createInvoice(db, owner, client.id, TIME);
  assert.equal(i.status, 'draft');
  assert.deepEqual(i.lines.map((l) => [l.description, l.detail, l.quantityText, l.unitPriceText, l.amount, l.fromTime]), [
    ['Ad copy', 'Ads', '0.50', '85.50', 4275, true],
    ['Home page', 'Website', '2.33', '85.50', 19922, true]
  ]);
  assert.deepEqual([i.subtotal, i.tax, i.total], [24197, 0, 24197]);
  assert.deepEqual([i.periodFrom, i.periodTo], [day(-9), day(-2)]);
  assert.throws(() => inv.createInvoice(db, owner, client.id, TIME), /no time to invoice/);

  // Held time can't change; removing its line frees it.
  const held = tracking.taskTime(db, owner, home).entries[0];
  assert.deepEqual([held.invoiced, held.canEdit], [true, false]);
  assert.throws(() => tracking.updateTimeEntry(db, owner, held.id, { duration: '9h' }), /on an invoice/);
  assert.throws(() => tracking.deleteTimeEntry(db, owner, held.id), /on an invoice/);
  inv.removeInvoiceLine(db, owner, i.lines[1].id);
  assert.equal(inv.unbilledByClient(db, owner)[0].billableSeconds, 8400);
  inv.deleteInvoice(db, owner, i.id);
  assert.equal(inv.unbilledByClient(db, owner)[0].billableSeconds, 10200);
});

test('period, project grouping and non-billable time', async () => {
  const { db, owner, client, site, ads, task, time } = await seed();
  const [a, b, c] = [task(site.id, 'A'), task(site.id, 'B'), task(ads.id, 'C')];
  time(a, day(-9), '1h');
  time(a, day(-5), '1h');
  time(b, day(-1), '1h', false);
  time(c, TODAY, '1h');
  const i = inv.createInvoice(db, owner, client.id, { ...TIME, groupBy: 'project', from: day(-5), to: day(-1), includeNonBillable: true });
  assert.deepEqual(i.lines.map((l) => [l.description, l.detail, l.quantity]), [['Website', null, 200]]);
  assert.deepEqual([i.periodFrom, i.periodTo], [day(-5), day(-1)]);
  assert.equal(inv.unbilledByClient(db, owner)[0].billableSeconds, 7200, 'time outside the period stays');
  assert.throws(() => inv.previewInvoice(db, owner, client.id, { from: TODAY, to: day(-1) }), /on or before/);
});

test('own lines, discounts, tax and checks', async () => {
  const { db, owner, client } = await seed();
  people.updateAccountProfile(db, owner, { businessName: 'Acme', invoiceTaxRate: '7.5', invoiceTermsDays: '14', currency: 'usd' });
  let i = inv.createInvoice(db, owner, client.id, {});
  assert.throws(() => inv.issueInvoice(db, owner, i.id, ISSUE), /at least one line/);
  i = inv.addInvoiceLine(db, owner, i.id, { description: 'Logo', quantity: '1', unitPrice: '1,000' });
  i = inv.addInvoiceLine(db, owner, i.id, { description: 'Discount', quantity: '1', unitPrice: '-99.99' });
  assert.deepEqual([i.subtotal, i.tax, i.total, i.taxRateText], [90001, 6750, 96751, '7.5']);
  assert.equal(i.suggested.dueDate, day(14));
  i = inv.updateInvoiceLine(db, owner, i.lines[0].id, { description: 'Logo', quantity: '0.5', unitPrice: '1000' });
  assert.equal(i.subtotal, 40001);
  assert.equal(inv.updateInvoice(db, owner, i.id, { taxRate: '', notes: ' Thanks ' }).taxRate, 0);
  for (const [field, bad] of [['quantity', { quantity: '0' }], ['quantity', { quantity: '1.234' }], ['unitPrice', { unitPrice: 'x' }], ['description', { description: ' ' }]]) {
    assert.throws(() => inv.addInvoiceLine(db, owner, i.id, { description: 'x', quantity: '1', unitPrice: '1', ...bad }), (e) => e.field === field);
  }
  assert.throws(() => inv.addInvoiceLine(db, owner, i.id, { description: 'x', quantity: '999999999', unitPrice: '999999999' }), /too large/);
  assert.equal(inv.getInvoice(db, owner, i.id).lines.length, 2, 'a refused line is not kept');
  assert.throws(() => inv.updateInvoice(db, owner, i.id, { taxRate: '101' }), /percentage/);
  inv.addInvoiceLine(db, owner, i.id, { description: 'Too much off', quantity: '1', unitPrice: '-5000' });
  assert.throws(() => inv.issueInvoice(db, owner, i.id, ISSUE), /below zero/);
});

test('issuing fixes the invoice; then paid, unpaid and void', async () => {
  const { db, owner, client, site, task, time } = await seed();
  const t = task(site.id, 'Build');
  time(t, day(-1), '2h');
  inv.updateClientBilling(db, owner, client.id, { billingName: 'Northwind LLC', city: 'Oslo' });
  const { id } = inv.createInvoice(db, owner, client.id, TIME);
  assert.equal(inv.getInvoice(db, owner, id).suggested.number, 'INV-0001');
  assert.throws(() => inv.issueInvoice(db, owner, id, { ...ISSUE, dueDate: day(-1) }), /on or after/);
  assert.throws(() => inv.markInvoicePaid(db, owner, id, TODAY), /Only an issued/);
  inv.issueInvoice(db, owner, id, { ...ISSUE, issueDate: day(-40), dueDate: day(-10) });

  inv.updateClientBilling(db, owner, client.id, { billingName: 'Renamed' });
  const issued = inv.getInvoice(db, owner, id);
  assert.deepEqual([issued.parties.to.name, issued.parties.to.city, issued.parties.to.email], ['Northwind LLC', 'Oslo', 'hello@northwind.example']);
  assert.equal(issued.pastDue, true);
  for (const change of [
    () => inv.addInvoiceLine(db, owner, id, { description: 'x', quantity: '1', unitPrice: '1' }),
    () => inv.removeInvoiceLine(db, owner, issued.lines[0].id),
    () => inv.updateInvoice(db, owner, id, {}),
    () => inv.issueInvoice(db, owner, id, ISSUE)
  ]) assert.throws(change, /has been issued/);
  assert.throws(() => inv.deleteInvoice(db, owner, id), /Only a draft/);
  assert.throws(() => clients.deleteClient(db, owner, client.id), /has invoices/);

  // Deleting the task leaves the invoice as it was.
  work.deleteTask(db, owner, t);
  assert.equal(inv.getInvoice(db, owner, id).total, 17100);

  assert.throws(() => inv.markInvoicePaid(db, owner, id, day(1)), /future/);
  const paid = inv.markInvoicePaid(db, owner, id, TODAY);
  assert.deepEqual([paid.status, paid.paidOn, paid.pastDue], ['paid', TODAY, false]);
  assert.throws(() => inv.voidInvoice(db, owner, id), /isn’t paid/);
  assert.equal(inv.markInvoiceUnpaid(db, owner, id).paidOn, null);
  assert.equal(inv.voidInvoice(db, owner, id).status, 'void');
});

test('voiding frees the time and keeps the number', async () => {
  const { db, owner, client, site, task, time } = await seed();
  time(task(site.id, 'Build'), TODAY, '2h');
  const first = inv.createInvoice(db, owner, client.id, TIME);
  inv.issueInvoice(db, owner, first.id, { ...ISSUE, number: 'A-099' });
  inv.voidInvoice(db, owner, first.id);
  const second = inv.createInvoice(db, owner, client.id, TIME);
  assert.equal(second.suggested.number, 'A-100');
  assert.throws(() => inv.issueInvoice(db, owner, second.id, { ...ISSUE, number: 'a-099' }), /already has this number/);
  assert.equal(inv.getInvoice(db, owner, first.id).lines.length, 1, 'the void invoice still shows its lines');
  assert.deepEqual(inv.listInvoices(db, owner).map((i) => i.status), ['draft', 'void']);
});

test('rates follow the currency of the client, or of the account', async () => {
  const { db, owner, client, site, task, time } = await seed();
  time(task(site.id, 'Build'), TODAY, '1h');
  assert.equal(inv.updateClientBilling(db, owner, client.id, { hourlyRate: '1,250' }).hourlyRate, '1250.00');
  assert.deepEqual([inv.unbilledByClient(db, owner)[0].currency, inv.unbilledByClient(db, owner)[0].value], ['USD', 125000]);
  assert.throws(() => inv.updateClientBilling(db, owner, client.id, { currency: 'JPY', hourlyRate: '85.50' }), (e) => e.field === 'hourlyRate');
  assert.throws(() => inv.updateClientBilling(db, owner, client.id, { currency: 'XQQ' }), /Choose a currency/);
  inv.updateClientBilling(db, owner, client.id, { currency: 'KWD', hourlyRate: '30.125' });
  assert.equal(inv.createInvoice(db, owner, client.id, { ...TIME, hourlyRate: '30.125' }).total, 30125);
});

test('members see billing addresses but no rates or invoices', async () => {
  const { db, owner, user, client, space, site, task, time } = await seed();
  time(task(site.id, 'Secret build'), TODAY, '1h');
  inv.updateClientBilling(db, owner, client.id, { city: 'Oslo', hourlyRate: '85' });
  const { id } = inv.createInvoice(db, owner, client.id, TIME);
  const member = await user('mia', 'role_member');
  const seen = inv.clientBilling(db, member, client.id);
  assert.equal(seen.city, 'Oslo');
  assert.equal('hourlyRate' in seen, false);
  for (const call of [
    () => inv.listInvoices(db, member), () => inv.getInvoice(db, member, id), () => inv.unbilledByClient(db, member),
    () => inv.previewInvoice(db, member, client.id), () => inv.createInvoice(db, member, client.id, TIME), () => inv.deleteInvoice(db, member, id),
    () => inv.updateClientBilling(db, member, client.id, {}), () => inv.checkInvoiceExport(db, member, id)
  ]) assert.throws(call, /Your role cannot/);
  const guest = await user('gus', 'role_guest');
  assert.throws(() => inv.clientBilling(db, guest, client.id), /cannot see clients/);
  const manager = await user('max', 'role_manager');
  assert.equal(inv.checkInvoiceExport(db, manager, id).fileName, 'Draft-invoice-Northwind.pdf');

  inv.deleteInvoice(db, owner, id);
  db.prepare('UPDATE spaces SET is_private = 1 WHERE id = ?').run(space.id);
  assert.deepEqual(inv.unbilledByClient(db, manager), [], 'time in private spaces stays private');
});

test('account invoice defaults: only what is sent changes', async () => {
  const { db, owner } = await seed();
  people.updateAccountProfile(db, owner, { businessName: 'Acme', currency: 'SAR', invoiceTermsDays: '0', invoiceTaxRate: '15', paymentDetails: 'IBAN 1' });
  const a = people.updateAccountProfile(db, owner, { businessName: 'Acme' });
  assert.deepEqual([a.currency, a.invoiceTermsDays, a.invoiceTaxRate], ['SAR', 0, '15']);
  assert.throws(() => people.updateAccountProfile(db, owner, { businessName: 'Acme', invoiceTermsDays: '400' }), /365/);
});

test('upgrading a 0.5.10 database keeps its data', () => {
  const db = openDatabase(':memory:');
  const old = new Database(':memory:');
  migrate(old, migrations.filter((m) => m.version < 10));
  old.exec("INSERT INTO account (id, business_name) VALUES (1, 'Acme'); INSERT INTO clients (id, name) VALUES ('c1', 'Northwind')");
  assert.equal(migrate(old).length, migrations.filter((m) => m.version >= 10).length);
  assert.deepEqual(old.prepare('SELECT name, currency FROM clients').all(), [{ name: 'Northwind', currency: null }]);
  assert.equal(old.prepare('SELECT invoice_terms_days AS d FROM account').get().d, 30);
  assert.equal(currentVersion(old), currentVersion(db));
});
