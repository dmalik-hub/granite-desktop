import { useEffect, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  Column,
  Form,
  Grid,
  InlineNotification,
  Link,
  Loading,
  Modal,
  PasswordInput,
  Stack,
  Tag,
  TextArea,
  TextInput
} from '@carbon/react';
import { Logout } from '@carbon/icons-react';
import Initials from '../shell/Initials.jsx';
import { CrumbLink } from './PlaceholderPage.jsx';
import HelpLink from '../manual/HelpLink.jsx';
import { api } from '../api.js';

const EMPTY = { displayName: '', firstName: '', lastName: '', jobTitle: '', email: '', phone: '', bio: '' };

/**
 * Your personal profile (user_profiles + email) and password. The account
 * holder (business) profile lives in Settings > Account.
 * Form layout follows Carbon's forms pattern (carbon-website
 * patterns/forms-pattern): a single column on the 2x Grid, 32px ($spacing-07)
 * between fields, 48px ($spacing-09) before the left-aligned primary button,
 * and only the required field marked, since most fields are optional.
 */
export default function ProfilePage({ user, onSignOut, onRefresh, navigate }) {
  const [values, setValues] = useState(null);
  const [username, setUsername] = useState('');
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  useEffect(() => {
    api
      .profile()
      .then((p) => {
        setUsername(p.username);
        setValues(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, p[k] ?? ''])));
      })
      .catch((e) => setError(e));
  }, []);

  const field = (key, label) => ({
    id: `profile-${key}`,
    labelText: label,
    value: values[key],
    onChange: (e) => {
      setSaved(false);
      setValues((v) => ({ ...v, [key]: e.target.value }));
    },
    invalid: error?.field === key,
    invalidText: error?.field === key ? error.message : undefined
  });

  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api.updateProfile(values);
      setSaved(true);
      onRefresh?.();
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Profile</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div className="granite-profile-head">
          <Initials name={user.displayName} />
          <div>
            <h1 className="granite-page__title">{user.displayName}</h1>
            <Tag type="purple">{user.roleName}</Tag>
          </div>
        </div>
        <div className="granite-page__actions">
          <HelpLink topic="getting-started" section="profile" navigate={navigate} />
        </div>
      </div>

      {!values ? (
        error ? (
          <InlineNotification kind="error" title="Could not load your profile" subtitle={error.message} hideCloseButton />
        ) : (
          <Loading withOverlay={false} small description="Loading your profile" />
        )
      ) : (
        <Grid>
          <Column sm={4} md={6} lg={8}>
            <Stack gap={9}>
              <Form onSubmit={save} aria-labelledby="profile-details">
                <Stack gap={9}>
                  <Stack gap={7}>
                    <div>
                      <h2 id="profile-details" className="granite-type-heading-03">
                        Personal details
                      </h2>
                      <p className="granite-type-body-01 granite-muted">
                        People in this workspace see your name, job title and email on tasks, comments and in Search.
                      </p>
                    </div>
                    {error && !error.field && (
                      <InlineNotification kind="error" title="Profile not saved" subtitle={error.message} lowContrast hideCloseButton />
                    )}
                    {saved && (
                      <InlineNotification
                        kind="success"
                        title="Profile saved"
                        lowContrast
                        onCloseButtonClick={() => setSaved(false)}
                      />
                    )}
                    <TextInput
                      {...field('displayName', 'Display name (required)')}
                      helperText="The name shown across Granite."
                    />
                    <Grid>
                      <Column sm={4} md={3} lg={4}>
                        <TextInput {...field('firstName', 'First name')} autoComplete="given-name" />
                      </Column>
                      <Column sm={4} md={3} lg={4}>
                        <TextInput {...field('lastName', 'Last name')} autoComplete="family-name" />
                      </Column>
                    </Grid>
                    <TextInput {...field('jobTitle', 'Job title')} />
                    <TextInput {...field('email', 'Email')} type="email" autoComplete="email" />
                    <TextInput {...field('phone', 'Phone')} type="tel" autoComplete="tel" />
                    <TextArea {...field('bio', 'About you')} rows={3} enableCounter maxCount={500} />
                    <TextInput
                      id="profile-username"
                      labelText="Username"
                      value={username}
                      readOnly
                      helperText="You sign in with this. Usernames can’t be changed."
                    />
                  </Stack>
                  <div>
                    <Button type="submit" disabled={busy}>
                      {busy ? 'Saving…' : 'Save profile'}
                    </Button>
                  </div>
                </Stack>
              </Form>

              <section aria-labelledby="profile-password">
                <Stack gap={5}>
                  <div>
                    <h2 id="profile-password" className="granite-type-heading-03">
                      Password
                    </h2>
                    <p className="granite-type-body-01 granite-muted">
                      Changing your password signs you out of Granite everywhere else.
                    </p>
                  </div>
                  {passwordChanged && (
                    <InlineNotification
                      kind="success"
                      title="Password changed"
                      lowContrast
                      onCloseButtonClick={() => setPasswordChanged(false)}
                    />
                  )}
                  <div>
                    <Button kind="tertiary" onClick={() => setPasswordOpen(true)}>
                      Change password
                    </Button>
                  </div>
                </Stack>
              </section>

              <section aria-labelledby="profile-account">
                <Stack gap={5}>
                  <div>
                    <h2 id="profile-account" className="granite-type-heading-03">
                      Workspace
                    </h2>
                    <p className="granite-type-body-01 granite-muted">
                      The business details of this workspace are in{' '}
                      <Link
                        href="#"
                        onClick={(e) => {
                          e.preventDefault();
                          navigate({ page: 'settings', tab: 'account' });
                        }}
                      >
                        Settings, Account
                      </Link>
                      .
                    </p>
                  </div>
                  <div>
                    <Button kind="tertiary" renderIcon={Logout} onClick={onSignOut}>
                      Sign out
                    </Button>
                  </div>
                </Stack>
              </section>
            </Stack>
          </Column>
        </Grid>
      )}

      <PasswordModal
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        onDone={() => {
          setPasswordOpen(false);
          setPasswordChanged(true);
        }}
      />
    </div>
  );
}

/** Change your own password: current one first, then the new one twice. */
function PasswordModal({ open, onClose, onDone }) {
  const blank = { currentPassword: '', password: '', confirmPassword: '' };
  const [values, setValues] = useState(blank);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setValues(blank);
      setError(null);
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const field = (key, label) => ({
    id: `password-${key}`,
    labelText: label,
    value: values[key],
    onChange: (e) => setValues((v) => ({ ...v, [key]: e.target.value })),
    invalid: error?.field === key,
    invalidText: error?.field === key ? error.message : undefined
  });

  async function submit() {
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

  return (
    <Modal
      open={open}
      size="sm"
      modalHeading="Change password"
      modalLabel="Profile"
      primaryButtonText={busy ? 'Saving…' : 'Change password'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !values.currentPassword || !values.password || !values.confirmPassword}
      shouldSubmitOnEnter
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {error && !error.field && (
          <InlineNotification kind="error" title="Password not changed" subtitle={error.message} lowContrast hideCloseButton />
        )}
        <PasswordInput {...field('currentPassword', 'Current password')} autoComplete="current-password" data-modal-primary-focus />
        <PasswordInput {...field('password', 'New password')} helperText="Use at least 8 characters." autoComplete="new-password" />
        <PasswordInput {...field('confirmPassword', 'Confirm new password')} autoComplete="new-password" />
      </Stack>
    </Modal>
  );
}
