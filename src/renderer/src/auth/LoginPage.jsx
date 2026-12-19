import { useState } from 'react';
import { Button, Form, InlineNotification, PasswordInput, Stack, TextInput } from '@carbon/react';
import { ArrowRight } from '@carbon/icons-react';
import AuthLayout from './AuthLayout.jsx';
import { api } from '../api.js';

export default function LoginPage({ account, onDone }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api.signIn(login, password));
    } catch (err) {
      setError(err.message);
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <Form onSubmit={submit} aria-label="Sign in">
        <Stack gap={6}>
          <div>
            <h1 className="granite-type-heading-05">Sign in</h1>
            <p className="granite-type-body-01 granite-muted">{account?.businessName ?? 'Granite'}</p>
          </div>
          {error && (
            <InlineNotification kind="error" title="Could not sign in" subtitle={error} lowContrast hideCloseButton />
          )}
          <TextInput
            id="login-username"
            labelText="Username or email"
            autoComplete="username"
            autoFocus
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
          <PasswordInput
            id="login-password"
            labelText="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" renderIcon={ArrowRight} iconDescription="Sign in" disabled={busy || !login || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <p className="granite-type-helper-text-01 granite-muted">
            Forgot your password? Ask the workspace Owner or an Admin to reset it.
          </p>
        </Stack>
      </Form>
    </AuthLayout>
  );
}
