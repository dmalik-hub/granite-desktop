import { useCallback, useEffect, useState } from 'react';
import { InlineNotification, Loading } from '@carbon/react';
import SetupPage from './auth/SetupPage.jsx';
import LoginPage from './auth/LoginPage.jsx';
import NewPasswordPage from './auth/NewPasswordPage.jsx';
import AppShell from './shell/AppShell.jsx';
import UpdatePanel from './shell/UpdatePanel.jsx';
import { api } from './api.js';

/** The current screen plus the update download panel, which shows on every screen. */
export default function App() {
  return (
    <>
      <Screen />
      <UpdatePanel />
    </>
  );
}

/** Decides between first-run setup, sign-in and the app itself. */
function Screen() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    api.authState().then(setState).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const signOut = useCallback(async () => {
    await api.signOut().catch(() => {});
    load();
  }, [load]);

  if (error) {
    return (
      <div className="granite-center">
        <InlineNotification kind="error" title="Granite could not start" subtitle={error} hideCloseButton />
      </div>
    );
  }
  if (!state) return <Loading withOverlay={false} description="Starting Granite" />;
  if (state.needsSetup) return <SetupPage onDone={load} />;
  if (!state.user) return <LoginPage account={state.account} onDone={load} />;
  if (state.user.mustChangePassword) return <NewPasswordPage user={state.user} onDone={load} onSignOut={signOut} />;
  // onRefresh reloads the signed-in user and account after profile or account edits.
  return <AppShell key={state.user.id} user={state.user} account={state.account} onSignOut={signOut} onRefresh={load} />;
}
