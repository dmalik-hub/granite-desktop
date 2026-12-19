import { useState } from 'react';
import { Button, Form, InlineNotification, PasswordInput, Stack, TextInput } from '@carbon/react';
import { ArrowRight } from '@carbon/icons-react';
import AuthLayout from './AuthLayout.jsx';
import { api } from '../api.js';

const EMPTY = { businessName: '', displayName: '', username: '', email: '', password: '', confirmPassword: '' };

/** First run: create the account holder profile and the Owner user. */
export default function SetupPage({ onDone }) {
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const field = (name) => ({
    id: `setup-${name}`,
    value: values[name],
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.value })),
    invalid: error?.field === name,
    invalidText: error?.field === name ? error.message : undefined
  });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await api.setup(values);
      onDone(user);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <Form onSubmit={submit} aria-label="Set up Granite">
        <Stack gap={6}>
          <div>
            <h1 className="granite-type-heading-05">Set up Granite</h1>
            <p className="granite-type-body-01 granite-muted">
              Create your workspace and the owner account. You can add your team later.
            </p>
          </div>
          {error && !error.field && (
            <InlineNotification kind="error" title="Setup failed" subtitle={error.message} lowContrast hideCloseButton />
          )}
          <TextInput labelText="Business or workspace name" placeholder="Acme Agency" autoFocus {...field('businessName')} />
          <TextInput labelText="Your name" placeholder="Daniel Malik" {...field('displayName')} />
          <TextInput
            labelText="Username"
            helperText="Used to sign in. Letters, numbers, dots, dashes and underscores."
            autoComplete="username"
            {...field('username')}
          />
          <TextInput labelText="Email (optional)" type="email" autoComplete="email" {...field('email')} />
          <PasswordInput
            labelText="Password"
            helperText="At least 8 characters."
            autoComplete="new-password"
            {...field('password')}
          />
          <PasswordInput labelText="Confirm password" autoComplete="new-password" {...field('confirmPassword')} />
          <Button type="submit" renderIcon={ArrowRight} iconDescription="Continue" disabled={busy}>
            {busy ? 'Creating workspace…' : 'Create workspace'}
          </Button>
        </Stack>
      </Form>
    </AuthLayout>
  );
}
