// My Tasks ("My Work") and reminders (step 3, part 4).
import { useCallback, useEffect, useState } from 'react';
import { Breadcrumb, BreadcrumbItem, Button, IconButton, InlineNotification, Link, Modal, SkeletonText, Stack, TextArea, TextInput, Tile, TimePicker, TimePickerSelect, SelectItem, Grid, Column } from '@carbon/react';
import { Alarm, Checkmark, Task, TrashCan } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import DateField from '../work/DateField.jsx';
import { PriorityTag, StatusLabel } from '../work/TaskBits.jsx';
import { addDays, mondayOf, shortDate, today } from '../work/format.js';
import { api } from '../api.js';
import HelpLink from '../manual/HelpLink.jsx';

/** Which My Tasks group a task belongs to. */
function groupOf(t, now) {
  if (t.statusCategory === 'done' || t.statusCategory === 'closed') return 'done';
  if (!t.dueDate) return 'none';
  if (t.dueDate < now) return 'overdue';
  if (t.dueDate === now) return 'today';
  if (t.dueDate <= addDays(mondayOf(now), 6)) return 'week';
  return 'later';
}
const GROUPS = [
  ['overdue', 'Overdue'],
  ['today', 'Today'],
  ['week', 'Later this week'],
  ['later', 'Later'],
  ['none', 'No due date'],
  ['done', 'Done in the last 7 days']
];

