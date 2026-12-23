// Time on a task: estimates, start/stop timer, and entries added by hand.
import { useEffect, useState } from 'react';
import { Button, Link, ProgressBar, TextInput } from '@carbon/react';
import { Add, Play, Stop } from '@carbon/icons-react';
import { formatDuration, parseMinutes } from './format.js';
import { useElapsed, useTimer } from '../shell/timer.jsx';
import { Clock, EntryList } from '../time/bits.jsx';
import { api } from '../api.js';

/** The "Time" block in the task side panel. */
export default function TimeTracking({ task, user, editable, run, onChanged, navigate }) {
  const time = task.time;
  const { timer, start, stop, changes, openEntry } = useTimer();
  const [showAll, setShowAll] = useState(false);

  // Reload the task after any change to time (for example from the header).
  useEffect(() => {
    if (changes) onChanged();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changes]);

  // Seconds tracked, with this user's running timer counted live.
  const runningEntry = timer?.taskId === task.id ? time.entries.find((e) => e.id === timer.id) : null;
  const elapsed = useElapsed(runningEntry?.startedAt);
  const live = runningEntry ? elapsed - runningEntry.seconds : 0;
  const total = time.totalSeconds + live;
  const estimateSeconds = (time.estimateMinutes ?? 0) * 60;
  const over = estimateSeconds > 0 && total > estimateSeconds;
  const subtaskSeconds = time.withSubtasksSeconds - time.totalSeconds;

  return (
    <div className="granite-time">
      <EstimateInput
        id="task-estimate"
        label="Time estimate"
        minutes={time.estimateMinutes}
        editable={editable}
        onSave={(minutes) => run(() => api.updateTask(task.id, { timeEstimateMinutes: minutes }))}
      />
      {time.assigneeEstimates.length > 1 &&
        time.assigneeEstimates.map((s) => (
          <EstimateInput
            key={s.userId}
            id={`task-estimate-${s.userId}`}
            label={`Estimate for ${s.name}`}
            minutes={s.minutes}
            editable={editable}
            onSave={(minutes) => run(() => api.setAssigneeEstimate(task.id, s.userId, minutes ?? 0))}
          />
        ))}

      <div>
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

      {time.subtasks.length > 0 && (subtaskSeconds > 0 || time.withSubtasksEstimate > (time.estimateMinutes ?? 0)) && (
        <div>
          <span className="cds--label">With subtasks</span>
          <p className="granite-type-body-compact-01">
            {formatDuration(total + subtaskSeconds)}
            {time.withSubtasksEstimate > 0 && ` of ${formatDuration(time.withSubtasksEstimate * 60)}`}
          </p>
          {time.subtasks
            .filter((s) => s.seconds > 0 || s.estimateMinutes)
            .map((s) => (
              <p key={s.taskId} className="granite-type-helper-text-01 granite-muted">
                <Link
                  href="#"
                  size="sm"
                  inline
                  onClick={(e) => {
                    e.preventDefault();
                    navigate({ page: 'task', id: s.taskId, projectId: s.projectId });
                  }}
                >
                  {s.title}
                </Link>{' '}
                {formatDuration(s.seconds)}
                {s.estimateMinutes ? ` of ${formatDuration(s.estimateMinutes * 60)}` : ''}
              </p>
            ))}
        </div>
      )}

      {time.canTrack && (
        <div className="granite-inline-actions">
          {timer?.taskId === task.id ? (
            <Button kind="danger--tertiary" size="sm" renderIcon={Stop} onClick={stop}>
              Stop <Clock startedAt={timer.startedAt} />
            </Button>
          ) : (
            <Button kind="tertiary" size="sm" renderIcon={Play} onClick={() => start(task.id)}>
              Start timer
            </Button>
          )}
          <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => openEntry({ task })}>
            Add time
          </Button>
        </div>
      )}

      {time.entries.length > 0 && <EntryList entries={showAll ? time.entries : time.entries.slice(0, 5)} userId={user.id} showWho />}
      {time.entries.length > 5 && (
        <Button kind="ghost" size="sm" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer entries' : `Show all ${time.entries.length} entries`}
        </Button>
      )}
    </div>
  );
}

/** Estimate as text ("2h 30m"). Saves on blur or Enter. */
function EstimateInput({ id, label, minutes: current, editable, onSave }) {
  const saved = current ? formatDuration(current * 60) : '';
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
    if ((minutes || null) === (current || null)) {
      setValue(saved);
      return;
    }
    onSave(minutes);
  };

  return (
    <TextInput
      id={id}
      labelText={label}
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
