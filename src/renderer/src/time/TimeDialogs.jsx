// The time dialogs: track time, add or edit an entry, delete entries, and capacity.
// Any page opens them through useTimer() (shell/timer.jsx); one is open at a time.
import { useEffect, useState } from 'react';
import { Button, Checkbox, InlineNotification, Modal, Select, SelectItem, SkeletonText, Stack, TextInput, ToastNotification } from '@carbon/react';
import { Add } from '@carbon/icons-react';
import DateField from '../work/DateField.jsx';
import { clockTime, formatDuration, minutesOf, parseMinutes, tidyTime, timeOf, today } from '../work/format.js';
import { useTimer } from '../shell/timer.jsx';
import { FormError } from '../shell/useForm.jsx';
import { Clock, EntryList } from './bits.jsx';
import { LabelsField, TaskPicker, TimeField } from './fields.jsx';
import { api } from '../api.js';

export default function TimeDialogs({ user, navigate }) {
  const { dialog, error, closeDialog, clearError } = useTimer();
  const go = (route) => {
    closeDialog();
    navigate(route);
  };
  return (
    <>
      {dialog?.kind === 'track' && <TrackModal user={user} navigate={go} />}
      {dialog?.kind === 'entry' && <EntryModal key={dialog.entry?.id ?? 'new'} user={user} {...dialog} />}
      {dialog?.kind === 'delete' && <DeleteModal entries={dialog.entries} />}
      {dialog?.kind === 'capacity' && <CapacityModal person={dialog.person} />}
      {error && (
        <div className="granite-toast">
          <ToastNotification key={error} kind="error" title="Time not changed" subtitle={error} onClose={() => clearError()} />
        </div>
      )}
    </>
  );
}

const taskOf = (t) => (t?.taskId ? { id: t.taskId, title: t.taskTitle, projectName: t.projectName } : null);

/** Starts a timer or changes the running one. Changes to a running timer save as they are made. */
function TrackModal({ user, navigate }) {
  const { timer, changes, closeDialog, changed, openEntry } = useTimer();
  const [panel, setPanel] = useState(null);
  const [draft, setDraft] = useState({ task: null, description: '', labels: [], billable: null, start: '' });
  const [error, setError] = useState(null);
  useEffect(() => {
    api.timePanel().then(setPanel).catch(setError);
  }, [changes]);
  // Another timer is running than the one shown: show its details.
  useEffect(() => {
    if (timer) {
      setDraft({ task: taskOf(timer), description: timer.description ?? '', labels: timer.labels, billable: timer.billable, start: clockTime(timer.startedAt) });
    } else setDraft({ task: null, description: '', labels: [], billable: null, start: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer?.id]);

  const attempt = async (fn) => {
    try {
      await fn();
      setError(null);
    } catch (e) {
      setError(e);
    }
    await changed();
  };
  /** Shows a change and, on a running timer, saves it. */
  const set = (patch, saved) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (timer && saved) attempt(() => api.updateTime(timer.id, saved));
  };
  const billable = draft.billable ?? draft.task?.billableDefault ?? panel?.billableDefault ?? false;

  return (
    <Modal
      open
      size="sm"
      modalHeading="Track time"
      modalLabel={panel ? `${formatDuration(panel.todaySeconds)} of ${formatDuration(panel.capacitySeconds)} today` : undefined}
      primaryButtonText={timer ? 'Stop timer' : 'Start timer'}
      secondaryButtonText="Close"
      onRequestClose={closeDialog}
      onRequestSubmit={() =>
        attempt(() =>
          timer ? api.stopTimer() : api.startTimer(draft.task?.id ?? null, { description: draft.description, labels: draft.labels, billable })
        )
      }
    >
      <Stack gap={6}>
        <FormError error={error} title="Time not changed" />
        {timer && (
          <div className="granite-two-cols">
            <div>
              <div className="cds--label">Running</div>
              <div className="granite-time__clock">
                <Clock startedAt={timer.startedAt} />
              </div>
            </div>
            <TimeField
              id="track-start"
              label="Start time"
              value={draft.start}
              error={error?.field === 'start' ? error.message : null}
              onChange={(start) => set({ start })}
              onBlur={(start) => start !== clockTime(timer.startedAt) && set({ start }, { start })}
            />
          </div>
        )}
        <TaskPicker
          id="track-task"
          value={draft.task}
          onChange={(task) => (task?.id ?? null) !== (draft.task?.id ?? null) && set({ task }, { taskId: task?.id ?? null })}
        />
        <TextInput
          id="track-description"
          labelText="Description (optional)"
          value={draft.description}
          maxLength={500}
          onChange={(e) => set({ description: e.target.value })}
          onBlur={() => timer && draft.description.trim() !== (timer.description ?? '') && set({}, { description: draft.description })}
        />
        <LabelsField
          id="track-labels"
          value={draft.labels}
          choices={panel?.labels ?? []}
          error={error?.field === 'labels' ? error.message : null}
          onChange={(labels) => set({ labels }, { labels })}
        />
        <Checkbox id="track-billable" labelText="Billable" checked={billable} onChange={(_, { checked }) => set({ billable: checked }, { billable: checked })} />
        <div>
          <div className="granite-section__head">
            <h3 className="granite-type-heading-compact-01">Recent time</h3>
            <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => openEntry({ task: draft.task })}>
              Add time
            </Button>
          </div>
          {!panel && !error && <SkeletonText paragraph lineCount={3} />}
          {panel?.recent.length === 0 && <p className="granite-type-body-01 granite-muted">No time in the last two weeks.</p>}
          {panel?.recent.length > 0 && <EntryList entries={panel.recent} userId={user.id} showTask navigate={navigate} label="Recent time" />}
        </div>
      </Stack>
    </Modal>
  );
}

