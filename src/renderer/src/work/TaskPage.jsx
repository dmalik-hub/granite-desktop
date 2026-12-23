import { useCallback, useEffect, useState } from 'react';
import { Breadcrumb, BreadcrumbItem, Button, DismissibleTag, IconButton, InlineNotification, Layer, Link, Tag, MultiSelect, OverflowMenu, OverflowMenuItem, Select, SelectItem, SkeletonText, Stack, TextArea, TextInput, Tile, Grid, Column } from '@carbon/react';
import { Add, Edit, Renew } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import { PRIORITIES, formatDuration, isOverdue, shortDate, timeAgo } from './format.js';
import { Assignees, StatusLabel } from './TaskBits.jsx';
import Checklists from './Checklists.jsx';
import Attachments from './Attachments.jsx';
import Comments from './Comments.jsx';
import DateField from './DateField.jsx';
import Dependencies from './Dependencies.jsx';
import TimeTracking from './TimeTracking.jsx';
import { RepeatModal, describeRepeat } from './Repeat.jsx';
import { FieldEditor } from './FieldValue.jsx';
import { ReminderModal } from '../pages/MyTasksPage.jsx';
import { api } from '../api.js';
import HelpLink from '../manual/HelpLink.jsx';

const ACTIONS = {
  created: 'created this task',
  updated: 'updated the task',
  status_changed: 'changed the status',
  commented: 'commented',
  attached: 'attached a file',
  attachment_removed: 'removed a file',
  dependency_added: 'added a dependency',
  dependency_removed: 'removed a dependency',
  field_changed: 'changed a custom field',
  recurrence_set: 'set the task to repeat',
  recurrence_removed: 'stopped the task repeating',
  recurrence_ended: 'finished the repeat series',
  recurred: 'scheduled the next repeat',
  saved_as_template: 'saved the task as a template',
  time_tracked: 'logged time'
};

