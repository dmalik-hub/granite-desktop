import { useCallback, useEffect, useState } from 'react';
import { Breadcrumb, BreadcrumbItem, Button, Checkbox, FilterableMultiSelect, InlineNotification, Layer, Link, Modal, NumberInput, OverflowMenu, OverflowMenuItem, ProgressBar, Select, SelectItem, SkeletonText, Stack, Tag, TextArea, TextInput, Tile, Grid, Column } from '@carbon/react';
import { Add, CheckmarkFilled, Trophy } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import DateField from '../work/DateField.jsx';
import { shortDate } from '../work/format.js';
import { api } from '../api.js';
import HelpLink from '../manual/HelpLink.jsx';

/** Health of a goal as a Carbon tag. */
export const HEALTH = {
  done: { label: 'Complete', tag: 'green' },
  on_track: { label: 'On track', tag: 'teal' },
  at_risk: { label: 'At risk', tag: 'magenta' },
  late: { label: 'Past due', tag: 'red' },
  none: { label: 'No dates', tag: 'gray' }
};

export function HealthTag({ health }) {
  const h = HEALTH[health] ?? HEALTH.none;
  return (
    <Tag type={h.tag} size="sm" className="granite-tag-tight">
      {h.label}
    </Tag>
  );
}

const KINDS = {
  number: 'Number',
  currency: 'Money',
  true_false: 'Done or not done',
  tasks: 'Tasks completed'
};

/** "6 of 8", "$12,000 of $20,000", "Target reached". */
export function targetText(t) {
  if (t.kind === 'true_false') return t.done ? 'Done' : 'Not done yet';
  if (t.kind === 'tasks') return t.taskTotal ? `${t.taskDone} of ${t.taskTotal} tasks done` : 'No tasks linked yet';
  const fmt = (v) =>
    t.kind === 'currency'
      ? new Intl.NumberFormat('en-US', { style: 'currency', currency: t.currency || 'USD', maximumFractionDigits: 0 }).format(v)
      : `${Number(v).toLocaleString('en-US')}${t.unit ? ` ${t.unit}` : ''}`;
  return `${fmt(t.currentValue)} of ${fmt(t.targetValue)}`;
}

function goalDates(g) {
  if (g.startDate && g.dueDate) return `${shortDate(g.startDate)} – ${shortDate(g.dueDate)}`;
  if (g.dueDate) return `Due ${shortDate(g.dueDate)}`;
  return 'No due date';
}

/** All goals the user can see, with progress. */
export default function GoalsPage({ route, user, navigate, onListsChanged }) {
  const [goals, setGoals] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const canCreate = user.permissions.includes('goals.manage');

  const load = useCallback(() => api.goals().then(setGoals).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);
  // "New goal" (+) in the side panel.
  // The request is cleared from the route once handled, so it can't reopen later.
  useEffect(() => {
    if (!route?.create) return;
    if (canCreate) setCreating(true);
    navigate({ ...route, create: undefined });
  }, [route, canCreate, navigate]);

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Goals</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Goals</h1>
          <p className="granite-type-body-01 granite-muted">Each goal has targets: numbers, money, done or not done, or a set of tasks.</p>
        </div>
        <div className="granite-page__actions">
          {canCreate && (
            <Button renderIcon={Add} onClick={() => setCreating(true)}>
              New goal
            </Button>
          )}
          <HelpLink topic="goals-dashboards" section="goals" navigate={navigate} />
        </div>
      </div>

      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!goals && !error && <SkeletonText paragraph lineCount={4} />}
      {goals && !goals.length && (
        <Tile className="granite-empty">
          <Trophy size={32} className="granite-empty__icon" aria-hidden="true" />
          <h2 className="granite-type-heading-03">No goals yet</h2>
          <p className="granite-type-body-01">
            {canCreate ? 'Choose “New goal” to set one, then add targets to measure it.' : 'Goals your team sets will show here.'}
          </p>
        </Tile>
      )}
      {goals?.length > 0 && (
        <Grid withRowGap className="granite-goal-grid">
          {goals.map((g) => (
            <Column as={Tile} sm={4} md={4} lg={8} key={g.id} className="granite-goal-card">
              <div className="granite-goal-card__head">
                <Link
                  href="#"
                  className="granite-type-heading-compact-01"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate({ page: 'goal', id: g.id });
                  }}
                >
                  {g.name}
                </Link>
                <HealthTag health={g.health} />
              </div>
              <p className="granite-type-helper-text-01 granite-muted">
                {g.ownerName} · {goalDates(g)}
                {g.isPrivate ? ' · Private' : ''}
              </p>
              <ProgressBar
                label={`${g.name} progress`}
                hideLabel
                value={g.percent}
                max={100}
                size="small"
                helperText={`${g.percent}% · ${g.targets.length} ${g.targets.length === 1 ? 'target' : 'targets'}`}
              />
            </Column>
          ))}
        </Grid>
      )}

      {creating && (
        <GoalModal
          onClose={() => setCreating(false)}
          onSaved={(g) => {
            setCreating(false);
            onListsChanged?.();
            navigate({ page: 'goal', id: g.id });
          }}
        />
      )}
    </div>
  );
}

