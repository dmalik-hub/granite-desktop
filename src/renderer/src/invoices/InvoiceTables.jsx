// Invoices in a data table, for the Invoices page and a client's page.
import {
  DataTable,
  Link,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TableToolbar,
  TableToolbarContent,
  Tag
} from '@carbon/react';
import { longDate } from './InvoiceDocument.jsx';
import { money } from './money.jsx';

const STATUSES = {
  draft: { label: 'Draft', tag: 'gray' },
  issued: { label: 'Issued', tag: 'blue' },
  late: { label: 'Past due', tag: 'red' },
  paid: { label: 'Paid', tag: 'green' },
  void: { label: 'Void', tag: 'outline' }
};
export const INVOICE_FILTERS = [{ id: 'all', text: 'All invoices' }, ...Object.entries(STATUSES).map(([id, s]) => ({ id, text: s.label }))];

/** "Past due" is an issued invoice after its due date; the filter "Issued" holds both. */
export const matchesFilter = (i, id) => id === 'all' || (id === 'late' ? i.pastDue : i.status === id);

export function InvoiceTag({ invoice }) {
  const s = STATUSES[invoice.pastDue ? 'late' : invoice.status];
  return (
    <Tag type={s.tag} size="sm" className="granite-tag-tight">
      {s.label}
    </Tag>
  );
}

export function PageLink({ to, navigate, children }) {
  return (
    <Link
      href="#"
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </Link>
  );
}

const HEADERS = [
  { key: 'number', header: 'Invoice' },
  { key: 'clientName', header: 'Client' },
  { key: 'status', header: 'Status' },
  { key: 'issueDate', header: 'Invoice date' },
  { key: 'dueDate', header: 'Due date' },
  { key: 'total', header: 'Total' }
];

/** title, description, action (a toolbar button) and what to say when empty. */
export default function InvoicesTable({ invoices, title, description, action, empty, showClient, navigate }) {
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const shown = showClient ? HEADERS : HEADERS.filter((h) => h.key !== 'clientName');
  return (
    <DataTable rows={invoices} headers={shown}>
      {({ rows, headers, getHeaderProps, getRowProps, getTableProps, getToolbarProps, getTableContainerProps }) => (
        <TableContainer title={title} description={description} {...getTableContainerProps()}>
          {action && (
            <TableToolbar {...getToolbarProps()} aria-label={`${title} toolbar`}>
              <TableToolbarContent>{action}</TableToolbarContent>
            </TableToolbar>
          )}
          {invoices.length > 0 ? (
            <Table {...getTableProps()} aria-label={title}>
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader key={header.key} {...getHeaderProps({ header })}>
                      {header.header}
                    </TableHeader>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => {
                  const i = byId.get(row.id);
                  if (!i) return null;
                  return (
                    <TableRow key={row.id} {...getRowProps({ row })}>
                      <TableCell>
                        <PageLink to={{ page: 'invoice', id: i.id }} navigate={navigate}>
                          {i.number ?? 'Draft'}
                        </PageLink>
                      </TableCell>
                      {showClient && <TableCell>{i.clientName}</TableCell>}
                      <TableCell>
                        <InvoiceTag invoice={i} />
                      </TableCell>
                      <TableCell>{i.issueDate ? longDate(i.issueDate) : '–'}</TableCell>
                      <TableCell>{i.dueDate ? longDate(i.dueDate) : '–'}</TableCell>
                      <TableCell>{money(i.total, i.currency)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="granite-type-body-01 granite-muted granite-table-empty">{empty}</p>
          )}
        </TableContainer>
      )}
    </DataTable>
  );
}
