// Small pieces shared by the list view, the board and the task page.
import { Tag } from '@carbon/react';
import { Attachment, Chat, CheckboxChecked, Locked, Renew, TreeViewAlt } from '@carbon/icons-react';
import { initialsOf } from '../shell/Initials.jsx';
import { isOverdue, priorityOf, shortDate } from './format.js';

/** Coloured square + status name, like the legend in the dashboard mockup. */
export function StatusLabel({ status, count }) {
  if (!status) return null;
  return (
    <span className="granite-status">
      <span className="granite-status__swatch" style={{ background: status.color }} aria-hidden="true" />
      <span className="granite-status__name">{status.name}</span>
      {count !== undefined && <span className="granite-status__count">{count}</span>}
    </span>
  );
}

export function PriorityTag({ value, size = 'sm' }) {
  const p = priorityOf(value);
  if (!p) return null;
  return (
    <Tag size={size} type={p.tag} className="granite-tag-tight">
      {p.label}
    </Tag>
  );
}

export function DueDate({ task, statuses }) {
  if (!task.dueDate) return null;
  const late = isOverdue(task, statuses);
  return (
    <span className={late ? 'granite-due granite-due--late' : 'granite-due'} title={late ? 'Overdue' : undefined}>
      {shortDate(task.dueDate)}
    </span>
  );
}

/** Up to three initials bubbles, then "+n". */
export function Assignees({ people, max = 3 }) {
  if (!people?.length) return null;
  const shown = people.slice(0, max);
  return (
    <span className="granite-avatars" title={people.map((p) => p.displayName).join(', ')}>
      {shown.map((p) => (
        <span key={p.id} className="granite-initials granite-initials--sm" aria-hidden="true">
          {initialsOf(p.displayName)}
        </span>
      ))}
      {people.length > max && <span className="granite-avatars__more">+{people.length - max}</span>}
      <span className="cds--visually-hidden">Assigned to {people.map((p) => p.displayName).join(', ')}</span>
    </span>
  );
}

export function TaskTags({ tags }) {
  if (!tags?.length) return null;
  return (
    <span className="granite-tags">
      {tags.map((t) => (
        <Tag key={t.id} size="sm" type="cool-gray" className="granite-tag-tight">
          {t.name}
        </Tag>
      ))}
    </span>
  );
}

/** Subtasks, checklist progress, comments and files, as small icon counts. */
export function TaskMeta({ task }) {
  const bits = [];
  if (task.subtaskCount) bits.push([TreeViewAlt, task.subtaskCount, `${task.subtaskCount} subtasks`]);
  if (task.checklist?.total) {
    bits.push([CheckboxChecked, `${task.checklist.done}/${task.checklist.total}`, `Checklist ${task.checklist.done} of ${task.checklist.total} done`]);
  }
  if (task.commentCount) bits.push([Chat, task.commentCount, `${task.commentCount} comments`]);
  if (task.attachmentCount) bits.push([Attachment, task.attachmentCount, `${task.attachmentCount} files`]);
  if (task.waitingOn) bits.push([Locked, task.waitingOn, `Waiting on ${task.waitingOn} ${task.waitingOn === 1 ? 'task' : 'tasks'}`]);
  if (task.repeats) bits.push([Renew, '', 'Repeats']);
  if (!bits.length) return null;
  return (
    <span className="granite-meta">
      {bits.map(([Icon, n, label]) => (
        <span key={label} className="granite-meta__item" title={label}>
          <Icon size={14} aria-hidden="true" />
          <span aria-hidden="true">{n}</span>
          <span className="cds--visually-hidden">{label}</span>
        </span>
      ))}
    </span>
  );
}
