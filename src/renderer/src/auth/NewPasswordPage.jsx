import { useState } from 'react';
import { Button, Form, InlineNotification, PasswordInput, Stack } from '@carbon/react';
import { ArrowRight } from '@carbon/icons-react';
import AuthLayout from './AuthLayout.jsx';
import { api } from '../api.js';

/**
 * Shown after signing in with a temporary password (a new user, or after an
 * Admin reset it). Nothing else in Granite opens until a new password is set.
 */
export default function NewPasswordPage({ user, onDone, onSignOut }) {
  const [values, setValues] = useState({ currentPassword: '', password: '', confirmPassword: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const field = (key) => ({
    id: `new-password-${key}`,
    value: values[key],
    onChange: set(key),
    invalid: error?.field === key,
    invalidText: error?.field === key ? error.message : undefined
  });

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(values);
      onDone();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const ready = values.currentPassword && values.password && values.confirmPassword;
  return (
    <AuthLayout>
      <Form onSubmit={submit} aria-label="Choose a new password">
        <Stack gap={6}>
          <div>
            <h1 className="granite-type-heading-05">Choose a new password</h1>
            <p className="granite-type-body-01 granite-muted">
              Hi {user.displayName}. You signed in with a temporary password. Choose your own password to continue.
            </p>
          </div>
          {error && !error.field && (
            <InlineNotification kind="error" title="Password not changed" subtitle={error.message} lowContrast hideCloseButton />
          )}
          <PasswordInput labelText="Temporary password" autoComplete="current-password" autoFocus {...field('currentPassword')} />
          <PasswordInput
            labelText="New password"
            helperText="Use at least 8 characters."
            autoComplete="new-password"
            {...field('password')}
          />
          <PasswordInput labelText="Confirm new password" autoComplete="new-password" {...field('confirmPassword')} />
          <Button type="submit" renderIcon={ArrowRight} iconDescription="Save password" disabled={busy || !ready}>
            {busy ? 'Saving…' : 'Save password'}
          </Button>
          <Button kind="ghost" onClick={onSignOut}>
            Sign out
          </Button>
        </Stack>
      </Form>
    </AuthLayout>
  );
}
