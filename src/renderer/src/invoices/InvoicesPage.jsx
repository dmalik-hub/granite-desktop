// Clients > Invoices: billable time not invoiced yet per client, and every
// invoice. Both are Carbon data tables with a title, description and toolbar
// (carbon-website components/data-table/usage.mdx, "Anatomy").
import { useCallback, useEffect, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  DataTable,
  DataTableSkeleton,
  Dropdown,
  InlineNotification,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow
} from '@carbon/react';
import { Add } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import HelpLink from '../manual/HelpLink.jsx';
import { formatDuration } from '../work/format.js';
import InvoicesTable, { INVOICE_FILTERS, PageLink, matchesFilter } from './InvoiceTables.jsx';
import NewInvoiceModal from './NewInvoiceModal.jsx';
import { money } from './money.jsx';
import { api } from '../api.js';

export default function InvoicesPage({ route, navigate }) {
  const [data, setData] = useState(null); // { invoices, unbilled }
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [creating, setCreating] = useState(null); // { client? }
  const [notice, setNotice] = useState(route.notice ?? null);

  const load = useCallback(
    () =>
      Promise.all([api.invoices(), api.unbilledTime()])
        .then(([invoices, unbilled]) => setData({ invoices, unbilled }))
        .catch(setError),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  const shown = data?.invoices.filter((i) => matchesFilter(i, filter)) ?? [];
  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'clients' })}>Clients</CrumbLink>
        <BreadcrumbItem isCurrentPage>Invoices</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Invoices</h1>
          <p className="granite-type-body-01 granite-muted">Bill clients for tracked time or fixed prices.</p>
        </div>
        <div className="granite-page__actions">
          <Button renderIcon={Add} onClick={() => setCreating({})}>
            New invoice
          </Button>
          <HelpLink topic="invoices" navigate={navigate} />
        </div>
      </div>

      {notice && <InlineNotification kind="success" title={notice} lowContrast onCloseButtonClick={() => setNotice(null)} />}
      {error && <InlineNotification kind="error" title="Could not load invoices" subtitle={error.message} hideCloseButton />}
      {!data && !error && <DataTableSkeleton columnCount={5} rowCount={3} showHeader={false} showToolbar={false} />}

      {data && (
        <Stack gap={9}>
          <Unbilled rows={data.unbilled} navigate={navigate} onInvoice={(client) => setCreating({ client })} />
          <div>
            <div className="granite-filters" role="group" aria-label="Filters">
              <Dropdown
                id="invoices-filter"
                titleText="Show"
                label="All invoices"
                size="md"
                items={INVOICE_FILTERS}
                itemToString={(i) => i?.text ?? ''}
                selectedItem={INVOICE_FILTERS.find((f) => f.id === filter)}
                onChange={({ selectedItem }) => setFilter(selectedItem.id)}
              />
            </div>
            <InvoicesTable
              invoices={shown}
              title="Invoices"
              description="Totals include tax."
              showClient
              navigate={navigate}
              empty={data.invoices.length ? 'No invoices with this status.' : 'No invoices yet.'}
            />
          </div>
        </Stack>
      )}

      {creating && (
        <NewInvoiceModal client={creating.client} onClose={() => setCreating(null)} onCreated={(i) => navigate({ page: 'invoice', id: i.id })} />
      )}
    </div>
  );
}

const HEADERS = [
  { key: 'name', header: 'Client' },
  { key: 'billableSeconds', header: 'Billable time' },
  { key: 'value', header: 'Value' },
  { key: 'otherSeconds', header: 'Not marked billable' }
];

function Unbilled({ rows: clients, navigate, onInvoice }) {
  const byId = new Map(clients.map((c) => [c.id, c]));
  return (
    <DataTable rows={clients} headers={HEADERS}>
      {({ rows, headers, getHeaderProps, getRowProps, getTableProps, getTableContainerProps }) => (
        <TableContainer
          title="Time to invoice"
          description="Tracked time not on an invoice yet. Value uses each client’s hourly rate, before tax."
          {...getTableContainerProps()}
        >
          {clients.length > 0 ? (
            <Table {...getTableProps()} aria-label="Time to invoice">
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader key={header.key} {...getHeaderProps({ header })}>
                      {header.header}
                    </TableHeader>
                  ))}
                  <TableHeader aria-label="Actions" />
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => {
                  const c = byId.get(row.id);
                  if (!c) return null;
                  return (
                    <TableRow key={row.id} {...getRowProps({ row })}>
                      <TableCell>
                        <PageLink to={{ page: 'client', id: c.id }} navigate={navigate}>
                          {c.name}
                        </PageLink>
                      </TableCell>
                      <TableCell>{formatDuration(c.billableSeconds)}</TableCell>
                      <TableCell>{c.value === null ? <span className="granite-muted">No hourly rate</span> : money(c.value, c.currency)}</TableCell>
                      <TableCell>{formatDuration(c.otherSeconds)}</TableCell>
                      <TableCell>
                        <Button kind="ghost" size="sm" onClick={() => onInvoice({ id: c.id, name: c.name })}>
                          New invoice
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="granite-type-body-01 granite-muted granite-table-empty">
              No time to invoice. Time tracked on work linked to a client shows here.
            </p>
          )}
        </TableContainer>
      )}
    </DataTable>
  );
}
