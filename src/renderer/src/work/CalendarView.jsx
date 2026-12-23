import { useMemo, useState } from 'react';
import { Button, ContentSwitcher, IconButton, Switch, Tile, Grid, Column } from '@carbon/react';
import { Add, ChevronLeft, ChevronRight, Renew } from '@carbon/icons-react';
import { useTaskMenu } from '../time/bits.jsx';
import { addDays, addMonths, dayTitle, daysBetween, isOverdue, monthStart, monthTitle, today, weekday } from './format.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_IN_CELL = 4;

/** The day a task shows on: its due date, or its start date if it has no due date. */
const dayOf = (t) => t.dueDate ?? t.startDate;

/**
 * Calendar view: tasks on their due date, by month or week. Drag a task to
 * another day (or from "Unscheduled") to change its dates; a task with a
 * start date keeps its length. "+" on a day adds a task due that day.
 */
export default function CalendarView({ data, canCreate, onOpen, onNewTask, onUpdate, dialogs }) {
  const menu = useTaskMenu({ data, onOpen, onNewTask, dialogs });
  const [mode, setMode] = useState('month');
  const [anchor, setAnchor] = useState(today());
  const [dragId, setDragId] = useState(null);
  const [overDay, setOverDay] = useState(null);
  const now = today();
  const editable = data.access !== 'view';

  const byDay = useMemo(() => {
    const m = new Map();
    for (const t of data.tasks) {
      const d = dayOf(t);
      if (!d) continue;
      if (!m.has(d)) m.set(d, []);
      m.get(d).push(t);
    }
    for (const list of m.values()) list.sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9) || a.sortOrder - b.sortOrder);
    return m;
  }, [data.tasks]);
  const unscheduled = data.tasks.filter((t) => !dayOf(t) && !t.parentTaskId);

  // Days on screen: whole weeks (Sunday first) covering the month, or one week.
  const first = mode === 'month' ? monthStart(anchor) : anchor;
  const gridStart = addDays(first, -weekday(first));
  const weeks = mode === 'month' ? Math.ceil((weekday(first) + daysBetween(first, addMonths(first, 1))) / 7) : 1;
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));

  const move = (step) => setAnchor((a) => (mode === 'month' ? addMonths(a, step) : addDays(a, 7 * step)));
  const title =
    mode === 'month'
      ? monthTitle(anchor)
      : `${dayTitle(days[0], { month: 'short', day: 'numeric' })} – ${dayTitle(days[6], { month: 'short', day: 'numeric', year: 'numeric' })}`;

  const drop = (day) => {
    const t = data.tasks.find((x) => x.id === dragId);
    setDragId(null);
    setOverDay(null);
    if (!t || dayOf(t) === day) return;
    if (t.dueDate) {
      const patch = { dueDate: day };
      if (t.startDate) patch.startDate = addDays(t.startDate, daysBetween(t.dueDate, day));
      onUpdate(t.id, patch);
    } else if (t.startDate) {
      onUpdate(t.id, { startDate: day });
    } else {
      onUpdate(t.id, { dueDate: day });
    }
  };

  const status = (t) => data.statuses.find((s) => s.id === t.statusId);

  const chip = (t) => {
    const st = status(t);
    const late = isOverdue(t, data.statuses);
    return (
      <li key={t.id}>
        <button
          type="button"
          {...menu.contextProps(t)}
          className={`granite-cal__task${dragId === t.id ? ' granite-cal__task--dragging' : ''}`}
          draggable={editable}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', t.id);
            setDragId(t.id);
          }}
          onDragEnd={() => {
            setDragId(null);
            setOverDay(null);
          }}
          onClick={() => onOpen(t)}
          title={`${t.title} · ${st?.name ?? ''}${late ? ' · Overdue' : ''}`}
        >
          <span className="granite-status__swatch" style={{ background: st?.color }} aria-hidden="true" />
          <span className={`granite-cal__task-title${st?.category === 'done' || st?.category === 'closed' ? ' granite-cal__task-title--done' : ''}`}>
            {t.title}
          </span>
          {t.repeats && <Renew size={16} aria-label="Repeats" className="granite-cal__icon" />}
          {late && <span className="cds--visually-hidden">Overdue</span>}
        </button>
      </li>
    );
  };

  return (
    <div className="granite-cal">
      <div className="granite-viewbar">
        <div className="granite-viewbar__nav">
          <IconButton kind="ghost" size="md" label={mode === 'month' ? 'Previous month' : 'Previous week'} align="bottom" onClick={() => move(-1)}>
            <ChevronLeft />
          </IconButton>
          <IconButton kind="ghost" size="md" label={mode === 'month' ? 'Next month' : 'Next week'} align="bottom" onClick={() => move(1)}>
            <ChevronRight />
          </IconButton>
          <Button kind="tertiary" size="md" onClick={() => setAnchor(now)}>
            Today
          </Button>
          <h2 className="granite-viewbar__title" aria-live="polite">
            {title}
          </h2>
        </div>
        <ContentSwitcher
          size="md"
          selectedIndex={mode === 'month' ? 0 : 1}
          onChange={({ name }) => {
            if (name === 'week') setAnchor((a) => addDays(a, -weekday(a)));
            setMode(name);
          }}
          className="granite-viewbar__switch"
        >
          <Switch name="month" text="Month" />
          <Switch name="week" text="Week" />
        </ContentSwitcher>
      </div>

      <Grid withRowGap className="granite-cal__layout">
        <Column sm={4} md={8} lg={12}>
        <div className={`granite-cal__grid granite-cal__grid--${mode}`} role="grid" aria-label={title}>
          <div className="granite-cal__row granite-cal__row--head" role="row">
            {WEEKDAYS.map((d) => (
              <div key={d} className="granite-cal__weekday" role="columnheader">
                {d}
              </div>
            ))}
          </div>
          {Array.from({ length: weeks }, (_, w) => (
            <div key={w} className="granite-cal__row" role="row">
              {days.slice(w * 7, w * 7 + 7).map((day) => {
                const tasks = byDay.get(day) ?? [];
                const outside = mode === 'month' && day.slice(0, 7) !== anchor.slice(0, 7);
                const limit = mode === 'month' ? MAX_IN_CELL : tasks.length;
                return (
                  <div
                    key={day}
                    role="gridcell"
                    aria-label={`${dayTitle(day, { weekday: 'long', month: 'long', day: 'numeric' })}, ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`}
                    className={[
                      'granite-cal__day',
                      outside && 'granite-cal__day--outside',
                      day === now && 'granite-cal__day--today',
                      overDay === day && 'granite-cal__day--over'
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onDragOver={(e) => {
                      if (!dragId) return;
                      e.preventDefault();
                      if (overDay !== day) setOverDay(day);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      drop(day);
                    }}
                  >
                    <div className="granite-cal__date">
                      <span className="granite-cal__num">{mode === 'week' ? dayTitle(day, { month: 'short', day: 'numeric' }) : Number(day.slice(8))}</span>
                      {canCreate && (
                        <IconButton
                          kind="ghost"
                          size="xs"
                          label={`Add task due ${dayTitle(day, { month: 'short', day: 'numeric' })}`}
                          align="bottom"
                          className="granite-cal__add"
                          onClick={() => onNewTask({ dueDate: day })}
                        >
                          <Add />
                        </IconButton>
                      )}
                    </div>
                    <ul className="granite-cal__tasks">{tasks.slice(0, limit).map(chip)}</ul>
                    {tasks.length > limit && (
                      <Button
                        kind="ghost"
                        size="sm"
                        className="granite-cal__more"
                        onClick={() => {
                          setMode('week');
                          setAnchor(addDays(day, -weekday(day)));
                        }}
                      >
                        {tasks.length - limit} more
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        </Column>

        <Column sm={4} md={8} lg={4}>
        <Tile
          className={`granite-cal__side${overDay === 'none' ? ' granite-cal__side--over' : ''}`}
          aria-label="Unscheduled tasks"
          onDragOver={(e) => {
            const t = data.tasks.find((x) => x.id === dragId);
            if (!t || !dayOf(t)) return;
            e.preventDefault();
            setOverDay('none');
          }}
          onDrop={(e) => {
            e.preventDefault();
            const t = data.tasks.find((x) => x.id === dragId);
            setDragId(null);
            setOverDay(null);
            if (t) onUpdate(t.id, { startDate: null, dueDate: null });
          }}
        >
          <h3 className="granite-section__title">
            Unscheduled <span className="granite-muted">{unscheduled.length || ''}</span>
          </h3>
          <p className="granite-type-helper-text-01 granite-muted">Drag a task onto a day to give it a due date. Drag it back here to clear its dates.</p>
          {unscheduled.length ? <ul className="granite-cal__tasks">{unscheduled.map(chip)}</ul> : <p className="granite-muted">Every task has a date.</p>}
        </Tile>
        </Column>
      </Grid>
      {menu.element}
    </div>
  );
}
