// A week of tracked time for one person, by task or by entry, with capacity
// and approval. Carbon's data table is not a spreadsheet (carbon-website
// components/data-table/usage.mdx), so a day opens the time entry dialog.
import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  Button,
  Column,
  ContentSwitcher,
  Dropdown,
  Grid,
  InlineNotification,
  Link,
  Modal,
  MultiSelect,
  OverflowMenu,
  OverflowMenuItem,
  SkeletonText,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableExpandHeader,
  TableExpandRow,
  TableExpandedRow,
  TableHead,
  TableHeader,
  TableRow,
  TextArea,
  Tile
} from '@carbon/react';
import { Add, Time } from '@carbon/icons-react';
import { dayTitle, formatDuration, mondayOf, timeAgo, today, weekTitle } from '../work/format.js';
import { useTimer } from '../shell/timer.jsx';
import WeekNav, { TimePageHead } from '../time/WeekNav.jsx';
import { EntryList, SheetTag } from '../time/bits.jsx';
import { api } from '../api.js';

const cell = (seconds) => (seconds ? formatDuration(seconds) : '–');
export const BILLABLE = [
  { id: 'all', text: 'All time' },
  { id: 'billable', text: 'Billable' },
  { id: 'nonbillable', text: 'Not billable' }
];
const AT_LEAST = [
  { id: 0, text: 'Any time' },
  { id: 3600, text: '1 hour or more' },
  { id: 14400, text: '4 hours or more' },
  { id: 28800, text: '8 hours or more' }
];
const NO_FILTERS = { billable: 'all', labels: [], minSeconds: 0 };
const SORTS = { task: (a, b) => a.title.localeCompare(b.title), total: (a, b) => a.total - b.total };

