// Small pieces of time tracking used across the app.
import { Fragment, useCallback, useState } from 'react';
import { IconButton, Menu, MenuItem, MenuItemDivider, OverflowMenu, OverflowMenuItem, Tag } from '@carbon/react';
import { Edit, PlayFilledAlt, StopFilledAlt, TrashCan } from '@carbon/icons-react';
import { clock, clockTime, formatDuration, shortDate } from '../work/format.js';
import { useElapsed, useTimer } from '../shell/timer.jsx';

const SHEET_STATUS = {
  pending: { label: 'Pending', tag: 'blue' },
  changes: { label: 'Changes needed', tag: 'red' },
  approved: { label: 'Approved', tag: 'green' }
};
export const SHEET_STATUSES = [{ id: 'not_submitted', text: 'Not submitted' }, ...Object.entries(SHEET_STATUS).map(([id, s]) => ({ id, text: s.label }))];

export function SheetTag({ status }) {
  const s = SHEET_STATUS[status] ?? { label: 'Not submitted', tag: 'gray' };
  return (
    <Tag type={s.tag} size="sm" className="granite-tag-tight">
      {s.label}
    </Tag>
  );
}

/** Seconds tracked, counting the user's running timer live. loadedAt: when `seconds` was read. */
export function LiveTime({ seconds, startedAt, loadedAt }) {
  const elapsed = useElapsed(startedAt);
  const counted = startedAt ? Math.max(0, Math.floor((loadedAt - Date.parse(startedAt)) / 1000)) : 0;
  return formatDuration(seconds + Math.max(0, elapsed - counted));
}

/** The running timer's clock. */
export const Clock = ({ startedAt }) => clock(useElapsed(startedAt));

/** Starts a timer on a task, or stops the one running on it. */
export function TimerButton({ task, size = 'sm', align = 'left' }) {
  const { timer, start, stop } = useTimer();
  const running = timer?.taskId === task.id;
  return (
    <IconButton
      kind="ghost"
      size={size}
      align={align}
      label={running ? `Stop timer on ${task.title}` : `Start timer on ${task.title}`}
      onClick={() => (running ? stop() : start(task.id))}
    >
      {running ? <StopFilledAlt /> : <PlayFilledAlt />}
    </IconButton>
  );
}

/** A task's own time and its subtasks', with the estimate: "1h 30m of 2h". */
export function TaskTime({ task, subtasks = [], loadedAt }) {
  const { timer } = useTimer();
  const all = [task, ...subtasks];
  const seconds = all.reduce((n, t) => n + (t.trackedSeconds ?? 0), 0);
  const estimate = all.reduce((n, t) => n + (t.timeEstimateMinutes ?? 0), 0) * 60;
  const startedAt = timer && all.some((t) => t.id === timer.taskId) ? timer.startedAt : null;
  if (!seconds && !estimate && !startedAt) return null;
  return (
    <span className="granite-num" title={subtasks.length ? 'With subtasks' : undefined}>
      <LiveTime seconds={seconds} startedAt={startedAt} loadedAt={loadedAt} />
      {estimate > 0 && ` of ${formatDuration(estimate)}`}
    </span>
  );
}

/**
 * Right-click menu for a task on the board, calendar and timeline: a Carbon
 * Menu at the pointer, like the one in the Spaces tree.
 */
export function useTaskMenu({ data, onOpen, onNewTask, dialogs }) {
  const { timer, start, stop, openEntry } = useTimer();
  const [menu, setMenu] = useState(null);
  const contextProps = useCallback(
    (task) => ({
      onContextMenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        // From the keyboard there is no pointer, so use the item's corner.
        const box = e.currentTarget.getBoundingClientRect();
        setMenu({ task, x: e.clientX || box.left, y: e.clientY || box.bottom });
      }
    }),
    []
  );
  const t = menu?.task;
  const element = t && (
    <Menu open label={`${t.title} actions`} mode="basic" size="sm" x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
      <MenuItem label="Open" onClick={() => onOpen(t)} />
      {data.canTrack && (
        <Fragment>
          {timer?.taskId === t.id ? <MenuItem label="Stop timer" onClick={stop} /> : <MenuItem label="Start timer" onClick={() => start(t.id)} />}
          <MenuItem label="Add time…" onClick={() => openEntry({ task: t })} />
        </Fragment>
      )}
      {data.access !== 'view' && (
        <Fragment>
          {!t.parentTaskId && onNewTask && <MenuItem label="Add subtask…" onClick={() => onNewTask({ parentTaskId: t.id })} />}
          <MenuItemDivider />
          <MenuItem label="Rename…" onClick={() => dialogs.open({ kind: 'rename', type: 'task', id: t.id, name: t.title })} />
          <MenuItem label="Delete…" kind="danger" onClick={() => dialogs.open({ kind: 'delete', type: 'task', id: t.id, name: t.title })} />
        </Fragment>
      )}
    </Menu>
  );
  return { contextProps, element };
}

