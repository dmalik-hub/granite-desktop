// Client progress reports: a read-only summary of the work done for a client
// in a period, made to be shared with them. It holds task names, statuses and
// dates only: never people, priorities, comments, descriptions or estimates.
import { AuthError } from './auth.js';
import { PROJECT_CLIENT, clientRow, requireView, visibleMarks } from './clients.js';
import { addDays, isIsoDate, localToday } from './recurrence.js';
import { localDate } from './tracking.js';
import { safeName } from './transfer.js';
import { log, requirePermission } from './work.js';
import { getAccount } from './workspace.js';

const isDone = (category) => category === 'done' || category === 'closed';

function period({ from, to } = {}) {
  if (!isIsoDate(from) || !isIsoDate(to)) throw new AuthError('Choose a start and end date.', 'period');
  if (from > to) throw new AuthError('The start date must be on or before the end date.', 'period');
  return { from, to };
}

/**
 * options: { from, to, projectIds, includeTime }.
 * Projects are the client's, in spaces the user can open; projectIds narrows
 * them (none = all). Tasks done in the period are listed, as are all open ones.
 * Tasks done before or after it only count toward progress.
 */
export function clientReport(db, userId, clientId, options = {}) {
  requireView(db, userId);
  const client = clientRow(db, clientId);
  const { from, to } = period(options);
  const today = localToday();
  const { ids, marks } = visibleMarks(db, userId);
  const allProjects = db
    .prepare(
      `SELECT p.id, p.name, s.name AS spaceName FROM projects p JOIN spaces s ON s.id = p.space_id
        WHERE p.archived_at IS NULL AND ${PROJECT_CLIENT} = ? AND p.space_id IN (${marks})
        ORDER BY s.name COLLATE NOCASE, p.name COLLATE NOCASE`
    )
    .all(clientId, ...ids);
  const wanted = Array.isArray(options.projectIds) && options.projectIds.length ? new Set(options.projectIds) : null;
  const picked = wanted ? allProjects.filter((p) => wanted.has(p.id)) : allProjects;

  const tasksOf = db.prepare(
    `SELECT t.id, t.title, pt.title AS parentTitle, t.due_date AS dueDate, t.completed_at AS completedAt, st.name AS status, st.category
       FROM tasks t JOIN statuses st ON st.id = t.status_id LEFT JOIN tasks pt ON pt.id = t.parent_task_id
      WHERE t.project_id = ? AND t.archived_at IS NULL
      ORDER BY t.sort_order`
  );
  const timeOf = db.prepare(
    `SELECT e.started_at AS startedAt, e.duration_seconds AS seconds
       FROM time_entries e JOIN tasks t ON t.id = e.task_id
      WHERE t.project_id = ? AND e.ended_at IS NOT NULL AND e.started_at >= ? AND e.started_at < ?`
  );
  // Widen by a day each side, then keep entries by their local date.
  const timeRange = [`${addDays(from, -1)}T00:00:00.000Z`, `${addDays(to, 2)}T00:00:00.000Z`];
  const inPeriod = (date) => date !== null && date >= from && date <= to;

  const projects = picked.map((p) => {
    const tasks = tasksOf.all(p.id).map((t) => ({ ...t, completedOn: t.completedAt ? localDate(t.completedAt) : null }));
    const done = tasks.filter((t) => isDone(t.category));
    const open = tasks.filter((t) => !isDone(t.category));
    const byDue = (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999');
    const row = (t) => ({
      id: t.id,
      title: t.title,
      parentTitle: t.parentTitle,
      status: t.status,
      dueDate: t.dueDate,
      completedOn: isDone(t.category) ? t.completedOn : null,
      pastDue: !isDone(t.category) && !!t.dueDate && t.dueDate < today
    });
    return {
      id: p.id,
      name: p.name,
      done: done.length,
      inProgress: open.filter((t) => t.category === 'in_progress').length,
      toDo: open.filter((t) => t.category === 'todo').length,
      total: tasks.length,
      pastDue: open.filter((t) => row(t).pastDue).length,
      tasks: [
        ...done.filter((t) => inPeriod(t.completedOn)).sort((a, b) => a.completedAt.localeCompare(b.completedAt)),
        ...open.filter((t) => t.category === 'in_progress').sort(byDue),
        ...open.filter((t) => t.category === 'todo').sort(byDue)
      ].map(row),
      doneInPeriod: done.filter((t) => inPeriod(t.completedOn)).length,
      trackedSeconds: options.includeTime
        ? timeOf.all(p.id, ...timeRange).reduce((sum, e) => sum + (inPeriod(localDate(e.startedAt)) ? e.seconds : 0), 0)
        : null
    };
  });

  const sum = (key) => projects.reduce((n, p) => n + p[key], 0);
  return {
    client: { id: client.id, name: client.name },
    businessName: getAccount(db)?.businessName ?? '',
    from,
    to,
    preparedOn: today,
    projectChoices: allProjects,
    projects,
    totals: {
      done: sum('done'),
      inProgress: sum('inProgress'),
      toDo: sum('toDo'),
      total: sum('total'),
      pastDue: sum('pastDue'),
      doneInPeriod: sum('doneInPeriod'),
      trackedSeconds: options.includeTime ? sum('trackedSeconds') : null
    }
  };
}

/** Checks access before the save dialog opens and suggests a file name. */
export function checkReportExport(db, userId, clientId, options) {
  requirePermission(db, userId, 'data.export', 'Your role cannot export data.');
  const report = clientReport(db, userId, clientId, options);
  if (!report.projects.length) throw new AuthError('There are no projects to report on.');
  return { fileName: `${safeName(report.client.name)}-progress-report-${report.from}-to-${report.to}.pdf` };
}

export function recordReportExport(db, userId, clientId, fileName) {
  log(db, userId, 'client', clientId, 'report_exported', { fileName });
}
