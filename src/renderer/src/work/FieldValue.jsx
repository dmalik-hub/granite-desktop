// Custom fields: how a value looks in the list view, and the input that
// edits it on the task page. One component per field type, all built from
// Carbon inputs (TextInput, TextArea, NumberInput, Select, MultiSelect,
// Checkbox, DatePicker) so labels, focus and errors behave the same.
import { useEffect, useState } from 'react';
import { Checkbox, Link, MultiSelect, NumberInput, ProgressBar, Select, SelectItem, Tag, TextArea, TextInput } from '@carbon/react';
import { CheckmarkFilled } from '@carbon/icons-react';
import DateField from './DateField.jsx';
import { Assignees } from './TaskBits.jsx';
import { shortDate } from './format.js';

export const FIELD_TYPE_LABELS = {
  text: 'Short text',
  long_text: 'Long text',
  number: 'Number',
  money: 'Money',
  date: 'Date',
  checkbox: 'Checkbox',
  dropdown: 'Dropdown (pick one)',
  labels: 'Labels (pick many)',
  email: 'Email',
  phone: 'Phone',
  url: 'Website',
  rating: 'Rating',
  progress: 'Progress (%)',
  user: 'People'
};

export function formatMoney(value, currency = 'USD') {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

function formatNumber(field, value) {
  const p = field.settings?.precision ?? 0;
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: p, maximumFractionDigits: p }).format(value);
}

/** Read-only value for list cells and the calendar/timeline tooltips. */
export function FieldDisplay({ field, value, users = [] }) {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) return null;
  switch (field.type) {
    case 'money':
      return <span className="granite-num">{formatMoney(value, field.settings?.currency)}</span>;
    case 'number':
      return <span className="granite-num">{formatNumber(field, value)}</span>;
    case 'date':
      return <span>{shortDate(value)}</span>;
    case 'checkbox':
      return value ? (
        <span className="granite-check" title="Yes">
          <CheckmarkFilled size={16} aria-hidden="true" />
          <span className="cds--visually-hidden">Yes</span>
        </span>
      ) : null;
    case 'dropdown': {
      const o = field.options.find((x) => x.id === value);
      return o ? (
        <Tag size="sm" type={o.color} className="granite-tag-tight">
          {o.label}
        </Tag>
      ) : null;
    }
    case 'labels':
      return (
        <span className="granite-tags">
          {field.options
            .filter((o) => value.includes(o.id))
            .map((o) => (
              <Tag key={o.id} size="sm" type={o.color} className="granite-tag-tight">
                {o.label}
              </Tag>
            ))}
        </span>
      );
    case 'user':
      return <Assignees people={users.filter((u) => value.includes(u.id))} />;
    case 'rating': {
      const max = field.settings?.max ?? 5;
      return (
        <span className="granite-rating" aria-label={`${value} of ${max}`} title={`${value} of ${max}`}>
          <span aria-hidden="true">{'★'.repeat(value)}</span>
          <span aria-hidden="true" className="granite-rating__empty">
            {'★'.repeat(Math.max(0, max - value))}
          </span>
        </span>
      );
    }
    case 'progress':
      return (
        <span className="granite-progress-cell">
          <ProgressBar label={`${field.name} ${value}%`} hideLabel size="small" value={value} max={100} />
          <span className="granite-num">{value}%</span>
        </span>
      );
    case 'url':
      return (
        <Link href={value} target="_blank" rel="noreferrer" size="sm" inline>
          {value.replace(/^https?:\/\//, '').replace(/\/$/, '')}
        </Link>
      );
    default:
      return <span className="granite-cell-text">{String(value)}</span>;
  }
}

/**
 * The input for one field on the task page. Text and number inputs save when
 * they lose focus or on Enter; pickers save as soon as something is chosen.
 */
export function FieldEditor({ field, value, users, disabled, error, onSave }) {
  const id = `field-${field.id}`;
  const helper = field.description || undefined;
  const invalid = !!error;

  switch (field.type) {
    case 'long_text':
      return <TextValue {...{ id, field, value, disabled, helper, error, onSave }} multiline />;
    case 'text':
    case 'email':
    case 'phone':
    case 'url':
      return <TextValue {...{ id, field, value, disabled, helper, error, onSave }} />;
    case 'number':
    case 'money':
    case 'progress':
      return <NumberValue {...{ id, field, value, disabled, helper, error, onSave }} />;
    case 'date':
      return <DateField id={id} label={field.name} value={value} disabled={disabled} onChange={onSave} />;
    case 'checkbox':
      return (
        <Checkbox
          id={id}
          labelText={field.name}
          helperText={helper}
          checked={!!value}
          disabled={disabled}
          onChange={(_e, { checked }) => onSave(checked)}
        />
      );
    case 'dropdown':
      return (
        <Select
          id={id}
          labelText={field.name}
          helperText={helper}
          value={value ?? ''}
          disabled={disabled}
          invalid={invalid}
          invalidText={error}
          onChange={(e) => onSave(e.target.value || null)}
        >
          <SelectItem value="" text="None" />
          {field.options.map((o) => (
            <SelectItem key={o.id} value={o.id} text={o.label} />
          ))}
        </Select>
      );
    case 'rating': {
      const max = field.settings?.max ?? 5;
      return (
        <Select
          id={id}
          labelText={field.name}
          helperText={helper}
          value={value ?? ''}
          disabled={disabled}
          onChange={(e) => onSave(e.target.value ? Number(e.target.value) : null)}
        >
          <SelectItem value="" text="No rating" />
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <SelectItem key={n} value={n} text={`${'★'.repeat(n)}  ${n} of ${max}`} />
          ))}
        </Select>
      );
    }
    case 'labels':
    case 'user': {
      const items = field.type === 'user' ? users.map((u) => ({ id: u.id, label: u.displayName })) : field.options;
      const selected = items.filter((i) => (value ?? []).includes(i.id));
      return (
        <MultiSelect
          id={id}
          titleText={field.name}
          helperText={helper}
          label={selected.length ? selected.map((i) => i.label).join(', ') : field.type === 'user' ? 'Choose people' : 'Choose labels'}
          items={items}
          itemToString={(i) => i?.label ?? ''}
          selectedItems={selected}
          selectionFeedback="fixed"
          disabled={disabled}
          invalid={invalid}
          invalidText={error}
          onChange={({ selectedItems }) => onSave(selectedItems.map((i) => i.id))}
        />
      );
    }
    default:
      return null;
  }
}