/** Everything about one task: details, subtasks, checklists, files and comments. */
export default function TaskPage({ route, navigate, dialogs, version, user }) {
  const [task, setTask] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);
  const [reminded, setReminded] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(
    () =>
      api
        .task(route.id)
        .then((t) => {
          setTask(t);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [route.id]
  );
  useEffect(() => {
    load();
  }, [load, version]);

  /** Runs a change; shows a notification if it fails and reloads either way. */
  const run = useCallback(
    async (fn) => {
      try {
        const result = await fn();
        setNotice(null);
        return result;
      } catch (e) {
        setNotice(e.message);
        return undefined;
      } finally {
        load();
      }
    },
    [load]
  );
  const update = (patch) => run(() => api.updateTask(task.id, patch));

  if (!task) {
    return error ? (
      <InlineNotification kind="error" title="Could not open this task" subtitle={error} hideCloseButton />
    ) : (
      <SkeletonText heading width="40%" />
    );
  }

  const editable = task.canEdit;
  const status = task.options.statuses.find((s) => s.id === task.statusId);

  return (
    <div className="granite-page granite-task">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'space', id: task.space.id })}>{task.space.name}</CrumbLink>
        {task.folder && <CrumbLink onClick={() => navigate({ page: 'folder', id: task.folder.id })}>{task.folder.name}</CrumbLink>}
        <CrumbLink onClick={() => navigate({ page: 'project', id: task.projectId })}>{task.projectName}</CrumbLink>
        {task.parentTaskId && (
          <CrumbLink onClick={() => navigate({ page: 'task', id: task.parentTaskId, projectId: task.projectId })}>
            {task.parentTitle}
          </CrumbLink>
        )}
        <BreadcrumbItem isCurrentPage>{task.title}</BreadcrumbItem>
      </Breadcrumb>

      <TitleRow
        task={task}
        editable={editable}
        onSave={(title) => update({ title })}
        dialogs={dialogs}
        canCreate={user.permissions.includes('tasks.create')}
        onRepeat={() => setRepeatOpen(true)}
        onRemind={() => setRemindOpen(true)}
        navigate={navigate}
      />

      <p className="granite-type-body-compact-01 granite-muted granite-task__sub">
        {task.parentTaskId ? 'Subtask' : 'Task'} in {task.projectName} · created by {task.createdByName ?? 'someone'}{' '}
        {timeAgo(task.createdAt)}
        {!editable && ' · View only'}
        {task.client && (
          <>
            {' · Client: '}
            <Link
              href="#"
              inline
              onClick={(e) => {
                e.preventDefault();
                navigate({ page: 'client', id: task.client.id });
              }}
            >
              {task.client.name}
            </Link>
          </>
        )}
      </p>

      {notice && (
        <InlineNotification kind="error" title="That change was not saved" subtitle={notice} lowContrast onClose={() => setNotice(null)} />
      )}
      {reminded && (
        <InlineNotification kind="success" title="Reminder set" subtitle={reminded} lowContrast onClose={() => setReminded(null)} />
      )}

      <Grid withRowGap className="granite-task__layout">
        <Column sm={4} md={8} lg={11} className="granite-task__main">
          <Description task={task} editable={editable} onSave={(description) => update({ description })} />

          {!task.parentTaskId && (
            <Subtasks task={task} editable={editable && user.permissions.includes('tasks.create')} run={run} navigate={navigate} />
          )}

          <Dependencies task={task} editable={editable} run={run} navigate={navigate} />
          <Checklists task={task} editable={editable} run={run} />
          <Attachments task={task} editable={editable} run={run} />
          <Comments task={task} user={user} run={run} />

          <section className="granite-section" aria-label="Activity">
            <h2 className="granite-section__title">Activity</h2>
            <ul className="granite-activity">
              {task.activity.map((a) => (
                <li key={a.id}>
                  <strong>{a.who ?? 'Someone'}</strong>{' '}
                  {a.action === 'status_changed' && a.details?.name ? `moved this to ${a.details.name}` : ACTIONS[a.action] ?? a.action.replace(/_/g, ' ')}
                  {a.action === 'attached' && a.details?.fileName ? `: ${a.details.fileName}` : ''}
                  {a.action === 'time_tracked' && a.details?.seconds ? `: ${formatDuration(a.details.seconds)}` : ''}
                  <span className="granite-muted"> · {timeAgo(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          </section>
        </Column>

        <Column sm={4} md={8} lg={5} className="granite-task__aside">
        <Tile className="granite-task__side">
          <h2 className="granite-section__title">Details</h2>
          <Layer>
          <Stack gap={6}>
            <Select
              id="task-status"
              labelText="Status"
              value={task.statusId}
              disabled={!editable}
              onChange={(e) => update({ statusId: e.target.value })}
            >
              {task.options.statuses.map((s) => (
                <SelectItem key={s.id} value={s.id} text={s.name} />
              ))}
            </Select>
            <div className="granite-task__status-preview">
              <StatusLabel status={status} />
            </div>

            <Select
              id="task-priority"
              labelText="Priority"
              value={task.priority ?? ''}
              disabled={!editable}
              onChange={(e) => update({ priority: e.target.value ? Number(e.target.value) : null })}
            >
              <SelectItem value="" text="No priority" />
              {PRIORITIES.map((p) => (
                <SelectItem key={p.value} value={p.value} text={p.label} />
              ))}
            </Select>

            <DateField id="task-start" label="Start date" value={task.startDate} disabled={!editable} onChange={(v) => update({ startDate: v })} />
            <DateField id="task-due" label="Due date" value={task.dueDate} disabled={!editable} onChange={(v) => update({ dueDate: v })} />
            {isOverdue(task, task.options.statuses) && (
              <Tag type="red" size="md" className="granite-tag-tight granite-task__overdue">
                Overdue
              </Tag>
            )}

            <MultiSelect
              id="task-assignees"
              titleText="Assignees"
              label={task.assignees.length ? `${task.assignees.length} assigned` : 'Choose people'}
              items={task.options.users}
              itemToString={(u) => u?.displayName ?? ''}
              selectedItems={task.options.users.filter((u) => task.assignees.some((a) => a.id === u.id))}
              onChange={({ selectedItems }) => update({ assigneeIds: selectedItems.map((u) => u.id) })}
              disabled={!editable}
              selectionFeedback="fixed"
            />
            <Assignees people={task.assignees} max={8} />

            <TagsField task={task} editable={editable} onChange={(tags) => update({ tags })} />

            {!task.parentTaskId && (
              <div className="granite-repeat">
                <span className="cds--label">Repeat</span>
                {task.recurrence ? (
                  <p className="granite-type-body-compact-01 granite-repeat__summary">
                    <Renew size={16} aria-hidden="true" /> {describeRepeat(task.recurrence)}
                  </p>
                ) : (
                  <p className="granite-type-body-compact-01 granite-muted">Does not repeat</p>
                )}
                {editable && (
                  <div className="granite-inline-actions">
                    <Button kind="ghost" size="sm" onClick={() => setRepeatOpen(true)}>
                      {task.recurrence ? 'Change' : 'Set up repeat'}
                    </Button>
                    {task.recurrence && (
                      <Button kind="ghost" size="sm" onClick={() => run(() => api.setRecurrence(task.id, null))}>
                        Stop repeating
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </Stack>
          </Layer>
        </Tile>

        <Tile className="granite-task__side granite-task__fields">
          <h2 className="granite-section__title">Time</h2>
          <Layer>
            <TimeTracking task={task} user={user} editable={editable} run={run} onChanged={load} navigate={navigate} />
          </Layer>
        </Tile>

        {task.fields.length > 0 && (
          <Tile className="granite-task__side granite-task__fields">
            <h2 className="granite-section__title">Custom fields</h2>
            <Layer>
              <Stack gap={6}>
                {task.fields.map((f) => (
                  <FieldEditor
                    key={f.id}
                    field={f}
                    value={f.value}
                    users={task.options.users}
                    disabled={!editable}
                    error={fieldErrors[f.id]}
                    onSave={async (value) => {
                      try {
                        await api.setFieldValue(task.id, f.id, value);
                        setFieldErrors((e) => ({ ...e, [f.id]: undefined }));
                      } catch (e) {
                        setFieldErrors((all) => ({ ...all, [f.id]: e.message }));
                      }
                      load();
                    }}
                  />
                ))}
              </Stack>
            </Layer>
          </Tile>
        )}
        </Column>
      </Grid>
      {remindOpen && (
        <ReminderModal
          task={task}
          onClose={() => setRemindOpen(false)}
          onSaved={() => {
            setRemindOpen(false);
            setReminded('You will get a notification at that time. Reminders are listed on My Tasks.');
          }}
        />
      )}
      {repeatOpen && (
        <RepeatModal
          task={task}
          onClose={() => setRepeatOpen(false)}
          onSaved={() => {
            setRepeatOpen(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function TitleRow({ task, editable, onSave, dialogs, canCreate, onRepeat, onRemind, navigate }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(task.title);
  useEffect(() => setValue(task.title), [task.title]);

  const save = async () => {
    if (value.trim() && value !== task.title) await onSave(value);
    setEditing(false);
  };

  return (
    <div className="granite-work__head">
      {editing ? (
        <div className="granite-task__title-edit">
          <TextInput
            id="task-title"
            labelText="Task name"
            hideLabel
            size="lg"
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
              if (e.key === 'Escape') {
                setValue(task.title);
                setEditing(false);
              }
            }}
          />
          <Button size="md" onClick={save}>
            Save
          </Button>
          <Button size="md" kind="ghost" onClick={() => { setValue(task.title); setEditing(false); }}>
            Cancel
          </Button>
        </div>
      ) : (
        <h1 className="granite-page__title granite-task__title">
          {task.title}
          {editable && (
            <IconButton kind="ghost" size="sm" label="Rename task" align="bottom" onClick={() => setEditing(true)}>
              <Edit />
            </IconButton>
          )}
        </h1>
      )}
      <HelpLink topic="task-details" navigate={navigate} />
      <OverflowMenu aria-label="Task actions" iconDescription="Task actions" flipped size="lg">
          <OverflowMenuItem itemText="Remind me…" onClick={onRemind} />
          {editable && !task.parentTaskId && canCreate && (
            <OverflowMenuItem itemText="Add subtask" onClick={() => dialogs.open({ kind: 'create-task', parentTaskId: task.id })} />
          )}
          {editable && !task.parentTaskId && <OverflowMenuItem itemText={task.recurrence ? 'Change repeat…' : 'Repeat…'} onClick={onRepeat} />}
          {editable && task.canSaveTemplate && (
            <OverflowMenuItem
              itemText="Save as template…"
              onClick={() => dialogs.open({ kind: 'save-template', type: 'task', id: task.id, name: task.title })}
            />
          )}
          {editable && (
            <OverflowMenuItem
              itemText="Delete task"
              isDelete
              hasDivider
              onClick={() => dialogs.open({ kind: 'delete', type: 'task', id: task.id, name: task.title, projectId: task.projectId, parentTaskId: task.parentTaskId })}
            />
          )}
        </OverflowMenu>
    </div>
  );
}

function Description({ task, editable, onSave }) {
  const [value, setValue] = useState(task.description ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(task.description ?? ''), [task.description]);
  const dirty = value !== (task.description ?? '');

  return (
    <section className="granite-section" aria-label="Description">
      <TextArea
        id="task-description"
        labelText="Description"
        placeholder={editable ? 'Add details, links and notes' : 'No description'}
        rows={5}
        value={value}
        readOnly={!editable}
        onChange={(e) => setValue(e.target.value)}
      />
      {dirty && (
        <div className="granite-inline-actions">
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onSave(value);
              setBusy(false);
            }}
          >
            Save description
          </Button>
          <Button size="sm" kind="ghost" onClick={() => setValue(task.description ?? '')}>
            Cancel
          </Button>
        </div>
      )}
    </section>
  );
}

function TagsField({ task, editable, onChange }) {
  const [value, setValue] = useState('');
  const names = task.tags.map((t) => t.name);
  const unused = task.options.tags.filter((t) => !names.includes(t.name));

  const add = (name) => {
    const clean = name.trim();
    if (!clean || names.some((n) => n.toLowerCase() === clean.toLowerCase())) return;
    onChange([...names, clean]);
    setValue('');
  };

  return (
    <div>
      <TextInput
        id="task-tag"
        labelText="Tags"
        placeholder={editable ? 'Type a tag and press Enter' : ''}
        value={value}
        disabled={!editable}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add(value);
        }}
        helperText={editable && unused.length ? `In this space: ${unused.slice(0, 6).map((t) => t.name).join(', ')}` : undefined}
      />
      <div className="granite-tags granite-tags--field">
        {task.tags.map((t) =>
          editable ? (
            <DismissibleTag
              key={t.id}
              size="md"
              type="cool-gray"
              text={t.name}
              dismissTooltipLabel={`Remove ${t.name}`}
              onClose={() => onChange(names.filter((n) => n !== t.name))}
            />
          ) : null
        )}
      </div>
    </div>
  );
}

function Subtasks({ task, editable, run, navigate }) {
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const statuses = task.options.statuses;

  const add = async () => {
    if (!title.trim()) return;
    await run(() => api.createTask({ parentTaskId: task.id, title }));
    setTitle('');
  };

  return (
    <section className="granite-section" aria-label="Subtasks">
      <h2 className="granite-section__title">
        Subtasks <span className="granite-muted">{task.subtasks.length || ''}</span>
      </h2>
      {task.subtasks.length > 0 && (
        <ul className="granite-subtasks">
          {task.subtasks.map((s) => {
            const st = statuses.find((x) => x.id === s.statusId);
            return (
              <li key={s.id} className="granite-subtasks__item">
                <span className="granite-status__swatch" style={{ background: st?.color }} title={st?.name} />
                <button type="button" className="granite-link-button" onClick={() => navigate({ page: 'task', id: s.id, projectId: s.projectId })}>
                  {s.title}
                </button>
                <span className="granite-muted granite-subtasks__status">{st?.name}</span>
                <Assignees people={s.assignees} />
                <span className="granite-subtasks__due">{s.dueDate ? shortDate(s.dueDate) : ''}</span>
              </li>
            );
          })}
        </ul>
      )}
      {editable &&
        (adding ? (
          <TextInput
            id="new-subtask"
            labelText="New subtask"
            hideLabel
            size="sm"
            autoFocus
            placeholder="Subtask name, then press Enter"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add();
              if (e.key === 'Escape') setAdding(false);
            }}
            onBlur={() => !title.trim() && setAdding(false)}
          />
        ) : (
          <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => setAdding(true)}>
            Add subtask
          </Button>
        ))}
    </section>
  );
}
