// The invoice itself: the same content in the app and in the PDF. A draft in
// the app also gets a menu on each line (lineActions).
//
// Carbon sources: a structured list for the read-only facts
// (carbon-website components/structured-list/usage.mdx) and a data table for
// the lines (components/data-table/usage.mdx).
import {
  Column,
  Grid,
  Stack,
  StructuredListBody,
  StructuredListCell,
  StructuredListRow,
  StructuredListWrapper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@carbon/react';
import { dayTitle } from '../work/format.js';
import { money, quantityText } from './money.jsx';

export const longDate = (iso) => dayTitle(iso, { month: 'short', day: 'numeric', year: 'numeric' });
export const invoiceTitle = (i) => (i.number ? `Invoice ${i.number}` : 'Draft invoice');

function Party({ label, party }) {
  const lines = [
    party.addressLine1,
    party.addressLine2,
    [party.city, party.region, party.postalCode].filter(Boolean).join(', '),
    party.country,
    party.taxId && `Tax ID: ${party.taxId}`,
    party.email,
    party.phone,
    party.website
  ].filter(Boolean);
  return (
    <section aria-label={label}>
      <p className="granite-type-label-01 granite-muted">{label}</p>
      <p className="granite-type-heading-compact-01">{party.name}</p>
      {lines.map((line, n) => (
        <p key={n} className="granite-type-body-01">
          {line}
        </p>
      ))}
    </section>
  );
}

export default function InvoiceDocument({ invoice: i, lineActions }) {
  const status = { paid: i.paidOn && `Paid ${longDate(i.paidOn)}`, void: 'Void' }[i.status];
  const facts = [
    ['Invoice date', i.issueDate ? longDate(i.issueDate) : 'Set when issued'],
    ['Due date', i.dueDate ? longDate(i.dueDate) : 'Set when issued'],
    i.periodFrom && ['Work done', i.periodFrom === i.periodTo ? longDate(i.periodFrom) : `${longDate(i.periodFrom)} – ${longDate(i.periodTo)}`],
    ['Currency', i.currency],
    status && ['Status', status]
  ].filter(Boolean);
  const amount = (units) => money(units, i.currency);
  const total = (label, units, strong) => (
    <TableRow className={strong ? 'granite-invoice__total' : undefined}>
      <TableCell colSpan={3}>{label}</TableCell>
      <TableCell>{amount(units)}</TableCell>
      {lineActions && <TableCell />}
    </TableRow>
  );
  return (
    <article className="granite-report" aria-labelledby="invoice-title">
      <Stack gap={7}>
        <h2 id="invoice-title" className="granite-report__title">
          {invoiceTitle(i)}
        </h2>
        <Grid withRowGap>
          <Column sm={4} md={4} lg={8}>
            <Stack gap={6}>
              <Party label="From" party={i.parties.from} />
              <Party label="Bill to" party={i.parties.to} />
            </Stack>
          </Column>
          <Column sm={4} md={4} lg={8}>
            <StructuredListWrapper isCondensed aria-label="Invoice details" className="granite-invoice__facts">
              <StructuredListBody>
                {facts.map(([label, value]) => (
                  <StructuredListRow key={label}>
                    <StructuredListCell noWrap>{label}</StructuredListCell>
                    <StructuredListCell>{value}</StructuredListCell>
                  </StructuredListRow>
                ))}
              </StructuredListBody>
            </StructuredListWrapper>
          </Column>
        </Grid>

        <Table size="md" aria-label="Invoice lines" className="granite-invoice__lines">
          <TableHead>
            <TableRow>
              <TableHeader>Description</TableHeader>
              <TableHeader>Quantity</TableHeader>
              <TableHeader>Price</TableHeader>
              <TableHeader>Amount</TableHeader>
              {lineActions && <TableHeader aria-label="Actions" />}
            </TableRow>
          </TableHead>
          <TableBody>
            {i.lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  {l.description}
                  {l.detail && <div className="granite-type-helper-text-01 granite-muted">{l.detail}</div>}
                </TableCell>
                <TableCell>{quantityText(l.quantity, l.unit)}</TableCell>
                <TableCell>{amount(l.unitPrice)}</TableCell>
                <TableCell>{amount(l.amount)}</TableCell>
                {lineActions && <TableCell className="cds--table-column-menu">{lineActions(l)}</TableCell>}
              </TableRow>
            ))}
            {!i.lines.length && (
              <TableRow>
                <TableCell colSpan={lineActions ? 5 : 4}>No lines yet.</TableCell>
              </TableRow>
            )}
            {i.taxRate > 0 && total('Subtotal', i.subtotal)}
            {i.taxRate > 0 && total(`Tax (${i.taxRateText}%)`, i.tax)}
            {total('Total', i.total, true)}
          </TableBody>
        </Table>

        {i.notes && <TextBlock title="Notes" text={i.notes} />}
        {i.parties.from.paymentDetails && <TextBlock title="Payment details" text={i.parties.from.paymentDetails} />}
      </Stack>
    </article>
  );
}

function TextBlock({ title, text }) {
  return (
    <section className="granite-invoice__text">
      <h3 className="granite-type-heading-compact-01">{title}</h3>
      <p className="granite-type-body-01 granite-prewrap">{text}</p>
    </section>
  );
}
