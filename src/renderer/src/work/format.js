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

// Time tracking display helpers.

/** 5400 -> "1h 30m", 300 -> "5m", 0 -> "0m". */
export function formatDuration(seconds = 0) {
  const total = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Running clock: 3725 -> "1:02:05". */
export function clock(seconds = 0) {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Hours with at most one decimal: 5400 -> "1.5". */
export const hours = (seconds) => String(Math.round((seconds / 3600) * 10) / 10);

/** Text like "2h 30m", "90m", "1.5h", "1:30" or "45" (minutes) -> minutes, or NaN. */
export function parseMinutes(input) {
  const s = String(input ?? '').trim().toLowerCase();
  if (!s) return null;
  let m = s.match(/^(\d+):(\d{1,2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/);
  if (m && (m[1] || m[2])) return Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));
  return NaN;
}

/** Monday of the week that holds a YYYY-MM-DD date. */
export function mondayOf(iso) {
  return addDays(iso, -((weekday(iso) + 6) % 7));
}

/** Time of day, "09:30", of an ISO timestamp. */
export function clockTime(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "930", "9:30" or "9" -> "09:30"; anything else comes back as typed. */
export function tidyTime(input) {
  const s = String(input ?? '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})$/) ?? s.match(/^(\d{1,2})(\d{2})$/) ?? s.match(/^(\d{1,2})$/);
  return m ? `${m[1].padStart(2, '0')}:${m[2] ?? '00'}` : s;
}

/** Minutes since midnight of "HH:MM", or null. */
export function minutesOf(time) {
  const m = tidyTime(time).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 570 -> "09:30"; wraps past midnight. */
export function timeOf(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "Dec 21 – Dec 27, 2026" */
export function weekTitle(weekStart) {
  const day = { month: 'short', day: 'numeric' };
  return `${dayTitle(weekStart, day)} – ${dayTitle(addDays(weekStart, 6), { ...day, year: 'numeric' })}`;
}
