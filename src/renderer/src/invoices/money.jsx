// Money on screen, and the field for picking a currency. Amounts are whole
// minor units (cents), as the main process keeps them.
import { ComboBox } from '@carbon/react';
import { matches } from '../work/ClientLinkModal.jsx';

const formats = new Map();
const formatOf = (currency) => {
  if (!formats.has(currency)) formats.set(currency, new Intl.NumberFormat('en-US', { style: 'currency', currency }));
  return formats.get(currency);
};

/** 120050, 'USD' -> "$1,200.50" */
export function money(units, currency) {
  const format = formatOf(currency);
  return format.format(units / 10 ** format.resolvedOptions().maximumFractionDigits);
}

/** Hundredths as text: 250 -> "2.5", with "h" for hours. */
export const quantityText = (quantity, unit) => `${quantity / 100}${unit === 'hour' ? ' h' : ''}`;

const names = new Intl.DisplayNames('en-US', { type: 'currency' });
const CURRENCIES = Intl.supportedValuesOf('currency').map((code) => ({ code, label: `${code} – ${names.of(code)}` }));

/**
 * A combo box, as Carbon's forms pattern sets for one choice from a long list
 * (carbon-website patterns/forms-pattern, "Selection controls").
 */
export function CurrencyField({ id, label = 'Currency', value, onChange, placeholder, helperText, readOnly, error }) {
  const selected = CURRENCIES.find((c) => c.code === value) ?? null;
  return (
    <ComboBox
      id={id}
      titleText={label}
      placeholder={placeholder}
      helperText={helperText}
      readOnly={readOnly}
      items={CURRENCIES}
      itemToString={(c) => c?.label ?? ''}
      shouldFilterItem={({ item, inputValue }) => matches(item.label, inputValue, selected?.label)}
      selectedItem={selected}
      onChange={({ selectedItem }) => onChange(selectedItem?.code ?? '')}
      invalid={!!error}
      invalidText={error}
      autoAlign
    />
  );
}
