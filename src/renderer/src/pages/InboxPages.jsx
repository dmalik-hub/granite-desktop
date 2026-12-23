// Inbox, Replies and Assigned comments (step 3, part 4).
import { useCallback, useEffect, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  ContentSwitcher,
  IconButton,
  InlineNotification,
  Link,
  SkeletonText,
  Switch,
  Tag,
  Tile
} from '@carbon/react';
import { Chat, Checkmark, Email, EmailNew, TrashCan, Undo, UserFollow } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import Initials from '../shell/Initials.jsx';
import { timeAgo } from '../work/format.js';
import { api } from '../api.js';
import HelpLink from '../manual/HelpLink.jsx';

const TYPE_LABELS = {
  assigned: 'Assigned',
  mentioned: 'Mention',
  comment: 'Comment',
  status_changed: 'Status',
  due_soon: 'Due',
  overdue: 'Overdue',
  reminder: 'Reminder',
  dependency_unblocked: 'Ready',
  automation: 'Automation',
  system: 'Granite'
};
const TYPE_TAGS = { overdue: 'red', due_soon: 'magenta', reminder: 'purple', mentioned: 'blue', assigned: 'teal', automation: 'cool-gray' };

function PageHead({ title, description, navigate, actions, help = 'inbox' }) {
  return (
    <>
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>{title}</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">{title}</h1>
          <p className="granite-type-body-01 granite-muted">{description}</p>
        </div>
        <div className="granite-page__actions">
          {actions}
          <HelpLink topic="inbox" section={help} navigate={navigate} />
        </div>
      </div>
    </>
  );
}

function Empty({ icon: Icon, title, children }) {
  return (
    <Tile className="granite-empty">
      <Icon size={32} className="granite-empty__icon" aria-hidden="true" />
      <h2 className="granite-type-heading-03">{title}</h2>
      <p className="granite-type-body-01">{children}</p>
    </Tile>
  );
}