/** One goal: its targets, with updates and edits. */
export function GoalPage({ route, navigate, user, onListsChanged }) {
  const [goal, setGoal] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState(null); // 'goal' | { target } | { update }
  const [deleting, setDeleting] = useState(null); // 'goal' | target

  const load = useCallback(() => api.goal(route.id).then(setGoal).catch((e) => setError(e.message)), [route.id]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    try {
      const g = await fn();
      if (g && typeof g === 'object') setGoal(g);
      setNotice(null);
    } catch (e) {
      setNotice(e.message);
    }
  };

  if (!goal) {
    return error ? (
      <InlineNotification kind="error" title="Could not open this goal" subtitle={error} hideCloseButton />
    ) : (
      <SkeletonText heading width="40%" />
    );
  }
  const canEdit = user.permissions.includes('goals.manage') || goal.ownerId === user.id;

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'goals' })}>Goals</CrumbLink>
        <BreadcrumbItem isCurrentPage>{goal.name}</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">{goal.name}</h1>
          <p className="granite-type-body-01 granite-muted">
            Owned by {goal.ownerName} · {goalDates(goal)}
            {goal.isPrivate ? ' · Private' : ''}
          </p>
        </div>
        {canEdit && (
          <div className="granite-page__actions">
            <Button kind="tertiary" renderIcon={Add} onClick={() => setModal({ target: null })}>
              Add target
            </Button>
            <OverflowMenu flipped size="lg" iconDescription="Goal options" aria-label="Goal options">
              <OverflowMenuItem itemText="Edit goal…" onClick={() => setModal('goal')} />
              <OverflowMenuItem itemText="Delete goal" isDelete hasDivider onClick={() => setDeleting('goal')} />
            </OverflowMenu>
          </div>
        )}
      </div>

      {notice && <InlineNotification kind="error" title="That change was not saved" subtitle={notice} lowContrast onClose={() => setNotice(null)} />}

      <Grid>
        <Column as={Tile} sm={4} md={8} lg={10} className="granite-goal-summary">
        <div className="granite-goal-card__head">
          <span className="granite-type-heading-03">{goal.percent}%</span>
          <HealthTag health={goal.health} />
        </div>
        <ProgressBar label="Overall progress" value={goal.percent} max={100} helperText="The average of all targets" />
        {goal.description && <p className="granite-type-body-01 granite-goal-summary__desc">{goal.description}</p>}
      </Column>
      </Grid>

      <h2 className="granite-section__title granite-goal-targets__title">Targets</h2>
      {goal.targets.length === 0 && (
        <p className="granite-type-body-01 granite-muted">No targets yet. {canEdit ? 'Choose “Add target” to measure this goal.' : ''}</p>
      )}
      <Grid>
        <Column sm={4} md={8} lg={10}>
      <Stack gap={4}>
        {goal.targets.map((t) => (
          <Tile key={t.id} className="granite-target">
            <div className="granite-target__head">
              <div>
                <span className="granite-type-heading-compact-01">
                  {t.done && <CheckmarkFilled size={16} className="granite-target__done" aria-label="Target reached" />} {t.name}
                </span>
                <span className="granite-type-helper-text-01 granite-muted"> · {KINDS[t.kind]}</span>
              </div>
              {canEdit && (
                <div className="granite-inline-actions">
                  <Button kind="ghost" size="sm" onClick={() => setModal({ update: t })}>
                    Update
                  </Button>
                  <OverflowMenu flipped size="sm" iconDescription="Target options" aria-label="Target options">
                    <OverflowMenuItem itemText="Edit target…" onClick={() => setModal({ target: t })} />
                    <OverflowMenuItem itemText="Delete target" isDelete hasDivider onClick={() => setDeleting(t)} />
                  </OverflowMenu>
                </div>
              )}
            </div>
            <ProgressBar label={`${t.name} progress`} hideLabel value={t.percent} max={100} size="small" helperText={`${t.percent}% · ${targetText(t)}`} />
            {t.kind === 'tasks' && t.tasks.length > 0 && (
              <ul className="granite-target__tasks">
                {t.tasks.map((k) => (
                  <li key={k.id}>
                    <Link
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate({ page: 'task', id: k.id, projectId: k.projectId });
                      }}
                    >
                      {k.title}
                    </Link>
                    {k.done && (
                      <Tag type="green" size="sm" className="granite-tag-tight">
                        Done
                      </Tag>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Tile>
        ))}
      </Stack>
        </Column>
      </Grid>

      {modal === 'goal' && (
        <GoalModal
          goal={goal}
          onClose={() => setModal(null)}
          onSaved={(g) => {
            setModal(null);
            setGoal(g);
            onListsChanged?.();
          }}
        />
      )}
      {modal?.target !== undefined && modal !== 'goal' && (
        <TargetModal
          goal={goal}
          target={modal.target}
          onClose={() => setModal(null)}
          onSaved={(g) => {
            setModal(null);
            setGoal(g);
          }}
        />
      )}
      {modal?.update && (
        <TargetModal
          goal={goal}
          target={modal.update}
          updateOnly
          onClose={() => setModal(null)}
          onSaved={(g) => {
            setModal(null);
            setGoal(g);
          }}
        />
      )}
      {deleting && (
        <Modal
          open
          danger
          size="xs"
          modalHeading={deleting === 'goal' ? `Delete “${goal.name}”?` : `Delete the target “${deleting.name}”?`}
          primaryButtonText="Delete"
          secondaryButtonText="Cancel"
          onRequestClose={() => setDeleting(null)}
          onRequestSubmit={async () => {
            const what = deleting;
            setDeleting(null);
            if (what === 'goal') {
              try {
                await api.deleteGoal(goal.id);
                onListsChanged?.();
                navigate({ page: 'goals' });
              } catch (e) {
                setNotice(e.message);
              }
            } else {
              run(() => api.deleteTarget(what.id));
            }
          }}
        >
          <p className="granite-type-body-01">
            {deleting === 'goal' ? 'The goal and all its targets will be removed. Linked tasks stay as they are.' : 'Linked tasks stay as they are.'}
          </p>
        </Modal>
      )}
    </div>
  );
}

/** Create or edit a goal. */
function GoalModal({ goal, onClose, onSaved }) {
  const [name, setName] = useState(goal?.name ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [startDate, setStartDate] = useState(goal?.startDate ?? null);
  const [dueDate, setDueDate] = useState(goal?.dueDate ?? null);
  const [isPrivate, setIsPrivate] = useState(goal?.isPrivate ?? false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const input = { name, description, startDate, dueDate, isPrivate };
    try {
      onSaved(goal ? await api.updateGoal(goal.id, input) : await api.createGoal(input));
    } catch (e) {
      setErrors(e.field ? { [e.field]: e.message } : { form: e.message });
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      modalHeading={goal ? 'Edit goal' : 'New goal'}
      primaryButtonText={goal ? 'Save' : 'Create goal'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {errors.form && <InlineNotification kind="error" title="Not saved" subtitle={errors.form} lowContrast hideCloseButton />}
        <TextInput
          id="goal-name"
          labelText="Name"
          placeholder="For example Launch 8 client campaigns"
          value={name}
          data-modal-primary-focus
          maxLength={120}
          invalid={!!errors.name}
          invalidText={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextArea id="goal-description" labelText="Description (optional)" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="granite-two-cols">
          <DateField id="goal-start" label="Start date" value={startDate} onChange={setStartDate} />
          <DateField id="goal-due" label="Due date" value={dueDate} onChange={setDueDate} />
        </div>
        {(errors.startDate || errors.dueDate) && <p className="granite-error-text">{errors.startDate || errors.dueDate}</p>}
        <Checkbox
          id="goal-private"
          labelText="Private (only the owner can see it)"
          checked={isPrivate}
          onChange={(_, { checked }) => setIsPrivate(checked)}
        />
      </Stack>
    </Modal>
  );
}

/** Add or edit a target; with updateOnly, just change its current value or linked tasks. */
function TargetModal({ goal, target, updateOnly, onClose, onSaved }) {
  const [name, setName] = useState(target?.name ?? '');
  const [kind, setKind] = useState(target?.kind ?? 'number');
  const [startValue, setStartValue] = useState(target?.startValue ?? 0);
  const [targetValue, setTargetValue] = useState(target?.targetValue ?? '');
  const [currentValue, setCurrentValue] = useState(target?.currentValue ?? 0);
  const [unit, setUnit] = useState(target?.unit ?? '');
  const [currency, setCurrency] = useState(target?.currency ?? 'USD');
  const [taskIds, setTaskIds] = useState(target?.tasks?.map((k) => k.id) ?? []);
  const [choices, setChoices] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (kind !== 'tasks') return;
    api
      .goalTaskChoices('', taskIds)
      .then(setChoices)
      .catch((e) => setErrors({ form: e.message }));
    // Only load once per kind change; the selected ids are included on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const values = { startValue, targetValue, currentValue, unit, currency, taskIds };
    try {
      let g;
      if (!target) g = await api.addTarget(goal.id, { name, kind, ...values });
      else if (updateOnly) {
        const patch = kind === 'tasks' ? { taskIds } : { currentValue };
        g = await api.updateTarget(target.id, patch);
      } else g = await api.updateTarget(target.id, { name, ...values });
      onSaved(g);
    } catch (e) {
      setErrors(e.field ? { [e.field]: e.message } : { form: e.message });
      setBusy(false);
    }
  };

  const numeric = kind === 'number' || kind === 'currency';
  const num = (id, label, value, set, field) => (
    <NumberInput
      id={id}
      label={label}
      value={value}
      allowEmpty
      hideSteppers
      invalid={!!errors[field]}
      invalidText={errors[field]}
      onChange={(_, { value: v }) => set(v)}
    />
  );

  return (
    <Modal
      open
      size="sm"
      modalHeading={updateOnly ? `Update “${target.name}”` : target ? 'Edit target' : 'Add target'}
      modalLabel={goal.name}
      primaryButtonText={target ? 'Save' : 'Add target'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Layer>
        <Stack gap={6}>
          {errors.form && <InlineNotification kind="error" title="Not saved" subtitle={errors.form} lowContrast hideCloseButton />}
          {!updateOnly && (
            <TextInput
              id="target-name"
              labelText="Name"
              placeholder="For example Publish 24 blog posts"
              value={name}
              data-modal-primary-focus
              maxLength={120}
              invalid={!!errors.name}
              invalidText={errors.name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
          {!target && (
            <Select id="target-kind" labelText="Measured by" value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(KINDS).map(([k, label]) => (
                <SelectItem key={k} value={k} text={label} />
              ))}
            </Select>
          )}
          {numeric && !updateOnly && (
            <div className="granite-two-cols">
              {num('target-start', 'Starting value', startValue, setStartValue, 'startValue')}
              {num('target-target', 'Target value', targetValue, setTargetValue, 'targetValue')}
            </div>
          )}
          {numeric && num('target-current', 'Current value', currentValue, setCurrentValue, 'currentValue')}
          {kind === 'number' && !updateOnly && (
            <TextInput id="target-unit" labelText="Unit (optional)" placeholder="For example posts" maxLength={20} value={unit} onChange={(e) => setUnit(e.target.value)} />
          )}
          {kind === 'currency' && !updateOnly && (
            <TextInput
              id="target-currency"
              labelText="Currency"
              helperText="3-letter code, like USD or EUR"
              maxLength={3}
              value={currency}
              invalid={!!errors.currency}
              invalidText={errors.currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            />
          )}
          {kind === 'true_false' && (
            <Checkbox id="target-done" labelText="Done" checked={currentValue >= 1} onChange={(_, { checked }) => setCurrentValue(checked ? 1 : 0)} />
          )}
          {kind === 'tasks' && (
            <FilterableMultiSelect
              id="target-tasks"
              titleText="Tasks"
              placeholder="Search tasks"
              helperText="The target is reached when every linked task is done."
              items={choices}
              itemToString={(t) => (t ? `${t.title} · ${t.projectName}` : '')}
              selectedItems={choices.filter((t) => taskIds.includes(t.id))}
              onChange={({ selectedItems }) => setTaskIds(selectedItems.map((t) => t.id))}
              selectionFeedback="top-after-reopen"
              autoAlign
            />
          )}
        </Stack>
      </Layer>
    </Modal>
  );
}
