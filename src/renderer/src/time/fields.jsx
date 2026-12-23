// Form fields shared by the time dialogs.
import { useEffect, useRef, useState } from 'react';
import { ComboBox, DismissibleTag, TimePicker } from '@carbon/react';
import { tidyTime } from '../work/format.js';
import { api } from '../api.js';

/** A task the user can log time on, or none. value: { id, title, projectName }. */
export function TaskPicker({ id, value, error, onChange }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  useEffect(() => {
    let live = true;
    // With a task picked, the menu offers every task again.
    const wait = setTimeout(() => {
      api
        .timeTaskChoices(query === value?.title ? '' : query)
        .then((list) => live && setItems(list))
        .catch(() => live && setItems([]));
    }, 150);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [query, value?.title]);

  return (
    <ComboBox
      id={id}
      titleText="Task (optional)"
      placeholder="Search tasks"
      autoAlign
      items={items}
      selectedItem={value ?? null}
      itemToString={(t) => t?.title ?? ''}
      itemToElement={(t) => `${t.title} · ${t.projectName}`}
      shouldFilterItem={() => true}
      helperText={value?.projectName ?? 'Time without a task shows as “No task”.'}
      invalid={!!error}
      invalidText={error}
      onInputChange={(text) => setQuery(text ?? '')}
      onChange={({ selectedItem }) => onChange(selectedItem ?? null)}
    />
  );
}

/**
 * Labels by name: pick one or type a new one (Carbon's combo box with a custom
 * value); each becomes a dismissible tag, Carbon's tag for user-made content.
 */
export function LabelsField({ id, value, choices, error, onChange }) {
  // A new key empties the combo box for the next label; focus stays in it.
  const [round, setRound] = useState(0);
  const field = useRef(null);
  useEffect(() => {
    if (round) field.current?.querySelector('input')?.focus();
  }, [round]);
  const taken = new Set(value.map((l) => l.toLowerCase()));
  const add = (text) => {
    const name = String(text ?? '').trim();
    if (!name) return;
    if (!taken.has(name.toLowerCase())) onChange([...value, name]);
    setRound((n) => n + 1);
  };
  return (
    <div ref={field}>
      <ComboBox
        key={round}
        id={id}
        titleText="Labels (optional)"
        placeholder="Pick a label or type a new one"
        helperText="Press Enter to add it."
        allowCustomValue
        autoAlign
        items={choices.filter((c) => !taken.has(c.toLowerCase()))}
        shouldFilterItem={({ item, inputValue }) => !inputValue || item.toLowerCase().includes(inputValue.toLowerCase())}
        invalid={!!error}
        invalidText={error}
        onKeyDown={(e) => {
          // Enter on typed text adds it; on a highlighted label Carbon picks that one.
          if (e.key === 'Enter' && !e.currentTarget.getAttribute('aria-activedescendant')) add(e.currentTarget.value);
        }}
        onChange={({ selectedItem }) => add(selectedItem)}
      />
      {value.length > 0 && (
        <div className="granite-time__tags">
          {value.map((l) => (
            <DismissibleTag key={l} text={l} type="gray" size="md" dismissTooltipLabel={`Remove ${l}`} onClose={() => onChange(value.filter((x) => x !== l))} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Carbon time picker for a 24-hour time, stored as "HH:MM". */
export function TimeField({ id, label, value, error, onChange, onBlur, readOnly }) {
  return (
    <TimePicker
      id={id}
      labelText={label}
      placeholder="hh:mm"
      pattern="([01]?[0-9]|2[0-3]):?[0-5][0-9]"
      value={value}
      readOnly={readOnly}
      invalid={!!error}
      invalidText={error}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => {
        const tidy = tidyTime(value);
        if (tidy !== value) onChange(tidy);
        onBlur?.(tidy);
      }}
    />
  );
}
