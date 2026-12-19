// Shared display helpers for tasks.

/** Task priority values stored in tasks.priority, with Carbon Tag colours. */
export const PRIORITIES = [
  { value: 1, label: 'Urgent', tag: 'red' },
  { value: 2, label: 'High', tag: 'magenta' },
  { value: 3, label: 'Normal', tag: 'blue' },
  { value: 4, label: 'Low', tag: 'gray' }
];

export const priorityOf = (value) => PRIORITIES.find((p) => p.value === value) ?? null;

/** Today as YYYY-MM-DD in local time. */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Dec 12", or "Dec 12, 2027" when not this year. */
export function shortDate(value) {
  if (!value) return '';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const opts = { month: 'short', day: 'numeric' };
  if (y !== new Date().getFullYear()) opts.year = 'numeric';
  return date.toLocaleDateString('en-US', opts);
}

/** Local Date -> YYYY-MM-DD (what the database stores). */
export function toIsoDate(date) {
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Due before today and not finished. */
export function isOverdue(task, statuses) {
  if (!task.dueDate || task.completedAt) return false;
  const st = statuses?.find((s) => s.id === task.statusId);
  if (st && (st.category === 'done' || st.category === 'closed')) return false;
  return task.dueDate < today();
}

/** "4 min ago", "2 h ago", "Dec 12". */
export function timeAgo(iso) {
  const then = new Date(iso);
  const mins = Math.round((Date.now() - then.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// Date-only arithmetic on YYYY-MM-DD strings (UTC inside, so no DST shifts).
const utc = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const isoOf = (date) => date.toISOString().slice(0, 10);

export function addDays(iso, days) {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return isoOf(d);
}

export function daysBetween(a, b) {
  return Math.round((utc(b) - utc(a)) / 86400000);
}

/** 0 = Sunday ... 6 = Saturday. */
export const weekday = (iso) => utc(iso).getUTCDay();

/** First day of the month of iso, as YYYY-MM-01. */
export const monthStart = (iso) => `${iso.slice(0, 7)}-01`;

export function addMonths(iso, months) {
  const d = utc(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + months);
  return isoOf(d);
}

/** "December 2026" */
export function monthTitle(iso) {
  return utc(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "Mon, Dec 21" */
export function dayTitle(iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return utc(iso).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}
