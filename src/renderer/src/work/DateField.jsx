import { DatePicker, DatePickerInput, IconButton } from '@carbon/react';
import { Close } from '@carbon/icons-react';
import { toIsoDate } from './format.js';

/** Parses YYYY-MM-DD as a local date for the date picker. */
export const asDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * Carbon single date picker that stores YYYY-MM-DD. Carbon's DatePicker does
 * not report clearing the input, so a Clear button sits beside it, unless a date is required.
 */
export default function DateField({ id, label, value, disabled, onChange, size = 'md', required = false }) {
  return (
    <div className="granite-datefield">
      <DatePicker
        datePickerType="single"
        dateFormat="m/d/Y"
        value={asDate(value)}
        readOnly={disabled}
        onChange={(dates) => {
          const next = toIsoDate(dates?.[0]);
          if (next && next !== value) onChange(next);
        }}
      >
        <DatePickerInput id={id} labelText={label} placeholder="mm/dd/yyyy" size={size} disabled={disabled} />
      </DatePicker>
      {value && !disabled && !required && (
        <IconButton kind="ghost" size={size} label={`Clear ${label.toLowerCase()}`} align="left" onClick={() => onChange(null)}>
          <Close />
        </IconButton>
      )}
    </div>
  );
}