/** Adds time by hand, or edits an entry. Start, end and duration follow each other. */
function EntryModal({ user, entry, task: forTask, date: forDate, personId }) {
  const { closeDialog, changed } = useTimer();
  const [panel, setPanel] = useState(null);
  const [task, setTask] = useState(entry ? taskOf(entry) : forTask ? { id: forTask.id, title: forTask.title, projectName: forTask.projectName } : null);
  const [date, setDate] = useState(entry?.date ?? forDate ?? today());
  const [start, setStart] = useState(entry ? clockTime(entry.startedAt) : '');
  const [end, setEnd] = useState(entry ? clockTime(entry.endedAt) : '');
  const [duration, setDuration] = useState(entry ? formatDuration(entry.seconds) : '');
  const [person, setPerson] = useState(entry?.userId ?? personId ?? user.id);
  const [description, setDescription] = useState(entry?.description ?? '');
  const [labels, setLabels] = useState(entry?.labels ?? []);
  const [billable, setBillable] = useState(entry?.billable ?? null);
  const [span, setSpan] = useState(null); // what was typed last: 'range' or 'duration'
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.timePanel(forTask?.id).then(setPanel).catch(setError);
  }, [forTask?.id]);
  const isBillable = billable ?? task?.billableDefault ?? panel?.billableDefault ?? false;
  const message = (field) => (error?.field === field ? error.message : null);

  const changeRange = (from, to) => {
    setStart(from);
    setEnd(to);
    const [a, b] = [minutesOf(from), minutesOf(to)];
    if (a !== null && b !== null && a !== b) {
      setDuration(formatDuration(((b - a + 1440) % 1440) * 60));
      setSpan('range');
    } else setSpan('duration');
  };
  const changeDuration = (text) => {
    setDuration(text);
    setSpan('duration');
    const [a, minutes] = [minutesOf(start), parseMinutes(text)];
    if (a !== null) setEnd(minutes > 0 && minutes < 1440 ? timeOf(a + minutes) : '');
  };

  const submit = async () => {
    if (busy) return;
    const from = tidyTime(start);
    const to = tidyTime(end);
    for (const [field, value] of [['start', from], ['end', to]]) {
      if (value && minutesOf(value) === null) return setError({ field, message: 'Enter a time like 09:30.' });
    }
    if (to && !from) return setError({ field: 'start', message: 'Enter a start time too.' });
    setBusy(true);
    try {
      if (entry) {
        const patch = {};
        if ((task?.id ?? null) !== entry.taskId) patch.taskId = task?.id ?? null;
        if (date !== entry.date) patch.date = date;
        if (span === 'range') Object.assign(patch, { start: from, end: to });
        else if (span) {
          patch.duration = duration;
          if (from && from !== clockTime(entry.startedAt)) patch.start = from;
        }
        if (person !== entry.userId) patch.personId = person;
        if (description.trim() !== (entry.description ?? '')) patch.description = description;
        if (labels.join('\n') !== entry.labels.join('\n')) patch.labels = labels;
        if (isBillable !== entry.billable) patch.billable = isBillable;
        await api.updateTime(entry.id, patch);
      } else {
        await api.addTime(task?.id ?? null, {
          date,
          start: from,
          ...(span === 'range' ? { end: to } : { duration }),
          description,
          labels,
          billable: isBillable,
          personId: person
        });
      }
      closeDialog();
      await changed();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      modalHeading={entry ? 'Edit time entry' : 'Add time'}
      primaryButtonText={busy ? 'Saving…' : entry ? 'Save' : 'Add time'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={closeDialog}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        <FormError error={error} title="Time not saved" />
        <TaskPicker id="entry-task" value={task} onChange={setTask} />
        <div>
          <DateField required id="entry-date" label="Date" value={date} onChange={(v) => setDate(v ?? today())} />
          {message('date') && <p className="granite-error-text">{message('date')}</p>}
        </div>
        <div className="granite-time__span">
          <TimeField id="entry-start" label="Start time" value={start} error={message('start')} onChange={(v) => changeRange(v, end)} />
          <TimeField id="entry-end" label="End time" value={end} error={message('end')} onChange={(v) => changeRange(start, v)} />
          <TextInput
            id="entry-duration"
            data-modal-primary-focus
            labelText="Time spent"
            placeholder="1h 30m"
            value={duration}
            invalid={!!message('duration')}
            invalidText={message('duration')}
            onChange={(e) => changeDuration(e.target.value)}
          />
        </div>
        <p className="granite-type-helper-text-01 granite-muted">
          Enter the time spent, like 1h 30m, 45m or 1.5h, or a start and end time on the 24-hour clock. An end before the start is on the next day.
        </p>
        {panel?.people.length > 0 && (
          <Select id="entry-person" labelText="Person" value={person} invalid={!!message('personId')} invalidText={message('personId')} onChange={(e) => setPerson(e.target.value)}>
            {panel.people.map((p) => (
              <SelectItem key={p.id} value={p.id} text={p.displayName} />
            ))}
          </Select>
        )}
        <TextInput id="entry-description" labelText="Description (optional)" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        <LabelsField id="entry-labels" value={labels} choices={panel?.labels ?? []} error={message('labels')} onChange={setLabels} />
        <Checkbox id="entry-billable" labelText="Billable" checked={isBillable} onChange={(_, { checked }) => setBillable(checked)} />
      </Stack>
    </Modal>
  );
}

function DeleteModal({ entries }) {
  const { closeDialog, changed } = useTimer();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const seconds = entries.reduce((n, e) => n + e.seconds, 0);
  const [first] = entries;
  return (
    <Modal
      open
      danger
      size="xs"
      modalHeading={entries.length === 1 ? 'Delete this time entry?' : `Delete ${entries.length} time entries?`}
      primaryButtonText={busy ? 'Deleting…' : 'Delete'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={closeDialog}
      onRequestSubmit={async () => {
        setBusy(true);
        try {
          await api.deleteTime(entries.map((e) => e.id));
          closeDialog();
          await changed();
        } catch (e) {
          setError(e);
          setBusy(false);
        }
      }}
    >
      <Stack gap={5}>
        <p className="granite-type-body-01">
          {formatDuration(seconds)} by {first.who} on {first.taskTitle ?? 'no task'}. You can restore it for 30 days under Timesheets, Recently deleted.
        </p>
        {error && <InlineNotification kind="error" title="Not deleted" subtitle={error.message} lowContrast hideCloseButton />}
      </Stack>
    </Modal>
  );
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Hours a person is expected to work each day. person: { id, displayName, weeklyCapacity (minutes) }. */
function CapacityModal({ person }) {
  const { closeDialog, changed } = useTimer();
  const [values, setValues] = useState(person.weeklyCapacity.map((m) => formatDuration(m * 60)));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  // Plain numbers are hours here: "8" is a working day, not 8 minutes.
  const minutes = values.map((v) => (/^\d+(\.\d+)?$/.test(v.trim()) ? Math.round(Number(v) * 60) : parseMinutes(v) ?? 0));
  const total = minutes.reduce((n, m) => n + (m || 0), 0);
  const submit = async () => {
    if (busy) return;
    const bad = minutes.findIndex((m) => Number.isNaN(m));
    if (bad >= 0) return setError({ field: `day${bad}`, message: 'Enter hours like 8, 7.5 or 7h 30m.' });
    setBusy(true);
    try {
      await api.setCapacity(person.id, minutes);
      closeDialog();
      await changed();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      modalHeading="Set capacity"
      modalLabel={person.displayName}
      primaryButtonText={busy ? 'Saving…' : 'Save'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={closeDialog}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        <FormError error={error} title="Capacity not saved" />
        <p className="granite-type-body-01">Hours of work planned for each day: {formatDuration(total * 60)} a week. Days off in Settings count as none.</p>
        <div className="granite-two-cols">
          {DAYS.map((day, i) => (
            <TextInput
              key={day}
              id={`capacity-${i}`}
              labelText={day}
              value={values[i]}
              invalid={error?.field === `day${i}`}
              invalidText={error?.message}
              onChange={(e) => setValues((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
        </div>
      </Stack>
    </Modal>
  );
}
