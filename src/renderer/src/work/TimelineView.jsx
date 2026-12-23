import { Fragment, useMemo, useRef, useState } from 'react';
import { Button, ContentSwitcher, IconButton, Switch } from '@carbon/react';
import { ChevronLeft, ChevronRight, Renew } from '@carbon/icons-react';
import { useTaskMenu } from '../time/bits.jsx';
import { addDays, dayTitle, daysBetween, monthTitle, today, weekday } from './format.js';

// Chart geometry in Carbon mini units (8px): rows are Carbon's md row height (40px),
// the header is lg (48px).
const ROW = 40;
const HEAD = 48;
const ZOOMS = {
  weeks: { label: 'Weeks', dayWidth: 40, days: 42, step: 14 },
  months: { label: 'Months', dayWidth: 16, days: 126, step: 28 }
};

const span = (t) => {
  const start = t.startDate ?? t.dueDate;
  const end = t.dueDate ?? t.startDate;
  return start ? { start, end } : null;
};

/**
 * Timeline (Gantt) view: one row per task, a bar from start to due date and
 * arrows for "waiting on" dependencies (red when a task is planned to start
 * before the task it waits on is due).
 *
 * Mouse: drag a bar to move it, drag its ends to change the dates, click an
 * empty row to schedule an undated task on that day.
 * Keyboard: focus a bar, then Left/Right moves it a day and Shift+Left/Right
 * changes its due date. Enter opens the task.
 */
