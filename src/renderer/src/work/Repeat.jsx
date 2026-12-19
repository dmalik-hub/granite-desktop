import { useState } from 'react';
import {
  Checkbox,
  InlineNotification,
  Modal,
  NumberInput,
  RadioButton,
  RadioButtonGroup,
  Select,
  SelectItem,
  Stack
} from '@carbon/react';
import DateField from './DateField.jsx';
import { shortDate } from './format.js';
import { api } from '../api.js';

const DAYS = [
  ['MO', 'Mon', 'Monday'],
  ['TU', 'Tue', 'Tuesday'],
  ['WE', 'Wed', 'Wednesday'],
  ['TH', 'Thu', 'Thursday'],
  ['FR', 'Fri', 'Friday'],
  ['SA', 'Sat', 'Saturday'],
  ['SU', 'Sun', 'Sunday']
];
const UNITS = { DAILY: ['day', 'days'], WEEKLY: ['week', 'weeks'], MONTHLY: ['month', 'months'], YEARLY: ['year', 'years'] };

/** "Every 2 weeks on Mon, Thu · when completed" */
export function describeRepeat(r) {
  if (!r) return '';
  const [one, many] = UNITS[r.freq] ?? ['time', 'times'];
  let s = r.interval === 1 ? `Every ${one}` : `Every ${r.interval} ${many}`;
  if (r.freq === 'DAILY' && r.interval === 1) s = 'Every day';
  if (r.byDay?.length) s += ` on ${r.byDay.map((d) => DAYS.find((x) => x[0] === d)?.[1]).join(', ')}`;
  if (r.mode === 'on_complete') s += ', counted from when it is done';
  if (r.endsOn) s += `, until ${shortDate(r.endsOn)}`;
  if (r.occurrencesLeft !== null && r.occurrencesLeft !== undefined) s += `, ${r.occurrencesLeft} more ${r.occurrencesLeft === 1 ? 'time' : 'times'}`;
  return s;
}

/** Repeat settings for a task. Saved as an RRULE in task_recurrences. */
export function RepeatModal({ task, onClose, onSaved }) {
  const r = task.recurrence;
  const [freq, setFreq] = useState(r?.freq ?? 'WEEKLY');
  const [interval, setIntervalValue] = useState(r?.interval ?? 1);
  const [byDay, setByDay] = useState(r?.byDay ?? []);
  const [mode, setMode] = useState(r?.mode ?? 'on_schedule');
  const [createNew, setCreateNew] = useState(r ? (r.createNewTask ? 'new' : 'reuse') : 'new');
  const [ends, setEnds] = useState(r?.endsOn ? 'date' : r?.occurrencesLeft != null ? 'count' : 'never');
  const [endsOn, setEndsOn] = useState(r?.endsOn ?? null);
  const [count, setCount] = useState(r?.occurrencesLeft ?? 10);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (ends === 'date' && !endsOn) {
      setError('Pick the date the task stops repeating.');
      return;
    }
    setBusy(true);
    try {
      await api.setRecurrence(task.id, {
        freq,
        interval: Number(interval),
        byDay: freq === 'WEEKLY' ? byDay : [],
        mode,
        createNewTask: createNew === 'new',
        endsOn: ends === 'date' ? endsOn : null,
        count: ends === 'count' ? Number(count) : null
      });
      onSaved();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const unit = UNITS[freq];

  return (
    <Modal
      open
      size="sm"
      modalHeading={r ? 'Change how this task repeats' : 'Make this task repeat'}
      modalLabel={task.title}
      primaryButtonText={busy ? 'Saving…' : 'Save'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {error && <InlineNotification kind="error" title="Could not save" subtitle={error} lowContrast hideCloseButton />}
        <div className="granite-repeat__every">
          <NumberInput
            id="repeat-interval"
            label="Every"
            min={1}
            max={365}
            value={interval}
            onChange={(_e, { value }) => setIntervalValue(value)}
          />
          <Select id="repeat-freq" labelText="Unit" value={freq} onChange={(e) => setFreq(e.target.value)}>
            <SelectItem value="DAILY" text={Number(interval) === 1 ? 'Day' : 'Days'} />
            <SelectItem value="WEEKLY" text={Number(interval) === 1 ? 'Week' : 'Weeks'} />
            <SelectItem value="MONTHLY" text={Number(interval) === 1 ? 'Month' : 'Months'} />
            <SelectItem value="YEARLY" text={Number(interval) === 1 ? 'Year' : 'Years'} />
          </Select>
        </div>
        {freq === 'WEEKLY' && (
          <fieldset className="cds--fieldset">
            <legend className="cds--label">On these days (optional)</legend>
            <div className="granite-repeat__days">
              {DAYS.map(([code, short, long]) => (
                <Checkbox
                  key={code}
                  id={`repeat-${code}`}
                  labelText={<span title={long}>{short}</span>}
                  checked={byDay.includes(code)}
                  onChange={(_e, { checked }) =>
                    setByDay((all) => (checked ? [...all, code] : all.filter((d) => d !== code)))
                  }
                />
              ))}
            </div>
          </fieldset>
        )}
        <RadioButtonGroup legendText="Count the next date from" name="repeat-mode" orientation="vertical" valueSelected={mode} onChange={(v) => setMode(v)}>
          <RadioButton id="repeat-schedule" value="on_schedule" labelText={`The due date (keeps to a fixed schedule)`} />
          <RadioButton id="repeat-complete" value="on_complete" labelText={`The day it is marked done`} />
        </RadioButtonGroup>
        <RadioButtonGroup legendText="When the task is done" name="repeat-create" orientation="vertical" valueSelected={createNew} onChange={(v) => setCreateNew(v)}>
          <RadioButton id="repeat-new" value="new" labelText="Create a new copy for the next date" />
          <RadioButton id="repeat-reuse" value="reuse" labelText="Reopen this task with the next date" />
        </RadioButtonGroup>
        <Select id="repeat-ends" labelText="Stop repeating" value={ends} onChange={(e) => setEnds(e.target.value)}>
          <SelectItem value="never" text="Never" />
          <SelectItem value="date" text="After a date" />
          <SelectItem value="count" text="After a number of times" />
        </Select>
        {ends === 'date' && <DateField id="repeat-ends-on" label="Last date" value={endsOn} onChange={setEndsOn} />}
        {ends === 'count' && (
          <NumberInput
            id="repeat-count"
            label={`Repeat this many more times (each ${unit[0]} counted once)`}
            min={1}
            max={999}
            value={count}
            onChange={(_e, { value }) => setCount(value)}
          />
        )}
        {!task.dueDate && mode === 'on_schedule' && (
          <InlineNotification
            kind="info"
            lowContrast
            hideCloseButton
            title="No due date yet"
            subtitle="Until the task has a due date, the next date is counted from the day it is done."
          />
        )}
      </Stack>
    </Modal>
  );
}
