// Dashboards (step 3, part 3): number tiles, charts, workload, overdue tasks,
// goals and recent activity, laid out like the approved mockup.
import { useCallback, useEffect, useState } from 'react';
import { Breadcrumb, BreadcrumbItem, Button, Checkbox, Dropdown, IconButton, InlineNotification, Link, Modal, OverflowMenu, OverflowMenuItem, ProgressBar, Select, SelectItem, SkeletonText, Stack, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TextInput, Tile, Grid, Column } from '@carbon/react';
import { Add, CaretDown, CaretUp, CheckmarkOutline, Renew, Task, Time, WarningAlt } from '@carbon/icons-react';
import { DonutChart, SimpleBarChart, StackedBarChart } from '@carbon/charts-react';
import '@carbon/charts-react/styles.css';
import { cyan50, gray50, purple70, red60, teal70 } from '@carbon/colors';
import { CrumbLink } from './PlaceholderPage.jsx';
import { HEALTH } from './GoalsPage.jsx';
import Initials from '../shell/Initials.jsx';
import { PriorityTag } from '../work/TaskBits.jsx';
import { dayTitle, formatDuration, hours, shortDate, timeAgo } from '../work/format.js';
import { api } from '../api.js';
import { useAppearance } from '../shell/appearance.jsx';
import ReportTable, { GROUP_BY, groupName } from '../time/ReportTable.jsx';
import { BILLABLE } from './TimesheetsPage.jsx';
import HelpLink from '../manual/HelpLink.jsx';

const RANGES = [
  { id: 'week', text: 'This week', vs: 'last week', noun: 'this week' },
  { id: 'month', text: 'This month', vs: 'last month', noun: 'this month' },
  { id: 'last30', text: 'Last 30 days', vs: 'the 30 days before', noun: 'in the last 30 days' },
  { id: 'quarter', text: 'This quarter', vs: 'last quarter', noun: 'this quarter' }
];
const ALL_SPACES = { id: null, name: 'All spaces' };

const WIDGET_KINDS = {
  number: 'Number',
  pie_chart: 'Tasks by status (donut chart)',
  time_tracked: 'Time tracked (bar chart)',
  time_report: 'Time report (table)',
  workload: 'Workload',
  task_list: 'Overdue tasks',
  goal_progress: 'Goals',
  activity: 'Recent activity'
};
const METRICS = { open: 'Open tasks', overdue: 'Overdue', completed: 'Completed', time: 'Time tracked' };

