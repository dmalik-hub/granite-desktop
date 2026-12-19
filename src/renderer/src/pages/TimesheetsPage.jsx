import { useCallback, useEffect, useState } from 'react';
import { Breadcrumb, BreadcrumbItem, Button, Dropdown, IconButton, InlineNotification, Link, SkeletonText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tile, Grid, Column } from '@carbon/react';
import { ChevronLeft, ChevronRight, Time } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import { addDays, dayTitle, formatDuration, mondayOf, today } from '../work/format.js';
import { useTimer } from '../shell/timer.jsx';
import { api } from '../api.js';
import HelpLink from '../manual/HelpLink.jsx';

const cell = (seconds) => (seconds ? formatDuration(seconds) : '–');

/** A week of tracked time per task, for you or (with permission) anyone. */
export default function TimesheetsPage({ user, navigate }) {
  const [weekStart, setWeekStart] = useState(() => mondayOf(today()));
  const [personId, setPersonId] = useState(user.id);
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState(null);
  const { changes } = useTimer();

  const load = useCallback(
    () =>
      api
        .timesheet({ weekStart, personId })
        .then((s) => {
          setSheet(s);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [weekStart, personId]
  );
  useEffect(() => {
    load();
  }, [load, changes]);

  const thisWeek = mondayOf(today());
  const weekLabel = `${dayTitle(weekStart, { month: 'short', day: 'numeric' })} – ${dayTitle(addDays(weekStart, 6), {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })}`;
  const person = sheet?.people.find((p) => p.id === personId);

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Timesheets</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Timesheets</h1>
          <p className="granite-type-body-01 granite-muted">
            Time tracked per task and day. Start a timer or add time from a task’s Time panel.
          </p>
        </div>
        <div className="granite-page__actions">
          <HelpLink topic="time" section="timesheets" navigate={navigate} />
          {sheet?.people.length > 0 && (
            <Dropdown
              id="timesheet-person"
              titleText="Person"
              hideLabel
              label="Choose a person"
              size="lg"
              items={sheet.people}
              itemToString={(p) => p?.displayName ?? ''}
              selectedItem={person ?? null}
              onChange={({ selectedItem }) => selectedItem && setPersonId(selectedItem.id)}
            />
          )}
        </div>
      </div>

      <div className="granite-week-nav">
        <IconButton kind="ghost" label="Previous week" onClick={() => setWeekStart((w) => addDays(w, -7))}>
          <ChevronLeft />
        </IconButton>
        <IconButton kind="ghost" label="Next week" disabled={weekStart >= thisWeek} onClick={() => setWeekStart((w) => addDays(w, 7))}>
          <ChevronRight />
        </IconButton>
        <h2 className="granite-type-heading-03">{weekLabel}</h2>
        {weekStart !== thisWeek && (
          <Button kind="ghost" size="md" onClick={() => setWeekStart(thisWeek)}>
            This week
          </Button>
        )}
      </div>

      {error && <InlineNotification kind="error" title="Could not load the timesheet" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!sheet && !error && <SkeletonText paragraph lineCount={4} />}

      {sheet && (
        <>
          <Grid withRowGap className="granite-tiles">
            <Column as={Tile} sm={4} md={4} lg={4}>
              <div className="granite-type-label-01">Total this week</div>
              <div className="granite-tile-value">{formatDuration(sheet.totalSeconds)}</div>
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
              <div className="granite-tile-value">{sheet.rows.length}</div>
            </Column>
          </Grid>

          {sheet.rows.length === 0 ? (
            <Tile className="granite-empty">
              <Time size={32} className="granite-empty__icon" aria-hidden="true" />
              <h2 className="granite-type-heading-03">No time tracked this week</h2>
              <p className="granite-type-body-01">Open a task and choose “Start timer” or “Add time”.</p>
            </Tile>
          ) : (
            <div className="granite-table-scroll">
              <Table size="md" aria-label={`Timesheet for ${weekLabel}`} className="granite-timesheet">
                <TableHead>
                  <TableRow>
                    <TableHeader>Task</TableHeader>
                    {sheet.days.map((d) => (
                      <TableHeader key={d} className={d === today() ? 'granite-timesheet__today' : undefined}>
                        {dayTitle(d, { weekday: 'short', day: 'numeric' })}
                      </TableHeader>
                    ))}
                    <TableHeader>Total</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sheet.rows.map((r) => (
                    <TableRow key={r.taskId}>
                      <TableCell>
                        <Link
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            navigate({ page: 'task', id: r.taskId, projectId: r.projectId });
                          }}
                        >
                          {r.title}
                        </Link>
                        <div className="granite-type-helper-text-01 granite-muted">
                          {r.spaceName} · {r.projectName}
                        </div>
                      </TableCell>
                      {r.days.map((s, i) => (
                        <TableCell key={sheet.days[i]} className="granite-num">
                          {cell(s)}
                        </TableCell>
                      ))}
                      <TableCell className="granite-num">
                        <strong>{formatDuration(r.total)}</strong>
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="granite-timesheet__total">
                    <TableCell>
                      <strong>Total</strong>
                    </TableCell>
                    {sheet.dayTotals.map((s, i) => (
                      <TableCell key={sheet.days[i]} className="granite-num">
                        <strong>{cell(s)}</strong>
                      </TableCell>
                    ))}
                    <TableCell className="granite-num">
                      <strong>{formatDuration(sheet.totalSeconds)}</strong>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
