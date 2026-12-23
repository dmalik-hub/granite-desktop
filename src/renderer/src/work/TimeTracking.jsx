// Time on a task: estimate, start/stop timer, and entries added by hand.
import { useEffect, useState } from 'react';
import {
  Button,
  Checkbox,
  InlineNotification,
  Modal,
  OverflowMenu,
  OverflowMenuItem,
  ProgressBar,
  Stack,
  Tag,
  TextInput
} from '@carbon/react';
import { Add, Play, Stop } from '@carbon/icons-react';
import DateField from './DateField.jsx';
import { clock, formatDuration, parseMinutes, shortDate, today } from './format.js';
import { useTimer } from '../shell/timer.jsx';
import { api } from '../api.js';

/** The "Time" block in the task side panel. */
export default function TimeTracking({ task, editable, run, onChanged }) {
  const time = task.time;
  const { timer, elapsed, start, stop, changes } = useTimer();
  const [modal, setModal] = useState(null); // { entry } or { entry: null } for a new one
  const [deleting, setDeleting] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const runningHere = timer?.taskId === task.id;

  // Reload the task when a timer starts or stops anywhere (for example from the header).
  useEffect(() => {
    if (changes) onChanged();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changes]);

  // Seconds tracked, with this user's running timer counted live.
  const runningEntry = runningHere ? time.entries.find((e) => e.id === timer.id) : null;
  const total = time.totalSeconds - (runningEntry?.seconds ?? 0) + (runningEntry ? elapsed : 0);
  const estimateSeconds = (time.estimateMinutes ?? 0) * 60;
  const over = estimateSeconds > 0 && total > estimateSeconds;

  return (
    <div className="granite-time">
      <EstimateInput task={task} editable={editable} run={run} />

      <div className="granite-time__tracked">
        {estimateSeconds > 0 ? (
          <ProgressBar
            label="Tracked"
            value={Math.min(total, estimateSeconds)}
            max={estimateSeconds}
            size="small"
            helperText={
              over
                ? `${formatDuration(total)} tracked, ${formatDuration(total - estimateSeconds)} over the estimate`
                : `${formatDuration(total)} of ${formatDuration(estimateSeconds)}`
            }
          />
        ) : (
          <>
            <span className="cds--label">Tracked</span>
            <p className="granite-type-body-compact-01">{total ? formatDuration(total) : 'No time yet'}</p>
          </>
        )}
      </div>

      {time.canTrack && (
        <div className="granite-inline-actions">
          {runningHere ? (
            <Button kind="danger--tertiary" size="sm" renderIcon={Stop} onClick={() => run(stop)}>
              Stop {clock(elapsed)}
            </Button>
          ) : (
            <Button kind="tertiary" size="sm" renderIcon={Play} onClick={() => run(() => start(task.id))}>
              Start timer
            </Button>
          )}
          <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => setModal({ entry: null })}>
            Add time
          </Button>
        </div>
      )}

      {time.entries.length > 0 && (
        <ul className="granite-time__entries" aria-label="Time entries">
          {(showAll ? time.entries : time.entries.slice(0, 5)).map((e) => (
            <li key={e.id} className="granite-time__entry">
              <div className="granite-time__entry-main">
                <span className="granite-type-body-compact-01">
                  <strong>{e.running ? clock(e.id === runningEntry?.id ? elapsed : e.seconds) : formatDuration(e.seconds)}</strong>{' '}
                  · {e.who} · {shortDate(new Date(e.startedAt).toLocaleDateString('en-CA'))}
                </span>
                {e.description && <span className="granite-type-helper-text-01 granite-muted">{e.description}</span>}
                <span>
                  {e.running && (
                    <Tag type="green" size="sm" className="granite-tag-tight">
                      Running
                    </Tag>
                  )}
                  {e.billable && (
                    <Tag type="purple" size="sm" className="granite-tag-tight">
                      Billable
                    </Tag>
                  )}
                  {e.invoiced && (
                    <Tag type="gray" size="sm" className="granite-tag-tight">
                      Invoiced
                    </Tag>
                  )}
                </span>
              </div>
              {e.canEdit && !e.running && (
                <OverflowMenu size="sm" flipped iconDescription="Entry options" aria-label="Entry options">
                  <OverflowMenuItem itemText="Edit…" onClick={() => setModal({ entry: e })} />
                  <OverflowMenuItem itemText="Delete" isDelete hasDivider onClick={() => setDeleting(e)} />
                </OverflowMenu>
              )}
            </li>
          ))}
        </ul>
      )}
      {time.entries.length > 5 && (
        <Button kind="ghost" size="sm" className="granite-time__more" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer entries' : `Show all ${time.entries.length} entries`}
        </Button>
      )}

      {modal && (
        <EntryModal
          task={task}
          entry={modal.entry}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            onChanged();
          }}
        />
      )}
      {deleting && (
        <Modal
          open
          danger
          size="xs"
          modalHeading="Delete this time entry?"
          primaryButtonText="Delete"
          secondaryButtonText="Cancel"
          onRequestClose={() => setDeleting(null)}
          onRequestSubmit={async () => {
            const e = deleting;
            setDeleting(null);
            await run(() => api.deleteTime(e.id));
          }}
        >
          <p className="granite-type-body-01">
            {formatDuration(deleting.seconds)} by {deleting.who} will be removed from this task and from timesheets.
          </p>
        </Modal>
      )}
    </div>
  );
}

