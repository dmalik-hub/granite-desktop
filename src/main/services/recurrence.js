// Repeat rules for recurring tasks. Rules are stored as a small subset of
// RFC 5545 RRULE text so they stay readable and portable:
//   FREQ=DAILY|WEEKLY|MONTHLY|YEARLY;INTERVAL=n[;BYDAY=MO,WE,FR]
// Dates are plain YYYY-MM-DD strings; arithmetic is done in UTC so the
// computer's time zone or daylight saving never shifts a date.

export const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH' -> { freq, interval, byDay }. Returns null if invalid. */
export function parseRule(rule) {
  if (typeof rule !== 'string') return null;
  const parts = Object.fromEntries(
    rule
      .split(';')
      .map((p) => p.split('='))
      .filter((p) => p.length === 2)
      .map(([k, v]) => [k.trim().toUpperCase(), v.trim().toUpperCase()])
  );
  const freq = parts.FREQ;
  if (!FREQUENCIES.includes(freq)) return null;
  const interval = parts.INTERVAL ? Number(parts.INTERVAL) : 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) return null;
  let byDay = [];
  if (parts.BYDAY) {
    byDay = parts.BYDAY.split(',').filter(Boolean);
    if (freq !== 'WEEKLY' || byDay.some((d) => !WEEKDAYS.includes(d))) return null;
    byDay = WEEKDAYS.filter((d) => byDay.includes(d)); // de-duplicate, Monday first
  }
  return { freq, interval, byDay };
}

/** { freq, interval, byDay } -> rule text (throws on bad input). */
export function buildRule({ freq, interval = 1, byDay = [] } = {}) {
  const f = String(freq ?? '').toUpperCase();
  const n = Number(interval);
  const days = Array.isArray(byDay) ? byDay.map((d) => String(d).toUpperCase()) : [];
  let rule = `FREQ=${f};INTERVAL=${n}`;
  if (f === 'WEEKLY' && days.length) rule += `;BYDAY=${WEEKDAYS.filter((d) => days.includes(d)).join(',')}`;
  if (!parseRule(rule)) throw new Error('invalid rule');
  return rule;
}

const toUtc = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const toIso = (date) => date.toISOString().slice(0, 10);

export function isIsoDate(value) {
  return typeof value === 'string' && DATE_RE.test(value) && toIso(toUtc(value)) === value;
}

export function addDays(iso, days) {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((toUtc(b) - toUtc(a)) / 86400000);
}

/** Adds months, keeping the day of month but clamping to the month's end (Jan 31 + 1 month = Feb 28). */
function addMonths(iso, months, dayOfMonth) {
  const d = toUtc(iso);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(dayOfMonth, last));
  return toIso(target);
}

/** Monday-based weekday index: MO = 0 ... SU = 6. */
const weekdayIndex = (iso) => (toUtc(iso).getUTCDay() + 6) % 7;

/**
 * The first date of the series strictly after `from`.
 * `anchorDay` keeps monthly/yearly series on their original day of month
 * (so a series on the 31st goes Jan 31, Feb 28, Mar 31).
 */
export function nextDate(rule, from, anchorDay) {
  const r = typeof rule === 'string' ? parseRule(rule) : rule;
  if (!r || !isIsoDate(from)) throw new Error('invalid rule or date');
  const day = anchorDay ?? toUtc(from).getUTCDate();
  switch (r.freq) {
    case 'DAILY':
      return addDays(from, r.interval);
    case 'WEEKLY': {
      if (!r.byDay.length) return addDays(from, 7 * r.interval);
      const weekStart = addDays(from, -weekdayIndex(from));
      for (let i = 1; i <= 7 * r.interval + 7; i++) {
        const candidate = addDays(from, i);
        const weeks = Math.floor(daysBetween(weekStart, candidate) / 7);
        if (weeks % r.interval === 0 && r.byDay.includes(WEEKDAYS[weekdayIndex(candidate)])) return candidate;
      }
      return addDays(from, 7 * r.interval);
    }
    case 'MONTHLY':
      return addMonths(from, r.interval, day);
    case 'YEARLY':
      return addMonths(from, 12 * r.interval, day);
    default:
      throw new Error('invalid rule');
  }
}

/** Today's date on this computer, as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
