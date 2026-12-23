import { Fragment, useState } from 'react';
import {
  Button,
  IconButton,
  OverflowMenu,
  OverflowMenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TextInput
} from '@carbon/react';
import { Add, ChevronDown, ChevronRight } from '@carbon/icons-react';
import { Assignees, DueDate, PriorityTag, StatusLabel, TaskMeta, TaskTags } from './TaskBits.jsx';
import { FieldDisplay } from './FieldValue.jsx';
import { TaskTime, TimerButton } from '../time/bits.jsx';
import { formatDuration } from './format.js';
import { useTimer } from '../shell/timer.jsx';

/**
 * List view: one table per status (like ClickUp's grouped list). Subtasks
 * open under their task with the chevron. Each group ends with an inline
 * "Add task" row.
 */
export default function ListView({ data, filtered, canCreate, showProject, onOpen, onCreate, onNewTask, onUpdate, dialogs }) {
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [expanded, setExpanded] = useState(() => new Set());
  const [timeSort, setTimeSort] = useState('NONE'); // 'NONE' keeps the board's order
  const { timer, start, stop, openEntry } = useTimer();

  const byParent = new Map();
  for (const t of data.tasks) {
    if (t.parentTaskId) {
      if (!byParent.has(t.parentTaskId)) byParent.set(t.parentTaskId, []);
      byParent.get(t.parentTaskId).push(t);
    }
  }
  const ids = new Set(data.tasks.map((t) => t.id));
  // Top-level tasks, plus subtasks whose parent is filtered out.
  const roots = data.tasks.filter((t) => !t.parentTaskId || !ids.has(t.parentTaskId));

  const tracked = (t) => [t, ...(byParent.get(t.id) ?? [])].reduce((n, x) => n + (x.trackedSeconds ?? 0), 0);
  const sorted = (tasks) =>
    timeSort === 'NONE' ? tasks : [...tasks].sort((a, b) => (tracked(a) - tracked(b)) * (timeSort === 'ASC' ? 1 : -1));

  const toggle = (setter, id) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const headers = [
    ['Name', 'name'],
    ...(showProject ? [['Project', 'project']] : []),
    ['Assignees', 'assignees'],
    ['Due date', 'due'],
    ['Priority', 'priority'],
    ['Tags', 'tags'],
    ['Time tracked', 'time'],
    ...(data.fields ?? []).map((f) => [f.name, `field-${f.id}`]),
    ['', 'actions']
  ];

  const row = (t, depth) => {
    const subs = byParent.get(t.id) ?? [];
    const open = expanded.has(t.id) || (filtered && subs.length > 0);
    const status = data.statuses.find((s) => s.id === t.statusId);
    return (
      <Fragment key={t.id}>
        <TableRow className={depth ? 'granite-row granite-row--sub' : 'granite-row'}>
          <TableCell>
            <div className={depth ? 'granite-row__name granite-row__name--sub' : 'granite-row__name'}>
              {subs.length > 0 ? (
                <IconButton
                  kind="ghost"
                  size="sm"
                  label={open ? 'Hide subtasks' : 'Show subtasks'}
                  align="right"
                  onClick={() => toggle(setExpanded, t.id)}
                >
                  {open ? <ChevronDown /> : <ChevronRight />}
                </IconButton>
              ) : (
                <span className="granite-row__spacer" />
              )}
              {depth > 0 && (
                <span
                  className="granite-status__swatch"
                  style={{ background: status?.color }}
                  title={status?.name}
                  aria-label={status?.name}
                />
              )}
              <button type="button" className="granite-link-button" onClick={() => onOpen(t)}>
                {t.title}
              </button>
              <TaskMeta task={t} />
            </div>
          </TableCell>
          {showProject && <TableCell className="granite-muted">{t.projectName}</TableCell>}
          <TableCell>
            <Assignees people={t.assignees} />
          </TableCell>
          <TableCell>
            <DueDate task={t} statuses={data.statuses} />
          </TableCell>
          <TableCell>
            <PriorityTag value={t.priority} />
          </TableCell>
          <TableCell>
            <TaskTags tags={t.tags} />
          </TableCell>
          <TableCell>
            <div className="granite-row__time">
              {data.canTrack && <TimerButton task={t} align="right" />}
              <TaskTime task={t} subtasks={subs} loadedAt={data.loadedAt} />
            </div>
          </TableCell>
          {(data.fields ?? []).map((f) => (
            <TableCell key={f.id} className="granite-col-field">
              <FieldDisplay field={f} value={t.customValues?.[f.id]} users={data.users} />
            </TableCell>
          ))}
          <TableCell className="cds--table-column-menu">
            <OverflowMenu aria-label={`${t.title} actions`} iconDescription={`${t.title} actions`} size="sm" flipped>
              <OverflowMenuItem itemText="Open" onClick={() => onOpen(t)} />
              {!t.parentTaskId && canCreate && (
                <OverflowMenuItem itemText="Add subtask" onClick={() => onNewTask({ parentTaskId: t.id })} />
              )}
              {data.canTrack && (
                <OverflowMenuItem itemText={timer?.taskId === t.id ? 'Stop timer' : 'Start timer'} onClick={() => (timer?.taskId === t.id ? stop() : start(t.id))} />
              )}
              {data.canTrack && <OverflowMenuItem itemText="Add time…" onClick={() => openEntry({ task: t })} />}
              {data.statuses
                .filter((s) => s.id !== t.statusId)
                .map((s) => (
                  <OverflowMenuItem key={s.id} itemText={`Move to ${s.name}`} onClick={() => onUpdate(t.id, { statusId: s.id })} />
                ))}
              <OverflowMenuItem itemText="Rename" hasDivider onClick={() => dialogs.open({ kind: 'rename', type: 'task', id: t.id, name: t.title })} />
              <OverflowMenuItem itemText="Delete" isDelete onClick={() => dialogs.open({ kind: 'delete', type: 'task', id: t.id, name: t.title })} />
            </OverflowMenu>
          </TableCell>
        </TableRow>
        {open && subs.map((s) => row(s, depth + 1))}
      </Fragment>
    );
  };

  if (filtered && roots.length === 0) {
    return <p className="granite-muted granite-gap">No tasks match the filter.</p>;
  }

  return (
    <div className="granite-list">
      {data.statuses.map((status) => {
        const tasks = roots.filter((t) => t.statusId === status.id);
        const isCollapsed = collapsed.has(status.id);
        const seconds = tasks.reduce((n, t) => n + tracked(t), 0);
        if (filtered && tasks.length === 0) return null;
        return (
          <section key={status.id} className="granite-group" aria-label={status.name}>
            <div className="granite-group__head">
              <IconButton
                kind="ghost"
                size="sm"
                label={isCollapsed ? `Show ${status.name}` : `Hide ${status.name}`}
                align="right"
                onClick={() => toggle(setCollapsed, status.id)}
              >
                {isCollapsed ? <ChevronRight /> : <ChevronDown />}
              </IconButton>
              <StatusLabel status={status} count={tasks.length} />
              {seconds > 0 && <span className="granite-type-body-compact-01 granite-muted">· {formatDuration(seconds)} tracked</span>}
            </div>
            {!isCollapsed && (
              <TableContainer className={`granite-group__table${data.fields?.length ? ' granite-group__table--wide' : ''}`}>
                <Table size="md" aria-label={`${status.name} tasks`}>
                  <TableHead>
                    <TableRow>
                      {headers.map(([h, key]) => (
                        <TableHeader
                          key={key}
                          className={key.startsWith('field-') ? 'granite-col-field' : `granite-col-${key}`}
                          isSortable={key === 'time'}
                          isSortHeader={key === 'time' && timeSort !== 'NONE'}
                          sortDirection={key === 'time' ? timeSort : 'NONE'}
                          onClick={key === 'time' ? () => setTimeSort((s) => ({ NONE: 'DESC', DESC: 'ASC', ASC: 'NONE' })[s]) : undefined}
                        >
                          {h || <span className="cds--visually-hidden">Actions</span>}
                        </TableHeader>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {sorted(tasks).map((t) => row(t, 0))}
                    {canCreate && !filtered && (
                      <AddRow
                        colSpan={headers.length}
                        status={status}
                        projectId={data.project?.id ?? (data.projects.length === 1 ? data.projects[0].id : null)}
                        onCreate={onCreate}
                        onNewTask={onNewTask}
                      />
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** "+ Add task" that turns into a text box; Enter saves, Escape cancels. */
function AddRow({ colSpan, status, projectId, onCreate, onNewTask }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const start = () => {
    // Without a single project to put it in, ask which project.
    if (!projectId) onNewTask({ statusId: status.id });
    else setEditing(true);
  };

  const save = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    const ok = await onCreate({ projectId, statusId: status.id, title });
    setBusy(false);
    if (ok) setTitle('');
  };

  return (
    <TableRow className="granite-row granite-row--add">
      <TableCell colSpan={colSpan}>
        {editing ? (
          <TextInput
            id={`add-${status.id}`}
            labelText={`New task in ${status.name}`}
            hideLabel
            size="sm"
            autoFocus
            placeholder="Task name, then press Enter"
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
              if (e.key === 'Escape') {
                setEditing(false);
                setTitle('');
              }
            }}
            onBlur={() => {
              if (!title.trim()) setEditing(false);
            }}
          />
        ) : (
          <Button kind="ghost" size="sm" renderIcon={Add} onClick={start}>
            Add task
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