function TaskLink({ id, projectId, navigate, children }) {
  return (
    <Link
      href="#"
      onClick={(e) => {
        e.preventDefault();
        navigate({ page: 'task', id, projectId });
      }}
    >
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Inbox
// ---------------------------------------------------------------------------
const FILTERS = ['new', 'unread', 'cleared'];

export function InboxPage({ navigate, onCountsChanged, refreshKey }) {
  const [filter, setFilter] = useState('new');
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(
    () =>
      api
        .notifications(filter)
        .then((list) => {
          setItems(list);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [filter]
  );
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    }
    load();
    onCountsChanged();
  };

  const open = (n) => {
    if (!n.readAt) run(() => api.updateNotification(n.id, { read: true }));
    if (n.entityType === 'task' && n.projectId) navigate({ page: 'task', id: n.entityId, projectId: n.projectId });
    if (n.entityType === 'reminder') navigate({ page: 'my-tasks' });
    if (n.entityType === 'timesheet') {
      const [personId, weekStart] = n.entityId.split('|');
      navigate({ page: 'timesheets', personId, weekStart });
    }
  };

  return (
    <div className="granite-page">
      <PageHead
        title="Inbox"
        description="Assignments, mentions, status changes, due dates and reminders for you."
        navigate={navigate}
        actions={
          filter !== 'cleared' &&
          items?.length > 0 && (
            <>
              <Button kind="ghost" renderIcon={Checkmark} onClick={() => run(() => api.bulkNotifications('read'))}>
                Mark all read
              </Button>
              <Button kind="tertiary" renderIcon={TrashCan} onClick={() => run(() => api.bulkNotifications('clear'))}>
                Clear all
              </Button>
            </>
          )
        }
      />
      <ContentSwitcher
        size="md"
        className="granite-switcher"
        selectedIndex={FILTERS.indexOf(filter)}
        onChange={({ index }) => setFilter(FILTERS[index])}
      >
        <Switch name="new" text="New" />
        <Switch name="unread" text="Unread" />
        <Switch name="cleared" text="Cleared" />
      </ContentSwitcher>

      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!items && !error && <SkeletonText paragraph lineCount={4} />}
      {items && !items.length && (
        <Empty icon={Email} title={filter === 'cleared' ? 'Nothing cleared yet' : 'You’re all caught up'}>
          {filter === 'cleared' ? 'Cleared notifications show here so you can bring them back.' : 'New notifications show here.'}
        </Empty>
      )}
      {items?.length > 0 && (
        <ul className="granite-notes" aria-label="Notifications">
          {items.map((n) => (
            <li key={n.id} className={`granite-note${n.readAt ? '' : ' granite-note--unread'}`}>
              <span className="granite-note__dot" aria-hidden="true" />
              <div className="granite-note__main">
                <div className="granite-note__line">
                  <Tag type={TYPE_TAGS[n.type] ?? 'gray'} size="sm" className="granite-tag-tight">
                    {n.entityType === 'timesheet' ? 'Timesheet' : TYPE_LABELS[n.type] ?? n.type}
                  </Tag>
                  <Link
                    href="#"
                    className="granite-note__title"
                    onClick={(e) => {
                      e.preventDefault();
                      open(n);
                    }}
                  >
                    {n.title}
                  </Link>
                  {!n.readAt && <span className="cds--visually-hidden">(unread)</span>}
                </div>
                {n.body && <p className="granite-type-body-compact-01 granite-note__body">{n.body}</p>}
                <p className="granite-type-helper-text-01 granite-muted">
                  {[n.actor, n.projectName, timeAgo(n.createdAt)].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="granite-note__actions">
                {filter === 'cleared' ? (
                  <IconButton kind="ghost" size="sm" label="Move back to inbox" align="left" onClick={() => run(() => api.updateNotification(n.id, { cleared: false }))}>
                    <Undo />
                  </IconButton>
                ) : (
                  <>
                    <IconButton
                      kind="ghost"
                      size="sm"
                      align="left"
                      label={n.readAt ? 'Mark unread' : 'Mark read'}
                      onClick={() => run(() => api.updateNotification(n.id, { read: !n.readAt }))}
                    >
                      {n.readAt ? <EmailNew /> : <Email />}
                    </IconButton>
                    <IconButton kind="ghost" size="sm" align="left" label="Clear" onClick={() => run(() => api.updateNotification(n.id, { cleared: true }))}>
                      <Checkmark />
                    </IconButton>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Replies and assigned comments
// ---------------------------------------------------------------------------
function CommentItem({ c, navigate, children }) {
  return (
    <li className="granite-note">
      <Initials name={c.author ?? '?'} />
      <div className="granite-note__main">
        <p className="granite-type-body-compact-01">
          <strong>{c.author ?? 'Someone'}</strong> on{' '}
          <TaskLink id={c.taskId} projectId={c.projectId} navigate={navigate}>
            {c.taskTitle}
          </TaskLink>
        </p>
        <p className="granite-type-body-01 granite-note__body">{c.body}</p>
        <p className="granite-type-helper-text-01 granite-muted">
          {c.projectName} · {timeAgo(c.createdAt)}
        </p>
      </div>
      {children && <div className="granite-note__actions">{children}</div>}
    </li>
  );
}

export function RepliesPage({ navigate }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.replies().then(setItems).catch((e) => setError(e.message));
  }, []);
  return (
    <div className="granite-page">
      <PageHead help="replies" title="Replies" description="New comments on tasks you created, are assigned to or commented on." navigate={navigate} />
      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast hideCloseButton />}
      {!items && !error && <SkeletonText paragraph lineCount={4} />}
      {items && !items.length && (
        <Empty icon={Chat} title="No replies yet">
          When someone comments on a task you take part in, it shows here.
        </Empty>
      )}
      {items?.length > 0 && (
        <ul className="granite-notes" aria-label="Replies">
          {items.map((c) => (
            <CommentItem key={c.id} c={c} navigate={navigate} />
          ))}
        </ul>
      )}
    </div>
  );
}

export function AssignedCommentsPage({ navigate, onCountsChanged }) {
  const [done, setDone] = useState(false);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => api.assignedComments(done).then(setItems).catch((e) => setError(e.message)), [done]);
  useEffect(() => {
    load();
  }, [load]);
  const resolve = async (c, resolved) => {
    try {
      await api.resolveMention(c.id, resolved);
    } catch (e) {
      setError(e.message);
    }
    load();
    onCountsChanged();
  };
  return (
    <div className="granite-page">
      <PageHead
        help="replies"
        title="Assigned comments"
        description="Comments that @mention you. Mark one done when you have dealt with it."
        navigate={navigate}
      />
      <ContentSwitcher size="md" className="granite-switcher" selectedIndex={done ? 1 : 0} onChange={({ index }) => setDone(index === 1)}>
        <Switch name="open" text="To do" />
        <Switch name="done" text="Done" />
      </ContentSwitcher>
      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!items && !error && <SkeletonText paragraph lineCount={4} />}
      {items && !items.length && (
        <Empty icon={UserFollow} title={done ? 'Nothing done yet' : 'No comments waiting for you'}>
          When someone writes @ and your username in a comment, it shows here.
        </Empty>
      )}
      {items?.length > 0 && (
        <ul className="granite-notes" aria-label="Assigned comments">
          {items.map((c) => (
            <CommentItem key={c.id} c={c} navigate={navigate}>
              {done ? (
                <Button kind="ghost" size="sm" renderIcon={Undo} onClick={() => resolve(c, false)}>
                  Reopen
                </Button>
              ) : (
                <Button kind="tertiary" size="sm" renderIcon={Checkmark} onClick={() => resolve(c, true)}>
                  Done
                </Button>
              )}
            </CommentItem>
          ))}
        </ul>
      )}
    </div>
  );
}
