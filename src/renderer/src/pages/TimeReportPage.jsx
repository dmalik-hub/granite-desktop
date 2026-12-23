import { useEffect, useMemo, useState } from 'react';
import { Button, Dropdown, InlineNotification, MultiSelect, SkeletonText } from '@carbon/react';
import { Export } from '@carbon/icons-react';
import DateField from '../work/DateField.jsx';
import { addDays, addMonths, mondayOf, monthStart, shortDate, today } from '../work/format.js';
import { useTimer } from '../shell/timer.jsx';
import { TimePageHead } from '../time/WeekNav.jsx';
import ReportTable, { GROUP_BY } from '../time/ReportTable.jsx';
import { SHEET_STATUSES } from '../time/bits.jsx';
import { BILLABLE } from './TimesheetsPage.jsx';
import { api } from '../api.js';

const now = today;
const PERIODS = [
  { id: 'week', text: 'This week', range: () => [mondayOf(now()), now()] },
  { id: 'lastWeek', text: 'Last week', range: () => [addDays(mondayOf(now()), -7), addDays(mondayOf(now()), -1)] },
  { id: 'month', text: 'This month', range: () => [monthStart(now()), now()] },
  { id: 'lastMonth', text: 'Last month', range: () => [addMonths(now(), -1), addDays(monthStart(now()), -1)] },
  { id: 'last30', text: 'Last 30 days', range: () => [addDays(now(), -29), now()] },
  { id: 'year', text: 'This year', range: () => [`${now().slice(0, 4)}-01-01`, now()] },
  { id: 'custom', text: 'Custom dates' }
];
const NONE = { id: '', text: 'Nothing' };
const ALL_SPACES = { id: '', name: 'All spaces' };

/** Tracked, billable and estimated time in up to two levels of groups. */
export default function TimeReportPage({ user, navigate, exportCsv }) {
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState(() => [monthStart(now()), now()]);
  const [options, setOptions] = useState({ groupBy: 'person', groupBy2: 'project', spaceId: '', billable: 'all', personIds: [], labels: [], statuses: [] });
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [spaces, setSpaces] = useState([]);
  const [panel, setPanel] = useState({ people: [], labels: [] });
  const [approvals, setApprovals] = useState(false);
  const { changes } = useTimer();

  useEffect(() => {
    api.sidebar().then((s) => setSpaces(s.spaces)).catch(() => {});
    api.timePanel().then(setPanel).catch(() => {});
    api.timeSettings().then((s) => setApprovals(s.approvals.enabled)).catch(() => {});
  }, []);

  const query = useMemo(() => {
    const [from, to] = PERIODS.find((p) => p.id === period).range?.() ?? custom;
    return { ...options, spaceId: options.spaceId || null, groupBy2: options.groupBy2 || null, from, to };
  }, [options, period, custom]);
  useEffect(() => {
    let live = true;
    api
      .timeReport(query)
      .then((r) => {
        if (!live) return;
        setReport(r);
        setError(null);
      })
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [query, changes]);

  const set = (patch) => setOptions((o) => ({ ...o, ...patch }));
  const pick = (id, titleText, items, value, onPick) => (
    <Dropdown
      id={id}
      titleText={titleText}
      label={titleText}
      items={items}
      itemToString={(i) => i?.text ?? i?.name ?? ''}
      selectedItem={items.find((i) => i.id === value) ?? items[0]}
      onChange={({ selectedItem }) => onPick(selectedItem.id)}
    />
  );
  const many = (id, titleText, label, items, key) => (
    <MultiSelect
      id={id}
      titleText={titleText}
      label={label}
      items={items}
      itemToString={(i) => i?.text ?? ''}
      selectedItems={items.filter((i) => options[key].includes(i.id))}
      onChange={({ selectedItems }) => set({ [key]: selectedItems.map((i) => i.id) })}
    />
  );
  const then = [NONE, ...GROUP_BY.filter((g) => g.id !== options.groupBy)];

  return (
    <div className="granite-page">
      <TimePageHead
        title="Time report"
        description={
          panel.people.length > 0 ? 'Tracked, billable and estimated time for everyone.' : 'Your tracked, billable and estimated time.'
        }
        help="report"
        navigate={navigate}
      >
        {user.permissions.includes('data.export') && (
          <Button kind="tertiary" renderIcon={Export} onClick={() => exportCsv(() => api.exportTime(query))}>
            Export to CSV
          </Button>
        )}
      </TimePageHead>

      <div className="granite-filters" role="group" aria-label="Report options">
        {pick('report-period', 'Period', PERIODS, period, (id) => {
          // Custom dates start from the period shown.
          if (id === 'custom') setCustom([query.from, query.to]);
          setPeriod(id);
        })}
        {period === 'custom' && (
          <>
            <DateField required id="report-from" label="From" value={custom[0]} onChange={(v) => v && setCustom(([, to]) => [v, to])} />
            <DateField required id="report-to" label="To" value={custom[1]} onChange={(v) => v && setCustom(([from]) => [from, v])} />
          </>
        )}
        {pick('report-group', 'Group by', GROUP_BY, options.groupBy, (groupBy) => set({ groupBy, groupBy2: options.groupBy2 === groupBy ? '' : options.groupBy2 }))}
        {pick('report-then', 'Then by', then, options.groupBy2, (groupBy2) => set({ groupBy2 }))}
        {pick('report-space', 'Space', [ALL_SPACES, ...spaces], options.spaceId, (spaceId) => set({ spaceId }))}
        {pick('report-billable', 'Billable', BILLABLE, options.billable, (billable) => set({ billable }))}
        {panel.people.length > 0 && many('report-people', 'People', 'Everyone', panel.people.map((p) => ({ id: p.id, text: p.displayName })), 'personIds')}
        {many('report-labels', 'Labels', 'Any label', panel.labels.map((l) => ({ id: l, text: l })), 'labels')}
        {approvals && many('report-statuses', 'Timesheet', 'Any status', SHEET_STATUSES, 'statuses')}
      </div>

      {error && <InlineNotification kind="error" title="Could not load the report" subtitle={error} lowContrast hideCloseButton />}
      {!report && !error && <SkeletonText paragraph lineCount={5} />}
      {report && (
        <>
          <p className="granite-type-body-compact-01 granite-muted granite-report-range">
            {shortDate(report.from)} to {shortDate(report.to)}
            {(report.groupBy === 'label' || report.groupBy2 === 'label') && ' · Time with more than one label counts under each of them, and once in the total.'}
          </p>
          {report.rows.length ? <ReportTable report={report} /> : <p className="granite-type-body-01 granite-muted">No time matches these options.</p>}
        </>
      )}
    </div>
  );
}