const remembered = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function DashboardsPage({ route, user, navigate, onListsChanged }) {
  const [list, setList] = useState(null);
  const [dashId, setDashId] = useState(route.id ?? null);
  const [range, setRange] = useState(() => remembered('granite.dashboard.range', 'month'));
  const [spaceId, setSpaceId] = useState(null);
  const [dash, setDash] = useState(null);
  const [loadedAt, setLoadedAt] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState(null); // 'widget' | 'new' | 'rename' | 'delete'

  const loadList = useCallback(
    () =>
      api
        .dashboards()
        .then((l) => {
          setList(l);
          setDashId((id) => (l.some((d) => d.id === id) ? id : l[0]?.id ?? null));
        })
        .catch((e) => setError(e.message)),
    []
  );
  useEffect(() => {
    loadList();
  }, [loadList]);
  // A dashboard picked in the side panel; "New dashboard" (+) there.
  useEffect(() => {
    if (route.id) setDashId(route.id);
  }, [route.id]);
  // The request is cleared from the route once handled, so it can't reopen later.
  useEffect(() => {
    if (!route.create) return;
    setModal('new');
    navigate({ ...route, create: undefined });
  }, [route, navigate]);

  const load = useCallback(() => {
    if (!dashId) return Promise.resolve();
    return api
      .dashboard(dashId, { range, spaceId })
      .then((d) => {
        setDash(d);
        setLoadedAt(new Date().toISOString());
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [dashId, range, spaceId]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    try {
      await fn();
      setNotice(null);
    } catch (e) {
      setNotice(e.message);
    }
    load();
  };

  const rangeInfo = RANGES.find((r) => r.id === range) ?? RANGES[1];
  const space = dash?.spaces.find((s) => s.id === spaceId) ?? ALL_SPACES;

  if (!dash) {
    return (
      <div className="granite-page">
        {error ? <InlineNotification kind="error" title="Could not load the dashboard" subtitle={error} hideCloseButton /> : <SkeletonText heading width="40%" />}
      </div>
    );
  }

  return (
    <div className="granite-page granite-dashboard">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Dashboards</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">{dash.name}</h1>
          <p className="granite-type-body-01 granite-muted">
            {space.id ? space.name : 'All client and internal spaces'} · Updated {timeAgo(loadedAt)}
          </p>
        </div>
        <div className="granite-page__actions">
          <HelpLink topic="goals-dashboards" section="dashboards" navigate={navigate} />
          {list?.length > 1 && (
            <Dropdown
              id="dashboard-pick"
              titleText="Dashboard"
              hideLabel
              label="Choose a dashboard"
              size="lg"
              items={list}
              itemToString={(d) => d?.name ?? ''}
              selectedItem={list.find((d) => d.id === dashId) ?? null}
              onChange={({ selectedItem }) => selectedItem && navigate({ page: 'dashboards', id: selectedItem.id })}
            />
          )}
          <Dropdown
            id="dashboard-range"
            titleText="Period"
            hideLabel
            label="Period"
            size="lg"
            items={RANGES}
            itemToString={(r) => r?.text ?? ''}
            selectedItem={rangeInfo}
            onChange={({ selectedItem }) => {
              if (!selectedItem) return;
              setRange(selectedItem.id);
              try {
                localStorage.setItem('granite.dashboard.range', selectedItem.id);
              } catch {
                // Not saved; the choice still applies now.
              }
            }}
          />
          <Dropdown
            id="dashboard-space"
            titleText="Space"
            hideLabel
            label="Space"
            size="lg"
            items={[ALL_SPACES, ...dash.spaces]}
            itemToString={(s) => s?.name ?? ''}
            selectedItem={space}
            onChange={({ selectedItem }) => setSpaceId(selectedItem?.id ?? null)}
          />
          <IconButton kind="ghost" size="lg" label="Refresh" onClick={load}>
            <Renew />
          </IconButton>
          {dash.canEdit && (
            <Button renderIcon={Add} onClick={() => setModal('widget')}>
              Add widget
            </Button>
          )}
          <OverflowMenu flipped size="lg" iconDescription="Dashboard options" aria-label="Dashboard options">
            <OverflowMenuItem itemText="New dashboard…" onClick={() => setModal('new')} />
            {dash.canEdit && <OverflowMenuItem itemText="Rename…" onClick={() => setModal('rename')} />}
            {dash.canEdit && <OverflowMenuItem itemText="Delete dashboard" isDelete hasDivider onClick={() => setModal('delete')} />}
          </OverflowMenu>
        </div>
      </div>

      {notice && <InlineNotification kind="error" title="That change was not saved" subtitle={notice} lowContrast onClose={() => setNotice(null)} />}
      {error && <InlineNotification kind="error" title="Could not refresh" subtitle={error} lowContrast onClose={() => setError(null)} />}

      {dash.widgets.length === 0 && (
        <Tile className="granite-empty">
          <h2 className="granite-type-heading-03">This dashboard is empty</h2>
          <p className="granite-type-body-01">Choose “Add widget” to add charts, numbers and lists.</p>
        </Tile>
      )}

      <Grid withRowGap className="granite-dash-grid">
        {dash.widgets.map((w, i) => (
          <Widget
            key={w.id}
            widget={w}
            data={dash.data}
            period={rangeInfo}
            spaceName={space.name}
            navigate={navigate}
            menu={
              dash.canEdit && {
                first: i === 0,
                last: i === dash.widgets.length - 1,
                move: (step) => run(() => api.moveWidget(w.id, step)),
                remove: () => run(() => api.removeWidget(w.id))
              }
            }
          />
        ))}
      </Grid>

      {modal === 'widget' && (
        <AddWidgetModal
          dashboardId={dash.id}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            load();
          }}
        />
      )}
      {(modal === 'new' || modal === 'rename') && (
        <DashboardModal
          dashboard={modal === 'rename' ? dash : null}
          canShare={user.permissions.includes('dashboards.manage')}
          onClose={() => setModal(null)}
          onSaved={(d) => {
            setModal(null);
            loadList();
            onListsChanged?.();
            if (d?.id) navigate({ page: 'dashboards', id: d.id });
            load();
          }}
        />
      )}
      {modal === 'delete' && (
        <Modal
          open
          danger
          size="xs"
          modalHeading={`Delete “${dash.name}”?`}
          primaryButtonText="Delete"
          secondaryButtonText="Cancel"
          onRequestClose={() => setModal(null)}
          onRequestSubmit={async () => {
            setModal(null);
            try {
              await api.deleteDashboard(dash.id);
              setDash(null);
              setDashId(null);
              loadList();
              onListsChanged?.();
              navigate({ page: 'dashboards' });
            } catch (e) {
              setNotice(e.message);
            }
          }}
        >
          <p className="granite-type-body-01">Its widgets are removed. Your tasks, time and goals stay as they are.</p>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Widgets
// ---------------------------------------------------------------------------
function Widget({ widget, data, period, spaceName, navigate, menu }) {
  // Carbon 2x Grid spans (16 columns at lg). Numbers take a quarter of the row;
  // charts and lists take half, and a narrow chart takes a quarter from xlg up.
  const spans =
    widget.type === 'number'
      ? { sm: 2, md: 4, lg: 4 }
      : widget.width >= 12
        ? { sm: 4, md: 8, lg: 16 }
        : widget.width >= 6
          ? { sm: 4, md: 8, lg: 8 }
          : { sm: 4, md: 8, lg: 8, xlg: 4 };
  const body = {
    number: () => <NumberWidget widget={widget} data={data} period={period} />,
    pie_chart: () => <StatusWidget data={data} />,
    time_tracked: () => <TimeWidget data={data} />,
    time_report: () =>
      widget.report.rows.length ? (
        <ReportTable report={widget.report} label={widget.title} size="md" showShare={false} />
      ) : (
        <p className="granite-type-body-01 granite-muted">No time tracked {period.noun}.</p>
      ),
    workload: () => <WorkloadWidget data={data} />,
    task_list: () => <OverdueWidget data={data} navigate={navigate} />,
    goal_progress: () => <GoalsWidget data={data} navigate={navigate} />,
    activity: () => <ActivityWidget data={data} navigate={navigate} />
  }[widget.type];

  const subtitle = {
    pie_chart: spaceName,
    time_tracked: 'Last 14 days · hours per day',
    time_report: [
      `${period.text} by ${groupName(widget.config?.groupBy).toLowerCase()}`,
      widget.config?.billable !== 'all' && BILLABLE.find((b) => b.id === widget.config?.billable)?.text
    ]
      .filter(Boolean)
      .join(' · '),
    workload: `Estimated hours this week · ${data.capacityHours}h capacity`,
    task_list: data.overdueCount
      ? `${data.overdueCount} ${data.overdueCount === 1 ? 'task' : 'tasks'} past due${data.overdueCount > data.overdue.length ? ` · showing ${data.overdue.length} most urgent` : ''}`
      : 'Nothing past due',
    goal_progress: data.goals.length ? 'Progress of your team’s goals' : '',
    activity: 'Latest changes to tasks'
  }[widget.type];

  return (
    <Column as={Tile} {...spans} className={`granite-widget${widget.type === 'time_report' ? ' granite-widget--table' : ''}`} role="region" aria-label={widget.title}>
      {widget.type !== 'number' && (
        <div className="granite-widget__head">
          <div>
            <h2 className="granite-type-heading-03">{widget.title}</h2>
            {subtitle && <p className="granite-type-helper-text-01 granite-muted">{subtitle}</p>}
          </div>
          {menu && <WidgetMenu widget={widget} menu={menu} />}
        </div>
      )}
      {body ? body() : <p className="granite-muted">This widget is not supported.</p>}
      {widget.type === 'number' && menu && (
        <div className="granite-widget__number-menu">
          <WidgetMenu widget={widget} menu={menu} />
        </div>
      )}
    </Column>
  );
}

function WidgetMenu({ widget, menu }) {
  return (
    <OverflowMenu flipped size="sm" iconDescription={`${widget.title} options`} aria-label={`${widget.title} options`}>
      <OverflowMenuItem itemText="Move earlier" disabled={menu.first} onClick={() => menu.move(-1)} />
      <OverflowMenuItem itemText="Move later" disabled={menu.last} onClick={() => menu.move(1)} />
      <OverflowMenuItem itemText="Remove widget" isDelete hasDivider onClick={menu.remove} />
    </OverflowMenu>
  );
}

const NUMBER_ICONS = { open: Task, overdue: WarningAlt, completed: CheckmarkOutline, time: Time };

/** Up is bad for open and overdue tasks, good for completed ones. */
function Delta({ value, goodWhenUp, children }) {
  if (!value) return <span className="granite-type-helper-text-01 granite-muted">{children}</span>;
  const up = value > 0;
  const good = up === goodWhenUp;
  const Icon = up ? CaretUp : CaretDown;
  return (
    <span className={`granite-delta granite-delta--${good ? 'good' : 'bad'}`}>
      <Icon size={16} aria-label={up ? 'Up' : 'Down'} />
      {children}
    </span>
  );
}

function NumberWidget({ widget, data, period }) {
  const metric = widget.config?.metric ?? 'open';
  const s = data.stats;
  const Icon = NUMBER_ICONS[metric];
  let value;
  let foot;
  if (metric === 'open' || metric === 'overdue') {
    value = s[metric].value;
    const d = s[metric].delta;
    foot = (
      <Delta value={d} goodWhenUp={false}>
        {d ? `${Math.abs(d)} vs ${period.vs}` : `Same as ${period.vs}`}
      </Delta>
    );
  } else if (metric === 'completed') {
    value = s.completed.value;
    const prev = s.completed.previous;
    const d = value - prev;
    const text = prev ? `${Math.abs(Math.round((d / prev) * 100))}% vs ${period.vs}` : `${d} more than ${period.vs}`;
    foot = (
      <Delta value={d} goodWhenUp>
        {d ? text : `Same as ${period.vs}`}
      </Delta>
    );
  } else {
    value = formatDuration(s.time.seconds);
    const pct = s.time.seconds ? Math.round((s.time.billableSeconds / s.time.seconds) * 100) : 0;
    foot = <span className="granite-type-helper-text-01 granite-delta--good">{s.time.seconds ? `${pct}% billable` : 'No time tracked'}</span>;
  }
  const label = metric === 'completed' || metric === 'time' ? `${widget.title} ${period.noun}` : widget.title;
  return (
    <div className="granite-number">
      <div className="granite-number__label">
        <span className="granite-type-body-01">{label}</span>
        {Icon && <Icon size={20} aria-hidden="true" />}
      </div>
      <div className="granite-number__value">{value}</div>
      {foot}
    </div>
  );
}

// Charts sit on Tiles ($layer-01), so each chart takes the Carbon theme whose
// $background is that layer: White's layer-01 is Gray 10, Gray 10's is White and
// Gray 100's is Gray 90. Gray 90's layer-01 (Gray 80) has no chart theme, so it
// uses Gray 90, the nearest dark one (the chart holder has no fill of its own).
const CHART_THEME = { white: 'g10', g10: 'white', g90: 'g90', g100: 'g90' };

function useChartBase() {
  const { theme } = useAppearance();
  return { theme: CHART_THEME[theme] ?? 'white', toolbar: { enabled: false }, animations: false };
}

function StatusWidget({ data }) {
  const chartBase = useChartBase();
  if (!data.totalTasks) return <p className="granite-type-body-01 granite-muted">No tasks yet.</p>;
  const scale = Object.fromEntries(data.byStatus.map((s) => [s.name, s.color]));
  return (
    <div className="granite-status-widget">
      <div className="granite-status-widget__chart">
        <DonutChart
          data={data.byStatus.map((s) => ({ group: s.name, value: s.count }))}
          options={{
            ...chartBase,
            height: '13rem',
            legend: { enabled: false },
            color: { scale },
            pie: { labels: { enabled: false }, sortFunction: () => 0 },
            donut: { center: { label: 'tasks', number: data.totalTasks }, alignment: 'center' }
          }}
        />
      </div>
      <ul className="granite-legend-list" aria-label="Tasks by status">
        {data.byStatus.map((s) => (
          <li key={s.name}>
            <span className="granite-legend-list__swatch" style={{ background: s.color }} aria-hidden="true" />
            <span className="granite-legend-list__name">{s.name}</span>
            <strong>{s.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TimeWidget({ data }) {
  const chartBase = useChartBase();
  const rows = data.timeByDay.flatMap((d) => {
    const key = dayTitle(d.date, { day: 'numeric' });
    return [
      { group: 'Billable', key, value: Number(hours(d.billable)) },
      { group: 'Non-billable', key, value: Number(hours(d.nonBillable)) }
    ];
  });
  return (
    <StackedBarChart
      data={rows}
      options={{
        ...chartBase,
        height: '16rem',
        color: { scale: { Billable: purple70, 'Non-billable': teal70 } },
        legend: { alignment: 'left', clickable: false },
        axes: {
          bottom: { mapsTo: 'key', scaleType: 'labels' },
          left: { mapsTo: 'value', stacked: true, title: 'Hours', includeZero: true }
        },
        tooltip: { valueFormatter: (v) => (typeof v === 'number' ? `${v}h` : v) }
      }}
    />
  );
}

function WorkloadWidget({ data }) {
  const chartBase = useChartBase();
  if (!data.workload.length) {
    return <p className="granite-type-body-01 granite-muted">No estimated tasks assigned this week. Add estimates and due dates to see workload.</p>;
  }
  const cap = data.capacityHours;
  const byName = Object.fromEntries(data.workload.map((w) => [w.name, w.hours]));
  const max = Math.max(cap * 1.15, ...data.workload.map((w) => w.hours));
  return (
    <>
      <SimpleBarChart
        data={data.workload.map((w) => ({ group: w.name, value: w.hours }))}
        options={{
          ...chartBase,
          height: `${Math.max(10, data.workload.length * 2.5 + 4)}rem`,
          legend: { enabled: false },
          getFillColor: (group) => (byName[group] > cap ? red60 : cyan50),
          axes: {
            left: { mapsTo: 'group', scaleType: 'labels' },
            bottom: {
              mapsTo: 'value',
              domain: [0, Math.ceil(max / 10) * 10],
              ticks: { formatter: (v) => `${v}h` },
              thresholds: [{ value: cap, label: 'Capacity', fillColor: gray50, valueFormatter: (v) => `${v}h` }]
            }
          },
          tooltip: { valueFormatter: (v) => (typeof v === 'number' ? `${v}h` : v) }
        }}
      />
      {data.workload.some((w) => w.hours > cap) && (
        <p className="granite-type-helper-text-01 granite-delta--bad">
          Over capacity: {data.workload.filter((w) => w.hours > cap).map((w) => `${w.name} (${w.hours}h)`).join(', ')}
        </p>
      )}
    </>
  );
}

function TaskLink({ id, projectId, navigate, children }) {
  return (
    <Link
      href="#"
      onClick={(e) => {
        e.preventDefault();
        navigate({ page: 'task', id, projectId });
      }}
    >
      {children}
    </Link>
  );
}

function OverdueWidget({ data, navigate }) {
  if (!data.overdue.length) return <p className="granite-type-body-01 granite-muted">Nothing is overdue. Nice work.</p>;
  return (
    <div className="granite-table-scroll">
      <Table size="md" aria-label="Overdue tasks">
        <TableHead>
          <TableRow>
            <TableHeader>Task</TableHeader>
            <TableHeader>Project</TableHeader>
            <TableHeader>Assignee</TableHeader>
            <TableHeader>Due</TableHeader>
            <TableHeader>Priority</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {data.overdue.map((t) => (
            <TableRow key={t.id}>
              <TableCell>
                <TaskLink id={t.id} projectId={t.projectId} navigate={navigate}>
                  {t.title}
                </TaskLink>
              </TableCell>
              <TableCell>{t.projectName}</TableCell>
              <TableCell>{t.assignee ?? '–'}</TableCell>
              <TableCell className="granite-overdue-text">{shortDate(t.dueDate)}</TableCell>
              <TableCell>{t.priority ? <PriorityTag value={t.priority} /> : '–'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function GoalsWidget({ data, navigate }) {
  if (!data.goals.length) return <p className="granite-type-body-01 granite-muted">No goals yet. Set them up under Goals.</p>;
  return (
    <ul className="granite-goal-list">
      {data.goals.map((g) => (
        <li key={g.id}>
          <Link
            href="#"
            onClick={(e) => {
              e.preventDefault();
              navigate({ page: 'goal', id: g.id });
            }}
          >
            {g.name}
          </Link>
          <ProgressBar
            label={`${g.name} progress`}
            hideLabel
            size="small"
            value={g.percent}
            max={100}
            status={g.health === 'done' ? 'finished' : g.health === 'late' ? 'error' : 'active'}
            helperText={`${g.percent}% · ${HEALTH[g.health]?.label ?? ''}`}
          />
        </li>
      ))}
    </ul>
  );
}

function ActivityWidget({ data, navigate }) {
  if (!data.activity.length) return <p className="granite-type-body-01 granite-muted">No activity yet.</p>;
  return (
    <ul className="granite-feed">
      {data.activity.map((a) => (
        <li key={a.id}>
          <Initials name={a.who} />
          <div>
            <p className="granite-type-body-compact-01">
              {a.who} {a.verb}{' '}
              <TaskLink id={a.taskId} projectId={a.projectId} navigate={navigate}>
                {a.title}
              </TaskLink>
              {a.suffix}
            </p>
            <p className="granite-type-helper-text-01 granite-muted">{timeAgo(a.createdAt)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------
function AddWidgetModal({ dashboardId, onClose, onSaved }) {
  const [type, setType] = useState('number');
  const [metric, setMetric] = useState('open');
  const [report, setReport] = useState({ groupBy: 'person', groupBy2: '', billable: 'all' });
  const [title, setTitle] = useState(METRICS.open);
  const [touched, setTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const defaultTitle = (t, m) => (t === 'number' ? METRICS[m] : WIDGET_KINDS[t].replace(/ \(.*\)$/, ''));
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.addWidget(dashboardId, { type, title, config: type === 'time_report' ? report : { metric } });
      onSaved();
    } catch (e) {
      setErrors(e.field ? { [e.field]: e.message } : { form: e.message });
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      modalHeading="Add widget"
      primaryButtonText="Add widget"
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {errors.form && <InlineNotification kind="error" title="Not added" subtitle={errors.form} lowContrast hideCloseButton />}
        <Select
          id="widget-type"
          labelText="Widget"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            if (!touched) setTitle(defaultTitle(e.target.value, metric));
          }}
        >
          {Object.entries(WIDGET_KINDS).map(([k, label]) => (
            <SelectItem key={k} value={k} text={label} />
          ))}
        </Select>
        {type === 'number' && (
          <Select
            id="widget-metric"
            labelText="Number to show"
            value={metric}
            invalid={!!errors.metric}
            invalidText={errors.metric}
            onChange={(e) => {
              setMetric(e.target.value);
              if (!touched) setTitle(defaultTitle(type, e.target.value));
            }}
          >
            {Object.entries(METRICS).map(([k, label]) => (
              <SelectItem key={k} value={k} text={label} />
            ))}
          </Select>
        )}
        {type === 'time_report' && (
          <>
            <Select id="widget-group" labelText="Group by" value={report.groupBy} onChange={(e) => setReport({ ...report, groupBy: e.target.value })}>
              {GROUP_BY.map((g) => (
                <SelectItem key={g.id} value={g.id} text={g.text} />
              ))}
            </Select>
            <Select id="widget-then" labelText="Then by" value={report.groupBy2} onChange={(e) => setReport({ ...report, groupBy2: e.target.value })}>
              <SelectItem value="" text="Nothing" />
              {GROUP_BY.filter((g) => g.id !== report.groupBy).map((g) => (
                <SelectItem key={g.id} value={g.id} text={g.text} />
              ))}
            </Select>
            <Select id="widget-billable" labelText="Billable" value={report.billable} onChange={(e) => setReport({ ...report, billable: e.target.value })}>
              {BILLABLE.map((b) => (
                <SelectItem key={b.id} value={b.id} text={b.text} />
              ))}
            </Select>
          </>
        )}
        <TextInput
          id="widget-title"
          labelText="Title"
          value={title}
          maxLength={60}
          invalid={!!errors.title}
          invalidText={errors.title}
          onChange={(e) => {
            setTouched(true);
            setTitle(e.target.value);
          }}
        />
      </Stack>
    </Modal>
  );
}

function DashboardModal({ dashboard, canShare, onClose, onSaved }) {
  const [name, setName] = useState(dashboard?.name ?? '');
  const [shared, setShared] = useState(dashboard ? !dashboard.isPrivate : false);
  const [withDefaults, setWithDefaults] = useState(true);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const patch = canShare ? { name, shared } : { name };
      onSaved(dashboard ? await api.updateDashboard(dashboard.id, patch) : await api.createDashboard({ ...patch, withDefaults }));
    } catch (e) {
      setErrors(e.field ? { [e.field]: e.message } : { form: e.message });
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      modalHeading={dashboard ? 'Rename dashboard' : 'New dashboard'}
      primaryButtonText={dashboard ? 'Save' : 'Create dashboard'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {errors.form && <InlineNotification kind="error" title="Not saved" subtitle={errors.form} lowContrast hideCloseButton />}
        <TextInput
          id="dashboard-name"
          labelText="Name"
          value={name}
          maxLength={80}
          data-modal-primary-focus
          invalid={!!errors.name}
          invalidText={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        {canShare && (
          <Checkbox id="dashboard-shared" labelText="Share with everyone in the workspace" checked={shared} onChange={(_, { checked }) => setShared(checked)} />
        )}
        {!dashboard && (
          <Checkbox
            id="dashboard-defaults"
            labelText="Start with the standard widgets"
            checked={withDefaults}
            onChange={(_, { checked }) => setWithDefaults(checked)}
          />
        )}
      </Stack>
    </Modal>
  );
}
