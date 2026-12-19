// Automations for a space, folder or project (step 3, part 4): the list of
// rules with an on/off toggle, and an editor for "when ... then ...".
import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  IconButton,
  InlineNotification,
  Modal,
  NumberInput,
  Select,
  SelectItem,
  SkeletonText,
  Stack,
  TextInput,
  Toggle
} from '@carbon/react';
import { Add, Edit, TrashCan } from '@carbon/icons-react';
import { PRIORITIES, timeAgo } from './format.js';
import { api } from '../api.js';

// Same keys and words as src/main/services/automations.js.
const TRIGGERS = {
  task_created: 'A task is created',
  status_changed: 'Status changes',
  priority_changed: 'Priority changes',
  assignee_added: 'Someone is assigned',
  comment_added: 'A comment is added',
  all_subtasks_done: 'All subtasks are done',
  due_date_arrives: 'The due date arrives',
  task_overdue: 'A task becomes overdue'
};
const ACTIONS = {
  set_status: 'Change status',
  set_priority: 'Set priority',
  assign: 'Assign someone',
  unassign_all: 'Remove all assignees',
  add_tag: 'Add a tag',
  add_comment: 'Post a comment',
  notify: 'Send a notification',
  set_due_in: 'Set the due date'
};

const blankAction = (type, options) => {
  if (type === 'set_status') return { type, statusId: options.statuses[0]?.id ?? '' };
  if (type === 'set_priority') return { type, priority: 2 };
  if (type === 'assign') return { type, userId: options.users[0]?.id ?? '' };
  if (type === 'add_tag') return { type, tag: '' };
  if (type === 'add_comment') return { type, text: '' };
  if (type === 'notify') return { type, to: 'assignees', message: '' };
  if (type === 'set_due_in') return { type, days: 1 };
  return { type };
};

/** One sentence for the list: "When status changes to Done: assign Sam, post a comment". */
function describe(rule, options) {
  const status = (id) => options.statuses.find((s) => s.id === id)?.name ?? 'a status';
  const person = (id) => options.users.find((u) => u.id === id)?.displayName ?? 'someone';
  let when = TRIGGERS[rule.trigger] ?? rule.trigger;
  if (rule.trigger === 'status_changed' && rule.triggerConfig.toStatusId) when = `Status changes to ${status(rule.triggerConfig.toStatusId)}`;
  if (rule.trigger === 'priority_changed' && rule.triggerConfig.to) {
    when = `Priority changes to ${PRIORITIES.find((p) => p.value === rule.triggerConfig.to)?.label}`;
  }
  const then = rule.actions.map((a) => {
    if (a.type === 'set_status') return `change status to ${status(a.statusId)}`;
    if (a.type === 'set_priority') return a.priority ? `set priority to ${PRIORITIES.find((p) => p.value === a.priority)?.label}` : 'clear priority';
    if (a.type === 'assign') return `assign ${person(a.userId)}`;
    if (a.type === 'add_tag') return `add tag “${a.tag}”`;
    if (a.type === 'notify') return `notify ${a.to === 'assignees' ? 'the assignees' : a.to === 'creator' ? 'the creator' : person(a.to)}`;
    if (a.type === 'set_due_in') return a.days === 0 ? 'set due today' : `set due in ${a.days} ${a.days === 1 ? 'day' : 'days'}`;
    return ACTIONS[a.type].toLowerCase();
  });
  return `When ${when.charAt(0).toLowerCase()}${when.slice(1)}: ${then.join(', ')}.`;
}