export default function MyTasksPage({ navigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [reminderOpen, setReminderOpen] = useState(false);

  const load = useCallback(() => api.myTasks().then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const now = data?.today ?? today();
  const groups = GROUPS.map(([key, label]) => [key, label, (data?.tasks ?? []).filter((t) => groupOf(t, now) === key)]).filter(
    ([, , list]) => list.length
  );

  const reminderAction = async (fn) => {
    try {
      const list = await fn();
      setData((d) => ({ ...d, reminders: list }));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>My Tasks</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">My Tasks</h1>
          <p className="granite-type-body-01 granite-muted">Everything assigned to you across all spaces, by due date, and your reminders.</p>
        </div>
        <div className="granite-page__actions">
          <Button kind="tertiary" renderIcon={Alarm} onClick={() => setReminderOpen(true)}>
            New reminder
          </Button>
          <HelpLink topic="inbox" section="my-tasks" navigate={navigate} />
        </div>
      </div>

      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!data && !error && <SkeletonText paragraph lineCount={5} />}

      {data && (
        <Grid withRowGap className="granite-mywork">
          <Column sm={4} md={8} lg={11} className="granite-mywork__tasks">
            {!groups.length && (
              <Tile className="granite-empty">
                <Task size={32} className="granite-empty__icon" aria-hidden="true" />
                <h2 className="granite-type-heading-03">Nothing assigned to you</h2>
                <p className="granite-type-body-01">Tasks you are assigned to show here, grouped by when they are due.</p>
              </Tile>
            )}
            {groups.map(([key, label, list]) => (
              <section key={key} className="granite-mywork__group" aria-label={label}>
                <h2 className={`granite-section__title${key === 'overdue' ? ' granite-overdue-text' : ''}`}>
                  {label} <span className="granite-muted">({list.length})</span>
                </h2>
                <ul className="granite-mywork__list">
                  {list.map((t) => (
                    <li key={t.id} className="granite-mywork__row">
                      <StatusLabel status={{ name: t.statusName, color: t.statusColor }} />
                      <div className="granite-mywork__title">
                        <Link
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            navigate({ page: 'task', id: t.id, projectId: t.projectId });
                          }}
                        >
                          {t.title}
                        </Link>
                        <span className="granite-type-helper-text-01 granite-muted">
                          {t.spaceName} · {t.projectName}
                        </span>
                      </div>
                      {t.priority ? <PriorityTag value={t.priority} /> : <span />}
                      <span className={`granite-type-body-compact-01${key === 'overdue' ? ' granite-overdue-text' : ''}`}>
                        {t.dueDate ? shortDate(t.dueDate) : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </Column>

          <Column sm={4} md={8} lg={5}>
          <Tile className="granite-mywork__reminders">
            <h2 className="granite-section__title">Reminders</h2>
            {!data.reminders.length && <p className="granite-type-body-compact-01 granite-muted">No reminders. Add one here or from a task’s ⋯ menu.</p>}
            <ul>
              {data.reminders.map((r) => {
                const at = new Date(r.remindAt);
                const due = at <= new Date();
                return (
                  <li key={r.id} className="granite-reminder">
                    <Alarm size={16} aria-hidden="true" className={due ? 'granite-reminder__due' : undefined} />
                    <div className="granite-reminder__main">
                      <span className="granite-type-body-compact-01">{r.title}</span>
                      <span className={`granite-type-helper-text-01 ${due ? 'granite-overdue-text' : 'granite-muted'}`}>
                        {at.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        {r.taskTitle && (
                          <>
                            {' · '}
                            <Link
                              href="#"
                              size="sm"
                              onClick={(e) => {
                                e.preventDefault();
                                navigate({ page: 'task', id: r.taskId, projectId: r.projectId });
                              }}
                            >
                              {r.taskTitle}
                            </Link>
                          </>
                        )}
                      </span>
                    </div>
                    <IconButton kind="ghost" size="sm" align="left" label="Done" onClick={() => reminderAction(() => api.updateReminder(r.id, { done: true }))}>
                      <Checkmark />
                    </IconButton>
                    <IconButton kind="ghost" size="sm" align="left" label="Delete reminder" onClick={() => reminderAction(() => api.deleteReminder(r.id))}>
                      <TrashCan />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
          </Tile>
          </Column>
        </Grid>
      )}

      {reminderOpen && (
        <ReminderModal
          onClose={() => setReminderOpen(false)}
          onSaved={(list) => {
            setReminderOpen(false);
            setData((d) => ({ ...d, reminders: list }));
          }}
        />
      )}
    </div>
  );
}

/** "9:30" + "PM" -> 21, 30; null when the time is not valid. */
function parseTime(text, period) {
  const m = String(text).trim().match(/^(1[0-2]|0?[1-9]):([0-5]\d)$/);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (period === 'PM') h += 12;
  return [h, Number(m[2])];
}

/** Create a reminder, optionally for a task. Fires as an Inbox item and a Windows notification. */
export function ReminderModal({ task, onClose, onSaved }) {
  const [title, setTitle] = useState(task ? `Follow up on ${task.title}` : '');
  const [date, setDate] = useState(addDays(today(), 1));
  const [time, setTime] = useState('9:00');
  const [period, setPeriod] = useState('AM');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const hm = parseTime(time, period);
    if (!hm) {
      setErrors({ time: 'Use a time like 9:30.' });
      return;
    }
    const [y, mo, d] = date.split('-').map(Number);
    const at = new Date(y, mo - 1, d, hm[0], hm[1]);
    setBusy(true);
    try {
      onSaved(await api.createReminder({ title, remindAt: at.toISOString(), taskId: task?.id, note }));
    } catch (e) {
      setErrors(e.field ? { [e.field]: e.message } : { form: e.message });
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      modalHeading="New reminder"
      modalLabel={task?.title}
      primaryButtonText="Set reminder"
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {errors.form && <InlineNotification kind="error" title="Not saved" subtitle={errors.form} lowContrast hideCloseButton />}
        <TextInput
          id="reminder-title"
          labelText="Remind me to"
          value={title}
          maxLength={200}
          data-modal-primary-focus
          invalid={!!errors.title}
          invalidText={errors.title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="granite-two-cols">
          <DateField id="reminder-date" label="Date" value={date} onChange={(v) => setDate(v ?? today())} />
          <TimePicker
            id="reminder-time"
            labelText="Time"
            value={time}
            invalid={!!errors.time || !!errors.remindAt}
            invalidText={errors.time ?? errors.remindAt}
            onChange={(e) => setTime(e.target.value)}
          >
            <TimePickerSelect id="reminder-period" aria-label="AM or PM" value={period} onChange={(e) => setPeriod(e.target.value)}>
              <SelectItem value="AM" text="AM" />
              <SelectItem value="PM" text="PM" />
            </TimePickerSelect>
          </TimePicker>
        </div>
        <TextArea id="reminder-note" labelText="Note (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Stack>
    </Modal>
  );
}
