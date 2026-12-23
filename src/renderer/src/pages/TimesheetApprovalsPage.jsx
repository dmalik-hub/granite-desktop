import { useCallback, useEffect, useState } from 'react';
import {
  DataTable,
  DataTableSkeleton,
  Dropdown,
  InlineNotification,
  Table,
  TableBatchAction,
  TableBatchActions,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TableSelectAll,
  TableSelectRow,
  TableToolbar
} from '@carbon/react';
import { Checkmark, Undo } from '@carbon/icons-react';
import { formatDuration, timeAgo, weekTitle } from '../work/format.js';
import { TimePageHead } from '../time/WeekNav.jsx';
import { SHEET_STATUSES, SheetTag } from '../time/bits.jsx';
import { PageLink } from '../invoices/InvoiceTables.jsx';
import { ReviewModal } from './TimesheetsPage.jsx';
import { api } from '../api.js';

const EVERYONE = { id: '', displayName: 'Everyone' };
const HEADERS = [
  { key: 'weekStart', header: 'Week' },
  { key: 'personName', header: 'Person' },
  { key: 'status', header: 'Status' },
  { key: 'totalSeconds', header: 'Total' },
  { key: 'capacitySeconds', header: 'Capacity' },
  { key: 'billableSeconds', header: 'Billable' },
  { key: 'submittedAt', header: 'Submitted' },
  { key: 'commentCount', header: 'Comments' }
];

/** Submitted timesheets the user reviews; select some to approve or send back together. */
export default function TimesheetApprovalsPage({ navigate }) {
  const [status, setStatus] = useState('pending');
  const [personId, setPersonId] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [review, setReview] = useState(null); // { action, ids }

  const load = useCallback(
    () =>
      api
        .timesheetApprovals({ status: status || undefined, personId: personId || undefined })
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [status, personId]
  );
  useEffect(() => {
    load();
  }, [load]);

  const statuses = [{ id: '', text: 'Any status' }, ...SHEET_STATUSES.slice(1)].map((s) => ({
    ...s,
    text: s.id && data ? `${s.text} (${data.counts[s.id]})` : s.text
  }));
  const people = [EVERYONE, ...(data?.people ?? [])];
  const byId = new Map(data?.sheets.map((s) => [s.id, s]));

  return (
    <div className="granite-page">
      <TimePageHead title="Approvals" description="Timesheets people submitted for you to review." help="approvals" navigate={navigate} />
      {error && <InlineNotification kind="error" title="Could not load approvals" subtitle={error} lowContrast hideCloseButton />}
      {data && !data.enabled && (
        <InlineNotification kind="info" title="Approvals are turned off" subtitle="The Owner and Admins turn them on under Settings, Time tracking." lowContrast hideCloseButton />
      )}
      <div className="granite-filters" role="group" aria-label="Filters">
        <Dropdown
          id="approvals-status"
          titleText="Status"
          label="Any status"
          items={statuses}
          itemToString={(i) => i?.text ?? ''}
          selectedItem={statuses.find((s) => s.id === status)}
          onChange={({ selectedItem }) => setStatus(selectedItem.id)}
        />
        <Dropdown
          id="approvals-person"
          titleText="Person"
          label="Everyone"
          items={people}
          itemToString={(i) => i?.displayName ?? ''}
          selectedItem={people.find((p) => p.id === personId) ?? EVERYONE}
          onChange={({ selectedItem }) => setPersonId(selectedItem.id)}
        />
      </div>
      {!data && !error && <DataTableSkeleton columnCount={8} rowCount={3} showHeader={false} showToolbar={false} />}
      {data && (
        <DataTable rows={data.sheets} headers={HEADERS} isSortable>
          {({ rows, headers, getHeaderProps, getRowProps, getSelectionProps, getBatchActionProps, getTableProps, getToolbarProps, getTableContainerProps, selectedRows }) => {
            const ids = selectedRows.map((r) => r.id);
            const can = (action) => ids.length > 0 && ids.every((id) => (action === 'approve' ? ['pending'] : ['pending', 'approved']).includes(byId.get(id)?.status));
            return (
              <TableContainer {...getTableContainerProps()}>
                {data.sheets.length > 0 && (
                  <TableToolbar {...getToolbarProps()} aria-label="Approvals toolbar">
                    <TableBatchActions {...getBatchActionProps()}>
                      <TableBatchAction renderIcon={Checkmark} disabled={!can('approve')} onClick={() => setReview({ action: 'approve', ids })}>
                        Approve
                      </TableBatchAction>
                      <TableBatchAction renderIcon={Undo} disabled={!can('request_changes')} onClick={() => setReview({ action: 'request_changes', ids })}>
                        Request changes
                      </TableBatchAction>
                    </TableBatchActions>
                  </TableToolbar>
                )}
                {data.sheets.length === 0 ? (
                  <p className="granite-type-body-01 granite-muted granite-table-empty">
                    {status === 'pending' ? 'Nothing is waiting for you.' : 'No timesheets match the filters.'}
                  </p>
                ) : (
                  <Table {...getTableProps()} aria-label="Approvals">
                    <TableHead>
                      <TableRow>
                        <TableSelectAll {...getSelectionProps()} />
                        {headers.map((header) => (
                          <TableHeader key={header.key} {...getHeaderProps({ header })}>
                            {header.header}
                          </TableHeader>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {rows.map((row) => {
                        const s = byId.get(row.id);
                        if (!s) return null;
                        return (
                          <TableRow key={row.id} {...getRowProps({ row })}>
                            <TableSelectRow {...getSelectionProps({ row })} />
                            <TableCell>
                              <PageLink to={{ page: 'timesheets', personId: s.personId, weekStart: s.weekStart }} navigate={navigate}>
                                {weekTitle(s.weekStart)}
                              </PageLink>
                            </TableCell>
                            <TableCell>{s.personName}</TableCell>
                            <TableCell>
                              <SheetTag status={s.status} />
                            </TableCell>
                            <TableCell>{formatDuration(s.totalSeconds)}</TableCell>
                            <TableCell>{formatDuration(s.capacitySeconds)}</TableCell>
                            <TableCell>{formatDuration(s.billableSeconds)}</TableCell>
                            <TableCell>{timeAgo(s.submittedAt)}</TableCell>
                            <TableCell>{s.commentCount || '–'}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </TableContainer>
            );
          }}
        </DataTable>
      )}
      {review && (
        <ReviewModal
          action={review.action}
          subject={`${review.ids.length} ${review.ids.length === 1 ? 'timesheet' : 'timesheets'}`}
          onClose={() => setReview(null)}
          onSubmit={async (comment) => {
            await api.reviewTimesheets(review.ids, review.action, comment);
            setReview(null);
            load();
          }}
        />
      )}
    </div>
  );
}
