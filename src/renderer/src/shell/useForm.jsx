// Shared state for dialog forms: values, the field error and a busy flag.
import { useEffect, useState } from 'react';
import { InlineNotification } from '@carbon/react';

export function useForm(prefix, open, initial) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setValues(initial);
      setError(null);
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const field = (key, label) => ({
    id: `${prefix}-${key}`,
    labelText: label,
    value: values[key] ?? '',
    onChange: (e) => setValues((v) => ({ ...v, [key]: e.target.value })),
    invalid: error?.field === key,
    invalidText: error?.field === key ? error.message : undefined
  });
  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn(values);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  return { values, setValues, error, busy, field, run };
}

/** An error that belongs to the whole form, not to one field. */
export function FormError({ error, title }) {
  if (!error || error.field) return null;
  return <InlineNotification kind="error" title={title} subtitle={error.message} lowContrast hideCloseButton />;
}