export default function TimesheetsPage({ route, user, navigate, exportCsv }) {
  const [weekStart, setWeekStart] = useState(() => mondayOf(route.weekStart ?? today()));
  const [personId, setPersonId] = useState(route.personId ?? user.id);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [view, setView] = useState('tasks');
  const [sort, setSort] = useState({ key: null, direction: 'NONE' });
  const [expanded, setExpanded] = useState(() => new Set());
  const [sheet, setSheet] = useState(null);
  const [labels, setLabels] = useState([]);
  const [error, setError] = useState(null);
  const [reviewing, setReviewing] = useState(null); // 'submit' | 'approve' | 'request_changes'
  const { changes, openEntry, openCapacity, deleteEntries } = useTimer();

  const load = useCallback(
    () =>
      api
        .timesheet({ weekStart, personId, ...filters })
        .then((s) => {
          setSheet(s);
          setError(null);
        })
        .catch((e) => {
          setSheet(null);
          setError(e.message);
        }),
    [weekStart, personId, filters]
  );
  useEffect(() => {
    load();
  }, [load, changes]);
  useEffect(() => {
    api.timePanel().then((p) => setLabels(p.labels)).catch(() => {});
  }, [changes]);

  const act = async (fn) => {
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const filtered = filters.billable !== 'all' || filters.labels.length > 0 || filters.minSeconds > 0;
  const canAdd = sheet?.canTrack && !sheet.locked;
  const add = (extra = {}) => openEntry({ personId, date: weekStart === mondayOf(today()) ? today() : weekStart, ...extra });
  const rows = sheet ? (sort.direction === 'NONE' ? sheet.rows : [...sheet.rows].sort((a, b) => SORTS[sort.key](a, b) * (sort.direction === 'ASC' ? 1 : -1))) : [];
  const sortProps = (key) => ({
    isSortable: true,
    isSortHeader: sort.key === key && sort.direction !== 'NONE',
    sortDirection: sort.key === key ? sort.direction : 'NONE',
    onClick: () => setSort((s) => ({ key, direction: s.key === key ? { NONE: 'ASC', ASC: 'DESC', DESC: 'NONE' }[s.direction] : 'ASC' }))
  });
  const toggle = (key) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  /** No time yet: add it. One entry: edit it. More: show them all. */
  const openDay = (row, key, day) => {
    const entries = row.entries.filter((e) => e.date === day);
    if (!entries.length) add({ date: day, task: row.taskId ? { id: row.taskId, title: row.title, projectName: row.projectName } : null });
    else if (entries.length === 1 && entries[0].canEdit && !entries[0].running) openEntry({ entry: entries[0] });
    else setExpanded((prev) => new Set([...prev, key]));
  };
  const a = sheet?.approval;

  return (
    <div className="granite-page">
      <TimePageHead
        title="Timesheets"
        description={sheet && sheet.personId !== user.id ? `${sheet.personName}’s tracked time, per task and day.` : 'Your tracked time, per task and day.'}
        help="timesheets"
        navigate={navigate}
      >
        {sheet?.people.length > 1 && (
          <Dropdown
            id="timesheet-person"
            titleText="Person"
            hideLabel
            label="Choose a person"
            size="lg"
            items={sheet.people}
            itemToString={(p) => p?.displayName ?? ''}
            selectedItem={sheet.people.find((p) => p.id === personId) ?? null}
            onChange={({ selectedItem }) => selectedItem && setPersonId(selectedItem.id)}
          />
        )}
        {canAdd && (
          <Button renderIcon={Add} kind={a.canSubmit || a.canApprove ? 'tertiary' : 'primary'} onClick={() => add()}>
            Add time
          </Button>
        )}
        {a?.canSubmit && <Button onClick={() => setReviewing('submit')}>Submit timesheet</Button>}
        {a?.canWithdraw && (
          <Button kind="tertiary" onClick={() => act(() => api.withdrawTimesheet(weekStart))}>
            Withdraw
          </Button>
        )}
        {a?.canRequestChanges && (
          <Button kind="tertiary" onClick={() => setReviewing('request_changes')}>
            Request changes
          </Button>
        )}
        {a?.canApprove && <Button onClick={() => setReviewing('approve')}>Approve</Button>}
        {sheet && (sheet.canSetCapacity || user.permissions.includes('data.export')) && (
          <OverflowMenu flipped size="lg" iconDescription="Timesheet options" aria-label="Timesheet options">
            {sheet.canSetCapacity && (
              <OverflowMenuItem
                itemText="Set capacity…"
                onClick={() => openCapacity({ id: personId, displayName: sheet.personName, weeklyCapacity: sheet.weeklyCapacity })}
              />
            )}
            {user.permissions.includes('data.export') && (
              <OverflowMenuItem
                itemText="Export week to CSV…"
                onClick={() => exportCsv(() => api.exportTime({ from: sheet.days[0], to: sheet.days[6], personIds: [personId], billable: filters.billable, labels: filters.labels }))}
              />
            )}
          </OverflowMenu>
        )}
      </TimePageHead>

      <WeekNav weekStart={weekStart} onChange={setWeekStart} />

      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!sheet && !error && <SkeletonText paragraph lineCount={4} />}

      {sheet && (
        <>
          {a.enabled && (
            <p className="granite-type-body-01 granite-week-status">
              <SheetTag status={a.status} />
              {a.status === 'pending' && `Submitted ${timeAgo(a.submittedAt)}.`}
              {a.status === 'approved' && `Approved by ${a.reviewedBy ?? 'someone'} ${timeAgo(a.reviewedAt)}.`}
              {a.status === 'changes' && `${a.reviewedBy ?? 'Someone'} asked for changes ${timeAgo(a.reviewedAt)}.`}
              {sheet.locked && ' Its time is locked.'}
            </p>
          )}
          <Grid withRowGap className="granite-tiles">
            <Column as={Tile} sm={4} md={4} lg={4}>
              <div className="granite-type-label-01">Total this week</div>
              <div className="granite-tile-value">{formatDuration(sheet.totalSeconds)}</div>
              <div className="granite-type-helper-text-01 granite-muted">of {formatDuration(sheet.capacitySeconds)} capacity</div>
            </Column>
            <Column as={Tile} sm={4} md={4} lg={4}>
              <div className="granite-type-label-01">Billable</div>
              <div className="granite-tile-value">{formatDuration(sheet.billableSeconds)}</div>
              <div className="granite-type-helper-text-01 granite-muted">
                {sheet.totalSeconds ? `${Math.round((sheet.billableSeconds / sheet.totalSeconds) * 100)}% of tracked time` : 'No time yet'}
              </div>
            </Column>
            <Column as={Tile} sm={4} md={4} lg={4}>
              <div className="granite-type-label-01">Tasks worked on</div>
              <div className="granite-tile-value">{sheet.rows.filter((r) => r.taskId).length}</div>
            </Column>
          </Grid>

          <div className="granite-filters granite-week-filters" role="group" aria-label="Filters">
            <Dropdown
              id="timesheet-billable"
              titleText="Billable"
              label="All time"
              items={BILLABLE}
              itemToString={(i) => i?.text ?? ''}
              selectedItem={BILLABLE.find((b) => b.id === filters.billable)}
              onChange={({ selectedItem }) => setFilters((f) => ({ ...f, billable: selectedItem.id }))}
            />
            <MultiSelect
              id="timesheet-labels"
              titleText="Labels"
              label="Any label"
              items={labels}
              itemToString={(l) => l ?? ''}
              selectedItems={filters.labels}
              onChange={({ selectedItems }) => setFilters((f) => ({ ...f, labels: selectedItems }))}
            />
            <Dropdown
              id="timesheet-min"
              titleText="Time on the task"
              label="Any time"
              items={AT_LEAST}
              itemToString={(i) => i?.text ?? ''}
              selectedItem={AT_LEAST.find((b) => b.id === filters.minSeconds)}
              onChange={({ selectedItem }) => setFilters((f) => ({ ...f, minSeconds: selectedItem.id }))}
            />
            {filtered && (
              <Button kind="ghost" size="md" onClick={() => setFilters(NO_FILTERS)}>
                Clear
              </Button>
            )}
            <ContentSwitcher size="md" className="granite-filters__switch" selectedIndex={view === 'tasks' ? 0 : 1} onChange={({ name }) => setView(name)}>
              <Switch name="tasks" text="By task" />
              <Switch name="entries" text="Entries" />
            </ContentSwitcher>
          </div>

          {sheet.rows.length === 0 && (
            <Tile className="granite-empty">
              <Time size={32} className="granite-empty__icon" aria-hidden="true" />
              <h2 className="granite-type-heading-03">{filtered ? 'No time matches the filters' : 'No time tracked this week'}</h2>
              <p className="granite-type-body-01">{filtered ? 'Change or clear them to see more.' : 'Start a timer from the header or a task, or add time here.'}</p>
            </Tile>
          )}
          {sheet.rows.length > 0 && view === 'entries' && <EntryList entries={sheet.entries} userId={user.id} showTask navigate={navigate} />}
          {sheet.rows.length > 0 && view === 'tasks' && (
            <div className="granite-table-scroll">
              <Table size="lg" aria-label={`Timesheet for ${weekTitle(weekStart)}`} className="granite-timesheet">
                <TableHead>
                  <TableRow>
                    <TableExpandHeader aria-label="Entries" />
                    <TableHeader {...sortProps('task')}>Task</TableHeader>
                    {sheet.days.map((d, i) => (
                      <TableHeader key={d} className={d === today() ? 'granite-timesheet__today' : undefined}>
                        {dayTitle(d, { weekday: 'short', day: 'numeric' })}
                        {sheet.daysOff[i] && <div className="granite-type-helper-text-01 granite-muted">{sheet.daysOff[i]}</div>}
                      </TableHeader>
                    ))}
                    <TableHeader {...sortProps('total')}>Total</TableHeader>
                    <TableHeader aria-label="Actions" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((r) => {
                    const key = r.taskId ?? 'none';
                    const task = r.taskId ? { id: r.taskId, title: r.title, projectName: r.projectName } : null;
                    const deletable = r.entries.every((e) => e.canEdit);
                    return (
                      <Fragment key={key}>
                        <TableExpandRow
                          isExpanded={expanded.has(key)}
                          onExpand={() => toggle(key)}
                          ariaLabel={expanded.has(key) ? `Hide entries on ${r.title}` : `Show entries on ${r.title}`}
                        >
                          <TableCell>
                            {r.taskId ? (
                              <Link
                                href="#"
                                onClick={(e) => {
                                  e.preventDefault();
                                  navigate({ page: 'task', id: r.taskId, projectId: r.projectId });
                                }}
                              >
                                {r.title}
                              </Link>
                            ) : (
                              r.title
                            )}
                            {r.taskId && (
                              <div className="granite-type-helper-text-01 granite-muted">
                                {r.spaceName} · {r.projectName}
                              </div>
                            )}
                          </TableCell>
                          {r.days.map((s, i) => {
                            const day = sheet.days[i];
                            const usable = s > 0 || (canAdd && day <= today());
                            return (
                              <TableCell key={day} className="granite-num">
                                {usable ? (
                                  <Button
                                    kind="ghost"
                                    size="sm"
                                    aria-label={`${r.title}, ${dayTitle(day)}: ${s ? formatDuration(s) : 'add time'}`}
                                    onClick={() => openDay(r, key, day)}
                                  >
                                    {cell(s)}
                                  </Button>
                                ) : (
                                  cell(s)
                                )}
                              </TableCell>
                            );
                          })}
                          <TableCell className="granite-num">
                            <strong>{formatDuration(r.total)}</strong>
                          </TableCell>
                          <TableCell className="cds--table-column-menu">
                            {(canAdd || deletable) && (
                              <OverflowMenu size="sm" flipped iconDescription={`${r.title} options`} aria-label={`${r.title} options`}>
                                <OverflowMenuItem itemText={expanded.has(key) ? 'Hide entries' : 'Show entries'} onClick={() => toggle(key)} />
                                {canAdd && <OverflowMenuItem itemText="Add time…" onClick={() => add({ task })} />}
                                {deletable && <OverflowMenuItem itemText="Delete…" isDelete hasDivider onClick={() => deleteEntries(r.entries)} />}
                              </OverflowMenu>
                            )}
                          </TableCell>
                        </TableExpandRow>
                        {expanded.has(key) && (
                          <TableExpandedRow colSpan={11}>
                            <EntryList entries={r.entries} userId={user.id} label={`Entries on ${r.title}`} />
                          </TableExpandedRow>
                        )}
                      </Fragment>
                    );
                  })}
                  <SumRow label="Total" days={sheet.dayTotals} total={sheet.totalSeconds} strong />
                  <SumRow label="Billable" days={sheet.dayBillable} total={sheet.billableSeconds} />
                  <SumRow label="Capacity" days={sheet.capacity} total={sheet.capacitySeconds} />
                </TableBody>
              </Table>
            </div>
          )}

          {a.enabled && a.id && <Comments approval={a} canComment={a.canApprove || a.canRequestChanges || personId === user.id} onAdd={(body) => api.commentTimesheet(a.id, body).then(load)} />}
        </>
      )}

      {reviewing && (
        <ReviewModal
          action={reviewing}
          subject={`${sheet.personName}, ${weekTitle(weekStart)}`}
          onClose={() => setReviewing(null)}
          onSubmit={async (comment) => {
            if (reviewing === 'submit') await api.submitTimesheet(weekStart, comment);
            else await api.reviewTimesheets([a.id], reviewing, comment);
            setReviewing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function SumRow({ label, days, total, strong }) {
  const Text = strong ? 'strong' : 'span';
  return (
    <TableRow className={strong ? 'granite-timesheet__total' : undefined}>
      <TableCell />
      <TableCell>
        <Text>{label}</Text>
      </TableCell>
      {days.map((s, i) => (
        <TableCell key={i} className="granite-num granite-timesheet__sum">
          <Text>{cell(s)}</Text>
        </TableCell>
      ))}
      <TableCell className="granite-num">
        <Text>{formatDuration(total)}</Text>
      </TableCell>
      <TableCell />
    </TableRow>
  );
}

function Comments({ approval, canComment, onAdd }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState(null);
  return (
    <section className="granite-week-comments" aria-labelledby="timesheet-comments">
      <Stack gap={5}>
        <h2 id="timesheet-comments" className="granite-type-heading-03">Comments</h2>
        {approval.comments.length === 0 && <p className="granite-type-body-01 granite-muted">No comments yet.</p>}
        {approval.comments.map((c) => (
          <div key={c.id}>
            <p className="granite-type-body-01 granite-prewrap">{c.body}</p>
            <p className="granite-type-helper-text-01 granite-muted">
              {c.who} · {timeAgo(c.createdAt)}
            </p>
          </div>
        ))}
        {canComment && (
          <>
            <TextArea
              id="timesheet-comment"
              labelText="Add a comment"
              rows={2}
              value={body}
              invalid={!!error}
              invalidText={error}
              onChange={(e) => {
                setBody(e.target.value);
                setError(null);
              }}
            />
            <div>
              <Button
                kind="tertiary"
                size="md"
                disabled={!body.trim()}
                onClick={() => onAdd(body).then(() => setBody('')).catch((e) => setError(e.message))}
              >
                Comment
              </Button>
            </div>
          </>
        )}
      </Stack>
    </section>
  );
}

const REVIEW = {
  submit: { heading: 'Submit this timesheet?', button: 'Submit timesheet', text: 'Your approver gets a notification. The week’s time is locked until they ask for changes or you withdraw it.' },
  approve: { heading: 'Approve', button: 'Approve', text: 'The time stays locked.' },
  request_changes: { heading: 'Request changes', button: 'Request changes', text: 'The time opens again so it can be corrected and submitted again.' }
};

/** Submit, approve or send back, with an optional comment. */
export function ReviewModal({ action, subject, onClose, onSubmit }) {
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const r = REVIEW[action];
  return (
    <Modal
      open
      size="sm"
      modalHeading={r.heading}
      modalLabel={subject}
      primaryButtonText={r.button}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={async () => {
        setBusy(true);
        try {
          await onSubmit(comment);
        } catch (e) {
          setError(e.message);
          setBusy(false);
        }
      }}
    >
      <Stack gap={6}>
        <p className="granite-type-body-01">{r.text}</p>
        {error && <InlineNotification kind="error" title="That did not work" subtitle={error} lowContrast hideCloseButton />}
        <TextArea id="review-comment" labelText="Comment (optional)" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
      </Stack>
    </Modal>
  );
}
