// Periods to choose from for reports and invoices.
import { addDays, addMonths, mondayOf, monthStart, today } from '../work/format.js';

export const PERIODS = [
  { id: 'this-week', text: 'This week' },
  { id: 'last-week', text: 'Last week' },
  { id: 'this-month', text: 'This month' },
  { id: 'last-month', text: 'Last month' },
  { id: 'this-quarter', text: 'This quarter' },
  { id: 'custom', text: 'Custom dates' }
];

/** First and last day of a period; the current ones end today. */
export function periodDates(id, now = today()) {
  const month = monthStart(now);
  if (id === 'this-week') return { from: mondayOf(now), to: now };
  if (id === 'last-week') return { from: addDays(mondayOf(now), -7), to: addDays(mondayOf(now), -1) };
  if (id === 'last-month') return { from: addMonths(month, -1), to: addDays(month, -1) };
  if (id === 'this-quarter') return { from: addMonths(month, -((Number(now.slice(5, 7)) - 1) % 3)), to: now };
  return { from: month, to: now };
}
