// Inbox (step 3, part 4): notifications, replies, assigned comments,
// My Tasks and reminders, plus the timed checks that create due-date,
// overdue and reminder notifications.
import { randomUUID } from 'node:crypto';
import { AuthError } from './auth.js';
import { getTaskRow, notFound, spaceAccess } from './work.js';
import { visibleSpaces } from './workspace.js';
import { addDays, localToday } from './recurrence.js';
import { runTimesheetReminders } from './timesheets.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const NAME = (u, p) => `COALESCE(${p}.display_name, ${u}.username)`;

function visibleSpaceIds(db, userId) {
  return visibleSpaces(db, userId).map((s) => s.id);
}
const marks = (list) => (list.length ? list.map(() => '?').join(',') : "''");

// ===========================================================================
// Notifications
// ===========================================================================
/** filter: 'new' (not cleared), 'unread' or 'cleared'. */
export function listNotifications(db, userId, { filter = 'new' } = {}) {
  const where = {
    new: 'n.cleared_at IS NULL',
    unread: 'n.cleared_at IS NULL AND n.read_at IS NULL',
    cleared: 'n.cleared_at IS NOT NULL'
  }[filter] ?? 'n.cleared_at IS NULL';
  return db
    .prepare(
      `SELECT n.id, n.type, n.title, n.body, n.entity_type AS entityType, n.entity_id AS entityId,
              n.read_at AS readAt, n.cleared_at AS clearedAt, n.created_at AS createdAt,
              ${NAME('a', 'ap')} AS actor, t.project_id AS projectId, pr.name AS projectName
         FROM notifications n
         LEFT JOIN users a ON a.id = n.actor_id LEFT JOIN user_profiles ap ON ap.user_id = n.actor_id
         LEFT JOIN tasks t ON n.entity_type = 'task' AND t.id = n.entity_id
         LEFT JOIN projects pr ON pr.id = t.project_id
        WHERE n.user_id = ? AND ${where}
        ORDER BY n.created_at DESC LIMIT 200`
    )
    .all(userId);
}

function ownNotification(db, userId, id) {
  const n = db.prepare('SELECT id FROM notifications WHERE id = ? AND user_id = ?').get(id, userId);
  if (!n) throw notFound('notification');
}

/** patch: { read: bool } or { cleared: bool }. */
export function updateNotification(db, userId, id, patch = {}) {
  ownNotification(db, userId, id);
  if ('read' in patch) db.prepare(`UPDATE notifications SET read_at = CASE WHEN ? THEN ${NOW} END WHERE id = ?`).run(patch.read ? 1 : 0, id);
  if ('cleared' in patch) {
    db.prepare(`UPDATE notifications SET cleared_at = CASE WHEN ? THEN ${NOW} END, read_at = COALESCE(read_at, ${NOW}) WHERE id = ?`).run(
      patch.cleared ? 1 : 0,
      id
    );
  }
  return true;
}

/** action: 'read' (mark every new one read) or 'clear' (clear every read one). */
export function bulkNotifications(db, userId, action) {
  if (action === 'read') db.prepare(`UPDATE notifications SET read_at = ${NOW} WHERE user_id = ? AND read_at IS NULL`).run(userId);
  else if (action === 'clear') {
    db.prepare(`UPDATE notifications SET cleared_at = ${NOW}, read_at = COALESCE(read_at, ${NOW}) WHERE user_id = ? AND cleared_at IS NULL`).run(userId);
  } else throw new AuthError('Unknown action.');
  return true;
}

/** Badge counts for the sidebar. */
export function inboxCounts(db, userId) {
  return {
    inbox: db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL AND cleared_at IS NULL').get(userId).n,
    assignedComments: db
      .prepare(
        `SELECT COUNT(*) AS n FROM mentions m JOIN task_comments c ON c.id = m.comment_id
          WHERE m.user_id = ? AND m.resolved_at IS NULL`
      )
      .get(userId).n
  };
}

// ===========================================================================
// Replies and assigned comments
// ===========================================================================
/**
 * Comments by other people on tasks you take part in (you created the task,
 * are assigned, or commented on it), newest first.
 */