const LOCK_TAGS = { invoiced: 'Invoiced', submitted: 'Submitted' };

/** One line per entry: time, when, who, description, tags and its actions. */
export function EntryList({ entries, userId, showTask, showWho, navigate, label = 'Time entries' }) {
  const { timer, canTrack, continueEntry, openEntry, openTrack, deleteEntries } = useTimer();
  return (
    <ul className="granite-time__entries" aria-label={label}>
      {entries.map((e) => {
        const mine = e.userId === userId;
        const live = e.running && timer?.id === e.id;
        const edit = () => (live ? openTrack() : openEntry({ entry: e }));
        const when = `${shortDate(e.date)}, ${clockTime(e.startedAt)}${e.endedAt ? `–${clockTime(e.endedAt)}` : ''}`;
        const canContinue = canTrack && mine && !e.running;
        return (
          <li key={e.id} className="granite-time__entry">
            <div className="granite-time__entry-main">
              {showTask && (
                <span className="granite-type-body-compact-01">
                  {e.taskId && navigate ? (
                    <button type="button" className="granite-link-button" onClick={() => navigate({ page: 'task', id: e.taskId, projectId: e.projectId })}>
                      {e.taskTitle}
                    </button>
                  ) : (
                    e.taskTitle ?? 'No task'
                  )}
                </span>
              )}
              <span className="granite-type-body-compact-01">
                <strong>{live ? <Clock startedAt={e.startedAt} /> : formatDuration(e.seconds)}</strong>
                {showWho && ` · ${e.who}`} · {when}
              </span>
              {e.description && <span className="granite-type-helper-text-01 granite-muted">{e.description}</span>}
              {(e.running || e.billable || LOCK_TAGS[e.locked] || e.labels.length > 0) && (
                <span>
                  {e.running && <Tag type="green" size="sm" className="granite-tag-tight">Running</Tag>}
                  {e.billable && <Tag type="purple" size="sm" className="granite-tag-tight">Billable</Tag>}
                  {LOCK_TAGS[e.locked] && <Tag type="outline" size="sm" className="granite-tag-tight">{LOCK_TAGS[e.locked]}</Tag>}
                  {e.labels.map((l) => (
                    <Tag key={l} type="gray" size="sm" className="granite-tag-tight">{l}</Tag>
                  ))}
                </span>
              )}
            </div>
            {/* Carbon: fewer than three actions stay inline as icon buttons (data-table usage, "Inline actions"). */}
            {canContinue && e.canEdit ? (
              <OverflowMenu size="sm" flipped iconDescription="Entry options" aria-label="Entry options">
                <OverflowMenuItem itemText="Start timer again" requireTitle onClick={() => continueEntry(e.id)} />
                <OverflowMenuItem itemText="Edit…" onClick={edit} />
                <OverflowMenuItem itemText="Delete…" isDelete hasDivider onClick={() => deleteEntries([e])} />
              </OverflowMenu>
            ) : (
              <span className="granite-time__actions">
                {canContinue && (
                  <IconButton kind="ghost" size="sm" align="left" label="Start timer again" onClick={() => continueEntry(e.id)}>
                    <PlayFilledAlt />
                  </IconButton>
                )}
                {e.canEdit && (!e.running || live) && (
                  <IconButton kind="ghost" size="sm" align="left" label="Edit entry" onClick={edit}>
                    <Edit />
                  </IconButton>
                )}
                {e.canEdit && (
                  <IconButton kind="ghost" size="sm" align="left" label="Delete entry" onClick={() => deleteEntries([e])}>
                    <TrashCan />
                  </IconButton>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
