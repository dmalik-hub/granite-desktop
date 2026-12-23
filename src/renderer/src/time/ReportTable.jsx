// The rows of a time report, on the Time report page and in a dashboard widget.
import { Fragment } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@carbon/react';
import { dayTitle, formatDuration } from '../work/format.js';

export const GROUP_BY = [
  { id: 'person', text: 'Person' },
  { id: 'space', text: 'Space' },
  { id: 'folder', text: 'Folder' },
  { id: 'project', text: 'Project' },
  { id: 'task', text: 'Task' },
  { id: 'label', text: 'Label' },
  { id: 'day', text: 'Day' }
];
export const groupName = (id) => GROUP_BY.find((g) => g.id === id)?.text ?? '';

const share = (r) => (r.seconds ? `${Math.round((r.billableSeconds / r.seconds) * 100)}%` : '–');

export default function ReportTable({ report, label = 'Time report', size = 'lg', showShare = true }) {
  const name = (r, by) => (by === 'day' ? dayTitle(r.id) : r.name);
  const cells = (r) => (
    <>
      <TableCell className="granite-num">{r.tasks}</TableCell>
      <TableCell className="granite-num">{r.estimateMinutes ? formatDuration(r.estimateMinutes * 60) : '–'}</TableCell>
      <TableCell className="granite-num">{formatDuration(r.seconds)}</TableCell>
      <TableCell className="granite-num">{r.billableSeconds ? formatDuration(r.billableSeconds) : '–'}</TableCell>
      {showShare && <TableCell className="granite-num">{share(r)}</TableCell>}
    </>
  );
  return (
    <div className="granite-table-scroll">
      <Table size={size} aria-label={label} className="granite-timesheet">
        <TableHead>
          <TableRow>
            <TableHeader>{groupName(report.groupBy)}</TableHeader>
            <TableHeader>Tasks</TableHeader>
            <TableHeader>Estimate</TableHeader>
            <TableHeader>Tracked</TableHeader>
            <TableHeader>Billable</TableHeader>
            {showShare && <TableHeader>Billable share</TableHeader>}
          </TableRow>
        </TableHead>
        <TableBody>
          {report.rows.map((r) => (
            <Fragment key={r.id || 'none'}>
              <TableRow>
                <TableCell>{r.rows.length ? <strong>{name(r, report.groupBy)}</strong> : name(r, report.groupBy)}</TableCell>
                {cells(r)}
              </TableRow>
              {r.rows.map((s) => (
                <TableRow key={s.id || 'none'}>
                  <TableCell className="granite-report-sub">{name(s, report.groupBy2)}</TableCell>
                  {cells(s)}
                </TableRow>
              ))}
            </Fragment>
          ))}
          <TableRow className="granite-timesheet__total">
            <TableCell>
              <strong>Total</strong>
            </TableCell>
            {cells(report.total)}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