export function listReplies(db, userId) {
  const spaces = visibleSpaceIds(db, userId);
  return db
    .prepare(
      `SELECT c.id, c.body, c.created_at AS createdAt, ${NAME('u', 'up')} AS author,
              t.id AS taskId, t.title AS taskTitle, t.project_id AS projectId, p.name AS projectName
         FROM task_comments c JOIN tasks t ON t.id = c.task_id JOIN projects p ON p.id = t.project_id
         LEFT JOIN users u ON u.id = c.user_id LEFT JOIN user_profiles up ON up.user_id = c.user_id
        WHERE c.user_id IS NOT ? AND t.archived_at IS NULL AND p.space_id IN (${marks(spaces)})
          AND (t.created_by = ?
               OR EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = ?)
               OR EXISTS (SELECT 1 FROM task_comments mine WHERE mine.task_id = t.id AND mine.user_id = ? AND mine.created_at < c.created_at))
        ORDER BY c.created_at DESC LIMIT 100`
    )
    .all(userId, ...spaces, userId, userId, userId);
}

/** Comments that @mention you: open ones first, or with done: true, finished ones. */
export function listAssignedComments(db, userId, { done = false } = {}) {
  return db
    .prepare(
      `SELECT m.id, m.resolved_at AS resolvedAt, c.id AS commentId, c.body, c.created_at AS createdAt,
              ${NAME('u', 'up')} AS author, t.id AS taskId, t.title AS taskTitle, t.project_id AS projectId,
              p.name AS projectName
         FROM mentions m JOIN task_comments c ON c.id = m.comment_id
         JOIN tasks t ON t.id = c.task_id JOIN projects p ON p.id = t.project_id
         LEFT JOIN users u ON u.id = c.user_id LEFT JOIN user_profiles up ON up.user_id = c.user_id
        WHERE m.user_id = ? AND m.resolved_at IS ${done ? 'NOT ' : ''}NULL AND t.archived_at IS NULL
        ORDER BY c.created_at DESC LIMIT 200`
    )
    .all(userId);
}

export function resolveMention(db, userId, mentionId, resolved = true) {
  const m = db.prepare('SELECT id FROM mentions WHERE id = ? AND user_id = ?').get(mentionId, userId);
  if (!m) throw notFound('comment');
  db.prepare(`UPDATE mentions SET resolved_at = CASE WHEN ? THEN ${NOW} END WHERE id = ?`).run(resolved ? 1 : 0, mentionId);
  return true;
}

// ===========================================================================
// My Tasks
// ===========================================================================
/** Open tasks assigned to you (and ones you finished in the last 7 days). */
export function myTasks(db, userId) {
  const spaces = visibleSpaceIds(db, userId);
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const tasks = db
    .prepare(
      `SELECT t.id, t.title, t.priority, t.start_date AS startDate, t.due_date AS dueDate, t.completed_at AS completedAt,
              t.parent_task_id AS parentTaskId, t.project_id AS projectId, p.name AS projectName, sp.name AS spaceName,
              s.id AS statusId, s.name AS statusName, s.color AS statusColor, s.category AS statusCategory
         FROM task_assignees a JOIN tasks t ON t.id = a.task_id JOIN projects p ON p.id = t.project_id
         JOIN spaces sp ON sp.id = p.space_id JOIN statuses s ON s.id = t.status_id
        WHERE a.user_id = ? AND t.archived_at IS NULL AND p.archived_at IS NULL AND p.space_id IN (${marks(spaces)})
          AND (s.category NOT IN ('done', 'closed') OR t.completed_at >= ?)
        ORDER BY COALESCE(t.due_date, '9999-12-31'), COALESCE(t.priority, 9), t.title COLLATE NOCASE`
    )
    .all(userId, ...spaces, since);
  return { today: localToday(), tasks, reminders: listReminders(db, userId) };
}

// ===========================================================================
// Reminders
// ===========================================================================
export function listReminders(db, userId) {
  return db
    .prepare(
      `SELECT r.id, r.title, r.note, r.remind_at AS remindAt, r.done_at AS doneAt, r.notified_at AS notifiedAt,
              r.task_id AS taskId, t.title AS taskTitle, t.project_id AS projectId
         FROM reminders r LEFT JOIN tasks t ON t.id = r.task_id
        WHERE r.user_id = ? AND r.done_at IS NULL ORDER BY r.remind_at`
    )
    .all(userId);
}

