// Exact decimal numbers: money, hours and percentages are whole numbers of
// their smallest unit (cents, hundredths), never floating point.
import { AuthError } from './auth.js';

const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

export function checkCurrency(value, field = 'currency') {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!CURRENCIES.has(code)) throw new AuthError('Choose a currency.', field);
  return code;
}

/** Decimal places of a currency: 2 for USD, 0 for JPY, 3 for KWD. */
export const currencyDigits = (code) => new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;

/**
 * "1,200.5" with 2 places -> 120050. Null when it is not a number like that
 * (or has more decimals than allowed); `empty` is the value of an empty field.
 */
export function parseDecimal(value, digits, { empty = null } = {}) {
  const typed = String(value ?? '').trim();
  if (!typed) return empty;
  const m = typed.match(/^(-?)(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.(\d+))?$/);
  if (!m || (m[3] ?? '').replace(/0+$/, '').length > digits) return null;
  const units = Number(m[2].replaceAll(',', '') + (m[3] ?? '').slice(0, digits).padEnd(digits, '0'));
  return m[1] && units ? -units : units;
}

/** 120050 with 2 places -> "1200.50", as typed in a form. */
export function decimalText(units, digits) {
  const s = String(Math.abs(units)).padStart(digits + 1, '0');
  const text = digits ? `${s.slice(0, -digits)}.${s.slice(-digits)}` : s;
  return units < 0 ? `-${text}` : text;
}

/** Hundredths of a percent as typed: 750 -> "7.5", 1500 -> "15". */
export const percentText = (rate) => String(rate / 100);

/** a * b / divisor, to the nearest whole number; halves go away from zero. */
export function mulDiv(a, b, divisor) {
  const n = BigInt(a) * BigInt(b);
  const d = BigInt(divisor);
  const abs = n < 0n ? -n : n;
  const q = (abs * 2n + d) / (d * 2n);
  return Number(n < 0n ? -q : q);
}