export default function TimelineView({ data, showProject, onOpen, onUpdate, dialogs }) {
  const menu = useTaskMenu({ data, onOpen, dialogs });
  const [zoom, setZoom] = useState('weeks');
  const z = ZOOMS[zoom];
  const now = today();
  const [rangeStart, setRangeStart] = useState(() => addDays(now, -weekday(now) - 7));
  const [drag, setDrag] = useState(null); // { id, kind, x0, delta }
  const moved = useRef(false);
  const editable = data.access !== 'view';
  const W = z.dayWidth;

  // Rows: (project heading,) task, its subtasks.
  const rows = useMemo(() => {
    const subs = new Map();
    for (const t of data.tasks) {
      if (!t.parentTaskId) continue;
      if (!subs.has(t.parentTaskId)) subs.set(t.parentTaskId, []);
      subs.get(t.parentTaskId).push(t);
    }
    const ids = new Set(data.tasks.map((t) => t.id));
    const roots = data.tasks.filter((t) => !t.parentTaskId || !ids.has(t.parentTaskId));
    const out = [];
    const projects = showProject ? data.projects : [{ id: null }];
    for (const p of projects) {
      const mine = roots.filter((t) => !p.id || t.projectId === p.id);
      if (showProject) {
        if (!mine.length) continue;
        out.push({ kind: 'project', id: `p:${p.id}`, name: p.name });
      }
      for (const t of mine) {
        out.push({ kind: 'task', id: t.id, task: t, depth: 0 });
        for (const s of subs.get(t.id) ?? []) out.push({ kind: 'task', id: s.id, task: s, depth: 1 });
      }
    }
    return out;
  }, [data.tasks, data.projects, showProject]);

  const rowIndex = new Map(rows.map((r, i) => [r.id, i]));
  const days = Array.from({ length: z.days }, (_, i) => addDays(rangeStart, i));
  const width = z.days * W;

  /** Span of a task, with the drag in progress applied. */
  const liveSpan = (t) => {
    const s = span(t);
    if (!s || drag?.id !== t.id || !drag.delta) return s;
    const d = drag.delta;
    if (drag.kind === 'move') return { start: addDays(s.start, d), end: addDays(s.end, d) };
    if (drag.kind === 'start') {
      const start = addDays(s.start, d);
      return { start: start > s.end ? s.end : start, end: s.end };
    }
    const end = addDays(s.end, d);
    return { start: s.start, end: end < s.start ? s.start : end };
  };

  const geometry = (t) => {
    const s = liveSpan(t);
    if (!s) return null;
    return { x: daysBetween(rangeStart, s.start) * W, w: (daysBetween(s.start, s.end) + 1) * W, ...s };
  };

  /** Saves new dates; a task that only had a due date keeps having only a due date when moved. */
  const commit = (t, s) => {
    const old = span(t);
    if (!old || (s.start === old.start && s.end === old.end)) return;
    const patch = {};
    if (t.dueDate || t.startDate) {
      if (t.startDate || s.start !== s.end) patch.startDate = s.start;
      patch.dueDate = s.end;
    }
    onUpdate(t.id, patch);
  };

  const pointerDown = (e, t, kind) => {
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    moved.current = false;
    setDrag({ id: t.id, kind, x0: e.clientX, delta: 0 });
  };
  const pointerMove = (e) => {
    if (!drag) return;
    const delta = Math.round((e.clientX - drag.x0) / W);
    if (delta !== drag.delta) {
      moved.current = true;
      setDrag({ ...drag, delta });
    }
  };
  const pointerUp = (t) => {
    if (!drag) return;
    const s = liveSpan(t);
    setDrag(null);
    if (moved.current) commit(t, s);
  };

  const keyDown = (e, t) => {
    if (!editable || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const d = e.key === 'ArrowLeft' ? -1 : 1;
    const s = span(t);
    if (e.shiftKey) {
      const end = addDays(s.end, d);
      if (end >= s.start) commit(t, { start: s.start, end });
    } else {
      commit(t, { start: addDays(s.start, d), end: addDays(s.end, d) });
    }
  };

  const status = (t) => data.statuses.find((s) => s.id === t.statusId);

  // Month labels across the top.
  const months = [];
  days.forEach((d, i) => {
    if (i === 0 || d.endsWith('-01')) months.push({ x: i * W, label: monthTitle(d) });
  });

  // Dependency arrows between bars on screen.
  const arrows = (data.dependencies ?? [])
    .map((l) => {
      const a = data.tasks.find((t) => t.id === l.blockerId);
      const b = data.tasks.find((t) => t.id === l.blockedId);
      if (!a || !b || !rowIndex.has(a.id) || !rowIndex.has(b.id)) return null;
      const ga = geometry(a);
      const gb = geometry(b);
      if (!ga || !gb) return null;
      const x1 = ga.x + ga.w;
      const y1 = rowIndex.get(a.id) * ROW + ROW / 2;
      const x2 = gb.x;
      const y2 = rowIndex.get(b.id) * ROW + ROW / 2;
      const bend = Math.max(24, Math.abs(x2 - x1) / 2);
      return {
        key: `${a.id}>${b.id}`,
        d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2 - 2} ${y2}`,
        conflict: gb.start <= ga.end,
        label: `${b.task?.title ?? b.title} waits on ${a.title}`
      };
    })
    .filter(Boolean);

  const todayX = daysBetween(rangeStart, now) * W;

  return (
    <div className="granite-gantt">
      <div className="granite-viewbar">
        <div className="granite-viewbar__nav">
          <IconButton kind="ghost" size="md" label="Earlier" align="bottom" onClick={() => setRangeStart((s) => addDays(s, -z.step))}>
            <ChevronLeft />
          </IconButton>
          <IconButton kind="ghost" size="md" label="Later" align="bottom" onClick={() => setRangeStart((s) => addDays(s, z.step))}>
            <ChevronRight />
          </IconButton>
          <Button kind="tertiary" size="md" onClick={() => setRangeStart(addDays(now, -weekday(now) - 7))}>
            Today
          </Button>
          <h2 className="granite-viewbar__title" aria-live="polite">
            {dayTitle(days[0], { month: 'short', day: 'numeric' })} – {dayTitle(days[days.length - 1], { month: 'short', day: 'numeric', year: 'numeric' })}
          </h2>
        </div>
        <ContentSwitcher size="md" selectedIndex={zoom === 'weeks' ? 0 : 1} onChange={({ name }) => setZoom(name)} className="granite-viewbar__switch">
          <Switch name="weeks" text="Weeks" />
          <Switch name="months" text="Months" />
        </ContentSwitcher>
      </div>

      <p className="granite-type-helper-text-01 granite-muted granite-gantt__help">
        Drag a bar to move it or drag its ends to change dates. With the keyboard, focus a bar and use the arrow keys (Shift changes the
        due date). Arrows show tasks waiting on other tasks; red means the plan has a clash.
      </p>

      <div className="granite-gantt__scroll">
        <div className="granite-gantt__grid" style={{ '--granite-gantt-chart-width': `${width}px` }}>
          {/* Header */}
          <div className="granite-gantt__corner" style={{ height: HEAD }}>
            Task
          </div>
          <div className="granite-gantt__head" style={{ height: HEAD, width }}>
            {months.map((m) => (
              <span key={m.x} className="granite-gantt__month" style={{ left: m.x }}>
                {m.label}
              </span>
            ))}
            {days.map((d, i) =>
              zoom === 'weeks' || weekday(d) === 1 ? (
                <span
                  key={d}
                  className={`granite-gantt__daynum${d === now ? ' granite-gantt__daynum--today' : ''}`}
                  style={{ left: i * W, width: zoom === 'weeks' ? W : W * 7 }}
                >
                  {Number(d.slice(8))}
                </span>
              ) : null
            )}
          </div>

          {/* Names */}
          <div className="granite-gantt__names">
            {rows.map((r) =>
              r.kind === 'project' ? (
                <div key={r.id} className="granite-gantt__name granite-gantt__name--project" style={{ height: ROW }}>
                  {r.name}
                </div>
              ) : (
                <div key={r.id} {...menu.contextProps(r.task)} className="granite-gantt__name" style={{ height: ROW, '--granite-gantt-depth': r.depth }}>
                  <span className="granite-status__swatch" style={{ background: status(r.task)?.color }} aria-hidden="true" />
                  <button type="button" className="granite-link-button" onClick={() => onOpen(r.task)}>
                    {r.task.title}
                  </button>
                  {!span(r.task) && <span className="granite-muted granite-gantt__nodates">No dates</span>}
                </div>
              )
            )}
          </div>

          {/* Chart */}
          <div className="granite-gantt__chart" style={{ width, height: rows.length * ROW }} onPointerMove={pointerMove}>
            {days.map((d, i) =>
              weekday(d) === 0 || weekday(d) === 6 ? (
                <div key={d} className="granite-gantt__weekend" style={{ left: i * W, width: W }} aria-hidden="true" />
              ) : null
            )}
            {todayX >= 0 && todayX < width && <div className="granite-gantt__today" style={{ left: todayX + W / 2 }} aria-hidden="true" />}

            {rows.map((r, i) => {
              if (r.kind === 'project') {
                return <div key={r.id} className="granite-gantt__track granite-gantt__track--project" style={{ top: i * ROW, height: ROW }} />;
              }
              const t = r.task;
              const g = geometry(t);
              const st = status(t);
              const done = st?.category === 'done' || st?.category === 'closed';
              return (
                <Fragment key={r.id}>
                  <div
                    className={`granite-gantt__track${!g && editable ? ' granite-gantt__track--empty' : ''}`}
                    style={{ top: i * ROW, height: ROW }}
                    onClick={(e) => {
                      if (g || !editable) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const day = addDays(rangeStart, Math.floor((e.clientX - rect.left) / W));
                      onUpdate(t.id, { dueDate: day });
                    }}
                    title={!g && editable ? `Click to schedule ${t.title}` : undefined}
                  />
                  {g && g.x + g.w > 0 && g.x < width && (
                    <>
                      <button
                        type="button"
                        {...menu.contextProps(t)}
                        className={`granite-gantt__bar${done ? ' granite-gantt__bar--done' : ''}${drag?.id === t.id ? ' granite-gantt__bar--drag' : ''}`}
                        style={{ top: i * ROW + 8, left: g.x, width: g.w, height: ROW - 16, background: st?.color }}
                        aria-label={`${t.title}: ${dayTitle(g.start, { month: 'short', day: 'numeric' })} to ${dayTitle(g.end, { month: 'short', day: 'numeric' })}, ${st?.name}${t.waitingOn ? `, waiting on ${t.waitingOn} ${t.waitingOn === 1 ? 'task' : 'tasks'}` : ''}`}
                        onPointerDown={(e) => pointerDown(e, t, 'move')}
                        onPointerUp={() => pointerUp(t)}
                        onClick={() => {
                          if (!moved.current) onOpen(t);
                          moved.current = false;
                        }}
                        onKeyDown={(e) => keyDown(e, t)}
                      >
                        {editable && (
                          <>
                            <span className="granite-gantt__handle granite-gantt__handle--start" onPointerDown={(e) => pointerDown(e, t, 'start')} onPointerUp={() => pointerUp(t)} aria-hidden="true" />
                            <span className="granite-gantt__handle granite-gantt__handle--end" onPointerDown={(e) => pointerDown(e, t, 'end')} onPointerUp={() => pointerUp(t)} aria-hidden="true" />
                          </>
                        )}
                      </button>
                      <span className="granite-gantt__label" style={{ top: i * ROW, left: g.x + g.w + 8, height: ROW }} aria-hidden="true">
                        {t.title}
                        {t.repeats && <Renew size={16} className="granite-cal__icon" />}
                      </span>
                    </>
                  )}
                </Fragment>
              );
            })}

            <svg className="granite-gantt__links" width={width} height={rows.length * ROW} aria-hidden="true">
              <defs>
                <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
                  <path d="M0,0 L8,4 L0,8 z" className="granite-gantt__arrowhead" />
                </marker>
                <marker id="gantt-arrow-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
                  <path d="M0,0 L8,4 L0,8 z" className="granite-gantt__arrowhead granite-gantt__arrowhead--bad" />
                </marker>
              </defs>
              {arrows.map((a) => (
                <path
                  key={a.key}
                  d={a.d}
                  className={`granite-gantt__link${a.conflict ? ' granite-gantt__link--bad' : ''}`}
                  markerEnd={a.conflict ? 'url(#gantt-arrow-bad)' : 'url(#gantt-arrow)'}
                />
              ))}
            </svg>
          </div>
        </div>
      </div>
      {rows.length === 0 && <p className="granite-muted granite-gap">No tasks to show.</p>}
      {menu.element}
    </div>
  );
}