export default function AutomationsModal({ scope, title, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // rule being edited, or {} for new

  const load = useCallback(
    () =>
      api
        .automations(scope)
        .then(setData)
        .catch((e) => setError(e.message)),
    [scope]
  );
  useEffect(() => {
    load();
  }, [load]);

  if (editing) {
    return (
      <RuleEditor
        scope={scope}
        rule={editing}
        options={data.options}
        onBack={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
    );
  }

  const toggle = async (rule, enabled) => {
    setData((d) => ({ ...d, automations: d.automations.map((a) => (a.id === rule.id ? { ...a, enabled } : a)) }));
    try {
      await api.updateAutomation(rule.id, { enabled });
    } catch (e) {
      setError(e.message);
      load();
    }
  };
  const remove = async (rule) => {
    try {
      await api.deleteAutomation(rule.id);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Modal
      open
      size="md"
      modalHeading={`Automations: ${title}`}
      primaryButtonText="Add automation"
      primaryButtonDisabled={!data?.canManage}
      secondaryButtonText="Close"
      onRequestClose={onClose}
      onSecondarySubmit={onClose}
      onRequestSubmit={() => setEditing({})}
    >
      <Stack gap={5}>
        <p className="granite-type-body-01">
          Rules run on every task in this {scope.type}, as the person who made the rule. Rules from the folder or space above also apply here.
        </p>
        {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
        {!data && !error && <SkeletonText paragraph lineCount={3} />}
        {data && !data.automations.length && <p className="granite-type-body-compact-01 granite-muted">No automations yet.</p>}
        {data && data.automations.length > 0 && (
          <ul aria-label="Automations">
            {data.automations.map((a) => (
              <li key={a.id} className="granite-rule">
                <div className="granite-rule__main">
                  <p className="granite-type-heading-compact-01">{a.name}</p>
                  <p className="granite-type-body-compact-01">{describe(a, data.options)}</p>
                  <p className="granite-type-helper-text-01 granite-muted">
                    {a.inherited ? `From ${a.location.type} ${a.location.name} · ` : ''}
                    {a.runCount ? `Ran ${a.runCount} ${a.runCount === 1 ? 'time' : 'times'}, last ${timeAgo(a.lastRunAt)}` : 'Not run yet'}
                    {a.lastRun?.status === 'failed' ? ` · Last run failed: ${a.lastRun.message}` : ''}
                    {a.lastRun?.status === 'skipped' ? ` · ${a.lastRun.message}` : ''}
                  </p>
                </div>
                <Toggle
                  id={`rule-${a.id}`}
                  size="sm"
                  labelText={<span className="cds--visually-hidden">{`${a.name} on or off`}</span>}
                  labelA="Off"
                  labelB="On"
                  toggled={a.enabled}
                  disabled={!data.canManage || a.inherited}
                  onToggle={(on) => toggle(a, on)}
                />
                {data.canManage && !a.inherited && (
                  <div className="granite-note__actions">
                    <IconButton kind="ghost" size="sm" label={`Edit ${a.name}`} onClick={() => setEditing(a)}>
                      <Edit />
                    </IconButton>
                    <IconButton kind="ghost" size="sm" label={`Delete ${a.name}`} onClick={() => remove(a)}>
                      <TrashCan />
                    </IconButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Stack>
    </Modal>
  );
}

function RuleEditor({ scope, rule, options, onBack, onSaved }) {
  const [name, setName] = useState(rule.name ?? '');
  const [trigger, setTrigger] = useState(rule.trigger ?? 'status_changed');
  const [config, setConfig] = useState(rule.triggerConfig ?? {});
  const [actions, setActions] = useState(rule.actions ?? [blankAction('assign', options)]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const setAction = (i, patch) => setActions((list) => list.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  const save = async () => {
    setBusy(true);
    setError(null);
    const input = { name, trigger, triggerConfig: config, actions };
    try {
      if (rule.id) await api.updateAutomation(rule.id, input);
      else await api.createAutomation({ location: scope, ...input });
      onSaved();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="md"
      modalHeading={rule.id ? 'Edit automation' : 'New automation'}
      primaryButtonText={busy ? 'Saving…' : 'Save'}
      primaryButtonDisabled={busy}
      secondaryButtonText="Back"
      onRequestClose={onBack}
      onSecondarySubmit={onBack}
      onRequestSubmit={save}
    >
      <Stack gap={6}>
        {error && <InlineNotification kind="error" title="Not saved" subtitle={error} lowContrast hideCloseButton />}
        <TextInput
          id="rule-name"
          labelText="Name"
          placeholder="For example: Assign reviews to Sam"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          data-modal-primary-focus
        />
        <Stack gap={4}>
          <h3 className="granite-type-heading-compact-01">When</h3>
          <Select
            id="rule-trigger"
            labelText="Trigger"
            value={trigger}
            onChange={(e) => {
              setTrigger(e.target.value);
              setConfig({});
            }}
          >
            {Object.entries(TRIGGERS).map(([k, v]) => (
              <SelectItem key={k} value={k} text={v} />
            ))}
          </Select>
          {trigger === 'status_changed' && (
            <Select id="rule-to-status" labelText="To status" value={config.toStatusId ?? ''} onChange={(e) => setConfig({ toStatusId: e.target.value || undefined })}>
              <SelectItem value="" text="Any status" />
              {options.statuses.map((s) => (
                <SelectItem key={s.id} value={s.id} text={s.name} />
              ))}
            </Select>
          )}
          {trigger === 'priority_changed' && (
            <Select id="rule-to-priority" labelText="To priority" value={config.to ?? ''} onChange={(e) => setConfig({ to: e.target.value ? Number(e.target.value) : undefined })}>
              <SelectItem value="" text="Any priority" />
              {PRIORITIES.map((p) => (
                <SelectItem key={p.value} value={p.value} text={p.label} />
              ))}
            </Select>
          )}
        </Stack>
        <Stack gap={4}>
          <h3 className="granite-type-heading-compact-01">Then</h3>
          {actions.map((a, i) => (
            <div key={i} className="granite-rule-action">
              <Select
                id={`action-${i}`}
                labelText={`Action ${i + 1}`}
                value={a.type}
                onChange={(e) => setActions((list) => list.map((x, j) => (j === i ? blankAction(e.target.value, options) : x)))}
              >
                {Object.entries(ACTIONS).map(([k, v]) => (
                  <SelectItem key={k} value={k} text={v} />
                ))}
              </Select>
              <ActionField action={a} index={i} options={options} onChange={(patch) => setAction(i, patch)} />
              <IconButton
                kind="ghost"
                size="md"
                label={`Remove action ${i + 1}`}
                disabled={actions.length === 1}
                onClick={() => setActions((list) => list.filter((_, j) => j !== i))}
              >
                <TrashCan />
              </IconButton>
            </div>
          ))}
          <div>
            <Button
              kind="ghost"
              size="sm"
              renderIcon={Add}
              disabled={actions.length >= 10}
              onClick={() => setActions((list) => [...list, blankAction('add_comment', options)])}
            >
              Add action
            </Button>
          </div>
        </Stack>
      </Stack>
    </Modal>
  );
}

function ActionField({ action: a, index: i, options, onChange }) {
  if (a.type === 'set_status') {
    return (
      <Select id={`action-${i}-status`} labelText="Status" value={a.statusId} onChange={(e) => onChange({ statusId: e.target.value })}>
        {options.statuses.map((s) => (
          <SelectItem key={s.id} value={s.id} text={s.name} />
        ))}
      </Select>
    );
  }
  if (a.type === 'set_priority') {
    return (
      <Select id={`action-${i}-priority`} labelText="Priority" value={a.priority ?? ''} onChange={(e) => onChange({ priority: e.target.value ? Number(e.target.value) : null })}>
        {PRIORITIES.map((p) => (
          <SelectItem key={p.value} value={p.value} text={p.label} />
        ))}
        <SelectItem value="" text="No priority" />
      </Select>
    );
  }
  if (a.type === 'assign') {
    return (
      <Select id={`action-${i}-user`} labelText="Person" value={a.userId} onChange={(e) => onChange({ userId: e.target.value })}>
        {options.users.map((u) => (
          <SelectItem key={u.id} value={u.id} text={u.displayName} />
        ))}
      </Select>
    );
  }
  if (a.type === 'add_tag') {
    return <TextInput id={`action-${i}-tag`} labelText="Tag" value={a.tag} maxLength={40} onChange={(e) => onChange({ tag: e.target.value })} />;
  }
  if (a.type === 'add_comment') {
    return <TextInput id={`action-${i}-text`} labelText="Comment" value={a.text} maxLength={2000} onChange={(e) => onChange({ text: e.target.value })} />;
  }
  if (a.type === 'notify') {
    return (
      <Stack gap={3}>
        <Select id={`action-${i}-to`} labelText="Who" value={a.to} onChange={(e) => onChange({ to: e.target.value })}>
          <SelectItem value="assignees" text="The assignees" />
          <SelectItem value="creator" text="The task’s creator" />
          {options.users.map((u) => (
            <SelectItem key={u.id} value={u.id} text={u.displayName} />
          ))}
        </Select>
        <TextInput id={`action-${i}-msg`} labelText="Message (optional)" value={a.message} maxLength={200} onChange={(e) => onChange({ message: e.target.value })} />
      </Stack>
    );
  }
  if (a.type === 'set_due_in') {
    return (
      <NumberInput
        id={`action-${i}-days`}
        label="Days from the trigger"
        min={0}
        max={365}
        value={a.days}
        onChange={(_, { value }) => onChange({ days: Number(value) })}
      />
    );
  }
  return <span />;
}