function TextValue({ id, field, value, disabled, helper, error, onSave, multiline }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  const save = () => {
    if (draft !== (value ?? '')) onSave(draft.trim() ? draft : null);
  };
  const props = {
    id,
    labelText: field.name,
    helperText: helper,
    value: draft,
    disabled,
    invalid: !!error,
    invalidText: error,
    onChange: (e) => setDraft(e.target.value),
    onBlur: save
  };
  if (multiline) return <TextArea {...props} rows={3} />;
  const placeholder = { email: 'name@example.com', phone: '+1 555 0100', url: 'example.com' }[field.type];
  return (
    <TextInput
      {...props}
      type={field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : 'text'}
      placeholder={placeholder}
      onKeyDown={(e) => e.key === 'Enter' && save()}
    />
  );
}

function NumberValue({ id, field, value, disabled, helper, error, onSave }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  const label = field.type === 'money' ? `${field.name} (${field.settings?.currency ?? 'USD'})` : field.type === 'progress' ? `${field.name} (%)` : field.name;
  const save = () => {
    const next = draft === '' || draft === null ? null : Number(draft);
    if (next !== (value ?? null)) onSave(next);
  };
  return (
    <div>
      <NumberInput
        id={id}
        label={label}
        helperText={helper}
        value={draft}
        allowEmpty
        hideSteppers={field.type !== 'progress'}
        min={field.type === 'progress' ? 0 : undefined}
        max={field.type === 'progress' ? 100 : undefined}
        step={field.type === 'progress' ? 5 : field.type === 'money' ? 0.01 : 1}
        disabled={disabled}
        invalid={!!error}
        invalidText={error}
        onChange={(_e, state) => setDraft(state?.value ?? '')}
        onBlur={save}
        onKeyUp={(e) => e.key === 'Enter' && save()}
      />
      {field.type === 'progress' && value !== null && value !== undefined && (
        <ProgressBar label={`${field.name} ${value}%`} hideLabel size="small" value={value} max={100} className="granite-gap-xs" />
      )}
    </div>
  );
}
