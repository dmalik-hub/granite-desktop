import { useEffect, useState } from 'react';
import {
  DataTable,
  DataTableSkeleton,
  IconButton,
  InlineNotification,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TableToolbar,
  TableToolbarContent,
  TableToolbarSearch
} from '@carbon/react';
import { SettingsAdjust } from '@carbon/icons-react';
import { dayTitle, formatDuration, mondayOf, today } from '../work/format.js';
import { useTimer } from '../shell/timer.jsx';
import WeekNav, { TimePageHead } from '../time/WeekNav.jsx';
import { SheetTag } from '../time/bits.jsx';
import { PageLink } from '../invoices/InvoiceTables.jsx';
import { api } from '../api.js';

/** Everyone's week, one row per person. */
export default function TeamTimesheetsPage({ navigate }) {
  const [weekStart, setWeekStart] = useState(() => mondayOf(today()));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const { changes, openCapacity } = useTimer();
  useEffect(() => {
    api
      .teamTimesheets({ weekStart })
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [weekStart, changes]);

  const byId = new Map(data?.people.map((p) => [p.id, p]));
  const headers = [
    { key: 'displayName', header: 'Person' },
    ...(data?.days ?? []).map((d, i) => ({ key: `d${i}`, header: dayTitle(d, { weekday: 'short', day: 'numeric' }) })),
    { key: 'totalSeconds', header: 'Total' },
    { key: 'capacitySeconds', header: 'Capacity' },
    { key: 'billableSeconds', header: 'Billable' },
    ...(data?.approvals ? [{ key: 'status', header: 'Status' }] : [])
  ];
  const rows = (data?.people ?? []).map((p) => ({ ...p, status: p.status ?? '', ...Object.fromEntries(p.days.map((s, i) => [`d${i}`, s])) }));

  return (
    <div className="granite-page">
      <TimePageHead title="All timesheets" description="Everyone’s week, with their capacity." help="team" navigate={navigate} />
      <WeekNav weekStart={weekStart} onChange={setWeekStart} />
      {error && <InlineNotification kind="error" title="Could not load timesheets" subtitle={error} lowContrast hideCloseButton />}
      {!data && !error && <DataTableSkeleton columnCount={8} rowCount={4} showHeader={false} showToolbar={false} />}
      {data && (
        <DataTable rows={rows} headers={headers} isSortable>
          {({ rows: shown, headers: heads, getHeaderProps, getRowProps, getTableProps, getToolbarProps, getTableContainerProps, onInputChange }) => (
            <TableContainer {...getTableContainerProps()}>
              <TableToolbar {...getToolbarProps()} aria-label="All timesheets toolbar">
                <TableToolbarContent>
                  <TableToolbarSearch onChange={onInputChange} placeholder="Find a person" persistent />
                </TableToolbarContent>
              </TableToolbar>
              <Table {...getTableProps()} aria-label="All timesheets" className="granite-timesheet">
                <TableHead>
                  <TableRow>
                    {heads.map((header) => (
                      <TableHeader key={header.key} {...getHeaderProps({ header, isSortable: !/^d\d$/.test(header.key) })}>
                        {header.header}
                      </TableHeader>
                    ))}
                    <TableHeader aria-label="Actions" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {shown.map((row) => {
                    const p = byId.get(row.id);
                    if (!p) return null;
                    return (
                      <TableRow key={row.id} {...getRowProps({ row })}>
                        <TableCell>
                          <PageLink to={{ page: 'timesheets', personId: p.id, weekStart }} navigate={navigate}>
                            {p.displayName}
                          </PageLink>
                        </TableCell>
                        {p.days.map((s, i) => (
                          <TableCell key={i} className="granite-num">{s ? formatDuration(s) : '–'}</TableCell>
                        ))}
                        <TableCell className="granite-num">
                          <strong>{formatDuration(p.totalSeconds)}</strong>
                        </TableCell>
                        <TableCell className="granite-num">{formatDuration(p.capacitySeconds)}</TableCell>
                        <TableCell className="granite-num">{formatDuration(p.billableSeconds)}</TableCell>
                        {data.approvals && (
                          <TableCell className="granite-num">
                            <SheetTag status={p.status} />
                          </TableCell>
                        )}
                        <TableCell className="cds--table-column-menu">
                          {p.canSetCapacity && (
                            <IconButton kind="ghost" size="sm" align="left" label={`Set capacity for ${p.displayName}`} onClick={() => openCapacity(p)}>
                              <SettingsAdjust />
                            </IconButton>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DataTable>
      )}
    </div>
  );
}