/** Estimate as text ("2h 30m"). Saves on blur or Enter. */
function EstimateInput({ task, editable, run }) {
  const saved = task.time.estimateMinutes ? formatDuration(task.time.estimateMinutes * 60) : '';
  const [value, setValue] = useState(saved);
  const [error, setError] = useState(null);
  useEffect(() => setValue(saved), [saved]);

  const save = () => {
    const minutes = parseMinutes(value);
    if (Number.isNaN(minutes)) {
      setError('Enter time like 2h 30m, 45m or 1.5h.');
      return;
    }
    setError(null);
    if ((minutes ?? null) === (task.time.estimateMinutes ?? null)) {
      setValue(saved);
      return;
    }
    run(() => api.updateTask(task.id, { timeEstimateMinutes: minutes }));
  };

  return (
    <TextInput
      id="task-estimate"
      labelText="Time estimate"
      placeholder="For example 2h 30m"
      value={value}
      disabled={!editable}
      invalid={!!error}
      invalidText={error}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') save();
        if (e.key === 'Escape') {
          setValue(saved);
          setError(null);
        }
      }}
    />
  );
}

/** Add time by hand, or edit an entry that has stopped. */
function EntryModal({ task, entry, onClose, onSaved }) {
  const [date, setDate] = useState(today());
  const [duration, setDuration] = useState(entry ? formatDuration(entry.seconds) : '');
  const [description, setDescription] = useState(entry?.description ?? '');
  const [billable, setBillable] = useState(entry?.billable ?? false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (entry) await api.updateTime(entry.id, { duration, description, billable });
      else await api.addTime(task.id, { date, duration, description, billable });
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
      modalHeading={entry ? 'Edit time entry' : 'Add time'}
      modalLabel={task.title}
      primaryButtonText={entry ? 'Save' : 'Add time'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {errors.form && <InlineNotification kind="error" title="Not saved" subtitle={errors.form} lowContrast hideCloseButton />}
        {!entry && (
          <>
            <DateField id="time-date" label="Date" value={date} onChange={(v) => setDate(v ?? today())} />
            {errors.date && <p className="granite-error-text">{errors.date}</p>}
          </>
        )}
        <TextInput
          id="time-duration"
          labelText="Time spent"
          placeholder="For example 1h 30m"
          helperText="Hours and minutes, like 1h 30m, 45m, 1.5h or 1:30"
          value={duration}
          data-modal-primary-focus
          invalid={!!errors.duration}
          invalidText={errors.duration}
          onChange={(e) => setDuration(e.target.value)}
        />
        <TextInput
          id="time-description"
          labelText="Description (optional)"
          value={description}
          maxLength={500}
          onChange={(e) => setDescription(e.target.value)}
        />
        <Checkbox id="time-billable" labelText="Billable" checked={billable} onChange={(_, { checked }) => setBillable(checked)} />
      </Stack>
    </Modal>
  );
}