function cleanReminder(db, userId, input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) throw new AuthError('Enter what to remind you about.', 'title');
  if (title.length > 200) throw new AuthError('Keep it under 200 characters.', 'title');
  const at = typeof input.remindAt === 'string' ? Date.parse(input.remindAt) : NaN;
  if (Number.isNaN(at)) throw new AuthError('Pick a date and time.', 'remindAt');
  let taskId = null;
  if (input.taskId) {
    const task = getTaskRow(db, input.taskId);
    spaceAccess(db, userId, task.spaceId);
    taskId = task.id;
  }
  const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim().slice(0, 1000) : null;
  return { title, remindAt: new Date(at).toISOString(), taskId, note };
}

/** input: { title, remindAt (ISO date-time), taskId?, note? } */
export function createReminder(db, userId, input = {}) {
  const r = cleanReminder(db, userId, input);
  const id = randomUUID();
  db.prepare('INSERT INTO reminders (id, user_id, created_by, task_id, title, note, remind_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id, userId, userId, r.taskId, r.title, r.note, r.remindAt
  );
  return listReminders(db, userId);
}

function ownReminder(db, userId, id) {
  const r = db.prepare('SELECT * FROM reminders WHERE id = ? AND user_id = ?').get(id, userId);
  if (!r) throw notFound('reminder');
  return r;
}

/** patch: { done: true } or new { title, remindAt, note }. */
export function updateReminder(db, userId, id, patch = {}) {
  const r = ownReminder(db, userId, id);
  if (patch.done) db.prepare(`UPDATE reminders SET done_at = ${NOW} WHERE id = ?`).run(id);
  else {
    const next = cleanReminder(db, userId, { title: r.title, remindAt: r.remind_at, note: r.note, taskId: r.task_id, ...patch });
    db.prepare('UPDATE reminders SET title = ?, note = ?, remind_at = ?, notified_at = NULL WHERE id = ?').run(next.title, next.note, next.remindAt, id);
  }
  return listReminders(db, userId);
}

export function deleteReminder(db, userId, id) {
  ownReminder(db, userId, id);
  db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
  return listReminders(db, userId);
}

// ===========================================================================
// Timed checks (run every minute by the main process)
// ===========================================================================
function addNotification(db, userId, type, entityType, entityId, title, body) {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, entity_type, entity_id, title, body) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`
  ).run(id, userId, type, entityType, entityId, title, body ?? null);
  return { id, userId, type, entityType, entityId, title, body: body ?? null };
}

/**
 * Creates reminder notifications that are due, and once a day per task the
 * "due today" and "overdue" notifications for assignees. Returns what it
 * created so the main process can show Windows notifications.
 */
export function runDueChecks(db, now = new Date()) {
  const created = [];
  const iso = now.toISOString();
  db.transaction(() => {
    created.push(...runTimesheetReminders(db, now));
    for (const r of db.prepare('SELECT * FROM reminders WHERE done_at IS NULL AND notified_at IS NULL AND remind_at <= ?').all(iso)) {
      created.push(addNotification(db, r.user_id, 'reminder', r.task_id ? 'task' : 'reminder', r.task_id ?? r.id, r.title, r.note));
      db.prepare('UPDATE reminders SET notified_at = ? WHERE id = ?').run(iso, r.id);
    }

    const today = localToday(now);
    const key = 'inbox.due_checked_on';
    const last = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value;
    if (last === today) return;
    const open = db.prepare(
      `SELECT t.id, t.title, t.due_date AS dueDate, a.user_id AS userId
         FROM tasks t JOIN task_assignees a ON a.task_id = t.id JOIN statuses s ON s.id = t.status_id
         JOIN projects p ON p.id = t.project_id
        WHERE t.archived_at IS NULL AND p.archived_at IS NULL AND s.category NOT IN ('done', 'closed')
          AND t.due_date IS NOT NULL AND t.due_date <= ?`
    );
    const already = db.prepare(
      `SELECT 1 FROM notifications WHERE user_id = ? AND type = ? AND entity_type = 'task' AND entity_id = ? AND created_at >= ?`
    );
    const since = new Date(now.getTime() - 20 * 3600 * 1000).toISOString();
    for (const t of open.all(addDays(today, 1))) {
      const type = t.dueDate < today ? 'overdue' : 'due_soon';
      if (already.get(t.userId, type, t.id, since)) continue;
      const title =
        type === 'overdue' ? `${t.title} is overdue` : t.dueDate === today ? `${t.title} is due today` : `${t.title} is due tomorrow`;
      created.push(addNotification(db, t.userId, type, 'task', t.id, title, null));
    }
    db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, today);
  })();
  return created;
}
