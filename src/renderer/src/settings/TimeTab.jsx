// Settings > Time tracking (Owner and Admins). Each change saves right away.
import { useEffect, useState } from 'react';
import {
  Button,
  Column,
  Grid,
  IconButton,
  InlineNotification,
  Modal,
  MultiSelect,
  Select,
  SelectItem,
  SkeletonText,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextInput,
  Toggle
} from '@carbon/react';
import { Add, Edit, TrashCan } from '@carbon/icons-react';
import DateField from '../work/DateField.jsx';
import { dayTitle } from '../work/format.js';
import { FormError } from '../shell/useForm.jsx';
import { TimeField } from '../time/fields.jsx';
import { api } from '../api.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function TimeTab() {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind: 'submitter' | 'day' | 'label', ... }
  useEffect(() => {
    api.timeSettings().then(setSettings).catch(setError);
  }, []);

  const save = async (fn) => {
    try {
      await fn();
      setSettings(await api.timeSettings());
      setError(null);
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  };
  if (!settings) {
    return error ? <InlineNotification kind="error" title="Could not load time settings" subtitle={error.message} hideCloseButton /> : <SkeletonText paragraph lineCount={5} />;
  }

  const a = settings.approvals;
  const approvals = (patch) => save(() => api.updateTimeSettings({ approvals: patch }));
  const nameOf = (id) => settings.people.find((p) => p.id === id)?.displayName;
  const without = settings.people.filter((p) => !settings.submitters.some((s) => s.id === p.id));
  const finish = async (fn) => {
    await fn();
    setSettings(await api.timeSettings());
    setDialog(null);
  };

  return (
    <Grid>
      <Column sm={4} md={8} lg={10}>
        <Stack gap={9}>
          <section aria-labelledby="time-general">
            <Stack gap={6}>
              <h2 id="time-general" className="granite-type-heading-03">Time tracking</h2>
              {error && !error.field && <InlineNotification kind="error" title="Not saved" subtitle={error.message} lowContrast onCloseButtonClick={() => setError(null)} />}
              <Toggle
                id="time-billable-default"
                labelText="New time is billable"
                labelA="Off"
                labelB="On"
                toggled={settings.billableDefault}
                onToggle={(on) => save(() => api.updateTimeSettings({ billableDefault: on }))}
              />
              <p className="granite-type-helper-text-01 granite-muted">
                A space can have its own choice, and can turn time tracking off, under Time tracking in the space’s menu.
              </p>
            </Stack>
          </section>

          <section aria-labelledby="time-approvals">
            <Stack gap={6}>
              <div>
                <h2 id="time-approvals" className="granite-type-heading-03">Timesheet approvals</h2>
                <p className="granite-type-body-01 granite-muted">People submit their week, which locks its time, and approvers approve it or ask for changes.</p>
              </div>
              <Toggle id="time-approvals-on" labelText="Approvals" labelA="Off" labelB="On" toggled={a.enabled} onToggle={(enabled) => approvals({ enabled })} />
              {a.enabled && (
                <>
                  <Deadline approvals={a} error={error} onSave={approvals} />
                  <Stack gap={5}>
                    <div className="granite-section__head">
                      <h3 className="granite-type-heading-compact-01">Who submits timesheets</h3>
                      {without.length > 0 && (
                        <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => setDialog({ kind: 'submitter' })}>
                          Add person
                        </Button>
                      )}
                    </div>
                    {settings.submitters.length === 0 ? (
                      <p className="granite-type-body-01 granite-muted">Nobody yet. Only the people you add get reminders.</p>
                    ) : (
                      <Table size="md" aria-label="Who submits timesheets">
                        <TableHead>
                          <TableRow>
                            <TableHeader>Person</TableHeader>
                            <TableHeader>Approvers</TableHeader>
                            <TableHeader aria-label="Actions" />
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {settings.submitters.map((s) => (
                            <TableRow key={s.id}>
                              <TableCell>{s.displayName}</TableCell>
                              <TableCell>{s.approverIds.map(nameOf).filter(Boolean).join(', ') || 'The Owner and Admins'}</TableCell>
                              <RowActions
                                name={s.displayName}
                                onEdit={() => setDialog({ kind: 'submitter', person: s })}
                                onRemove={() => save(() => api.removeSubmitter(s.id))}
                              />
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </Stack>
                </>
              )}
            </Stack>
          </section>

          <Stack as="section" gap={5} aria-labelledby="time-days">
            <div className="granite-section__head">
              <h2 id="time-days" className="granite-type-heading-03">Days off</h2>
              <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => setDialog({ kind: 'day' })}>
                Add day off
              </Button>
            </div>
            <p className="granite-type-body-01 granite-muted">Public holidays and other days nobody is expected to work. They have no capacity.</p>
            {settings.daysOff.length > 0 && (
              <Table size="md" aria-label="Days off">
                <TableHead>
                  <TableRow>
                    <TableHeader>Date</TableHeader>
                    <TableHeader>Name</TableHeader>
                    <TableHeader aria-label="Actions" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {settings.daysOff.map((d) => (
                    <TableRow key={d.day}>
                      <TableCell>{dayTitle(d.day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</TableCell>
                      <TableCell>{d.name}</TableCell>
                      <RowActions name={d.name} onRemove={() => save(() => api.removeDayOff(d.day))} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Stack>

          <Stack as="section" gap={5} aria-labelledby="time-labels">
            <h2 id="time-labels" className="granite-type-heading-03">Labels</h2>
            <p className="granite-type-body-01 granite-muted">Anyone who tracks time can add a label to an entry. Rename or delete them here.</p>
            {settings.labels.length > 0 && (
              <Table size="md" aria-label="Labels">
                <TableHead>
                  <TableRow>
                    <TableHeader>Label</TableHeader>
                    <TableHeader>Entries</TableHeader>
                    <TableHeader aria-label="Actions" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {settings.labels.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell>{l.name}</TableCell>
                      <TableCell>{l.uses}</TableCell>
                      <RowActions name={l.name} onEdit={() => setDialog({ kind: 'label', label: l })} onRemove={() => setDialog({ kind: 'delete-label', label: l })} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Stack>
        </Stack>
      </Column>

      {dialog?.kind === 'submitter' && (
        <SubmitterModal
          person={dialog.person}
          choices={without}
          people={settings.people}
          onClose={() => setDialog(null)}
          onSave={(id, approverIds) => finish(() => api.setSubmitter(id, approverIds))}
        />
      )}
      {dialog?.kind === 'day' && <DayOffModal onClose={() => setDialog(null)} onSave={(input) => finish(() => api.addDayOff(input))} />}
      {dialog?.kind === 'label' && (
        <NameModal label={dialog.label} onClose={() => setDialog(null)} onSave={(name) => finish(() => api.renameTimeLabel(dialog.label.id, name))} />
      )}
      {dialog?.kind === 'delete-label' && (
        <Modal
          open
          danger
          size="xs"
          modalHeading={`Delete “${dialog.label.name}”?`}
          primaryButtonText="Delete"
          secondaryButtonText="Cancel"
          onRequestClose={() => setDialog(null)}
          onRequestSubmit={async () => {
            await save(() => api.deleteTimeLabel(dialog.label.id));
            setDialog(null);
          }}
        >
          <p className="granite-type-body-01">
            It comes off {dialog.label.uses} {dialog.label.uses === 1 ? 'entry' : 'entries'}. The time itself stays.
          </p>
        </Modal>
      )}
    </Grid>
  );
}

function RowActions({ name, onEdit, onRemove }) {
  return (
    <TableCell className="granite-row-actions">
      {onEdit && (
        <IconButton kind="ghost" size="sm" align="left" label={`Edit ${name}`} onClick={onEdit}>
          <Edit />
        </IconButton>
      )}
      <IconButton kind="ghost" size="sm" align="left" label={`Remove ${name}`} onClick={onRemove}>
        <TrashCan />
      </IconButton>
    </TableCell>
  );
}

/** When a week is due, and the reminders around it. */
function Deadline({ approvals: a, error, onSave }) {
  const [time, setTime] = useState(a.time);
  const [before, setBefore] = useState(String(a.hoursBefore));
  const [after, setAfter] = useState(String(a.hoursAfter));
  const hours = (id, labelText, value, set, key) => (
    <TextInput
      id={id}
      labelText={labelText}
      helperText="Hours. Use 0 for no reminder."
      value={value}
      invalid={error?.field === key}
      invalidText={error?.message}
      onChange={(e) => set(e.target.value)}
      onBlur={() => value !== String(a[key]) && onSave({ [key]: value })}
    />
  );
  return (
    <Stack gap={6}>
      <div className="granite-two-cols">
        <Select id="time-deadline-day" labelText="Due every" value={a.weekday} onChange={(e) => onSave({ weekday: Number(e.target.value) })}>
          {DAYS.map((d, i) => (
            <SelectItem key={d} value={i} text={i >= 4 ? `${d} of the same week` : `${d} of the next week`} />
          ))}
        </Select>
        <TimeField
          id="time-deadline-time"
          label="At"
          value={time}
          error={error?.field === 'time' ? error.message : null}
          onChange={setTime}
          onBlur={(t) => t !== a.time && onSave({ time: t })}
        />
      </div>
      <div className="granite-two-cols">
        {hours('time-hours-before', 'Remind before the deadline', before, setBefore, 'hoursBefore')}
        {hours('time-hours-after', 'Remind after the deadline', after, setAfter, 'hoursAfter')}
      </div>
    </Stack>
  );
}

function useSave(onSave) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (...args) => {
    if (busy) return;
    setBusy(true);
    try {
      await onSave(...args);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  return { error, busy, submit };
}

function SubmitterModal({ person, choices, people, onClose, onSave }) {
  const [id, setId] = useState(person?.id ?? choices[0]?.id ?? '');
  const [approverIds, setApproverIds] = useState(person?.approverIds ?? []);
  const { error, busy, submit } = useSave(onSave);
  const approvers = people.filter((p) => p.id !== id).map((p) => ({ id: p.id, text: p.displayName }));
  return (
    <Modal
      open
      size="sm"
      modalHeading={person ? 'Change approvers' : 'Add a person'}
      modalLabel={person?.displayName ?? 'Timesheet approvals'}
      primaryButtonText={person ? 'Save' : 'Add person'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => submit(id, approverIds)}
    >
      <Stack gap={6}>
        {error && <InlineNotification kind="error" title="Not saved" subtitle={error.message} lowContrast hideCloseButton />}
        {!person && (
          <Select id="submitter-person" labelText="Person" value={id} onChange={(e) => setId(e.target.value)}>
            {choices.map((p) => (
              <SelectItem key={p.id} value={p.id} text={p.displayName} />
            ))}
          </Select>
        )}
        <MultiSelect
          id="submitter-approvers"
          titleText="Approvers"
          label="The Owner and Admins"
          helperText="The Owner and Admins can always approve."
          autoAlign
          items={approvers}
          itemToString={(i) => i?.text ?? ''}
          selectedItems={approvers.filter((p) => approverIds.includes(p.id))}
          onChange={({ selectedItems }) => setApproverIds(selectedItems.map((i) => i.id))}
        />
      </Stack>
    </Modal>
  );
}

function DayOffModal({ onClose, onSave }) {
  const [day, setDay] = useState(null);
  const [name, setName] = useState('');
  const { error, busy, submit } = useSave(onSave);
  return (
    <Modal
      open
      size="sm"
      modalHeading="Add day off"
      primaryButtonText="Add day off"
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => submit({ day, name })}
    >
      <Stack gap={6}>
        <FormError error={error} title="Not saved" />
        <div>
          <DateField id="day-off-date" label="Date" value={day} onChange={setDay} />
          {error?.field === 'day' && <p className="granite-error-text">{error.message}</p>}
        </div>
        <TextInput
          id="day-off-name"
          labelText="Name"
          placeholder="National Day"
          value={name}
          maxLength={80}
          invalid={error?.field === 'name'}
          invalidText={error?.message}
          onChange={(e) => setName(e.target.value)}
        />
      </Stack>
    </Modal>
  );
}

function NameModal({ label, onClose, onSave }) {
  const [name, setName] = useState(label.name);
  const { error, busy, submit } = useSave(onSave);
  return (
    <Modal
      open
      size="sm"
      modalHeading="Rename label"
      primaryButtonText="Save"
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      shouldSubmitOnEnter
      onRequestClose={onClose}
      onRequestSubmit={() => submit(name)}
    >
      <TextInput
        id="label-name"
        data-modal-primary-focus
        labelText="Label"
        value={name}
        maxLength={40}
        invalid={!!error}
        invalidText={error?.message}
        onChange={(e) => setName(e.target.value)}
      />
    </Modal>
  );
}
