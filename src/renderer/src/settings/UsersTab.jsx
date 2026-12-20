import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  DataTable,
  DataTableSkeleton,
  InlineNotification,
  Modal,
  OverflowMenu,
  OverflowMenuItem,
  PasswordInput,
  Select,
  SelectItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TableToolbar,
  TableToolbarContent,
  TableToolbarSearch,
  TextInput,
  preview__ShapeIndicator as ShapeIndicator
} from '@carbon/react';
import { Add } from '@carbon/icons-react';
import { api } from '../api.js';

const HEADERS = [
  { key: 'displayName', header: 'Name' },
  { key: 'username', header: 'Username' },
  { key: 'email', header: 'Email' },
  { key: 'roleName', header: 'Role' },
  { key: 'status', header: 'Status' },
  { key: 'lastLoginAt', header: 'Last sign-in' }
];

/**
 * Settings > Users: everyone in the workspace. Carbon data table with a
 * toolbar (search + one primary action) and a row overflow menu, as in
 * carbon-website components/data-table/usage.mdx ("Table toolbar", "Overflow
 * menu") and the DataTable "With overflow menu" story in the Carbon repo.
 * Status uses Carbon's shape indicator: Stable for active states, Draft for
 * disabled ones (carbon-website data/status-indicators/status-indicators.yaml).
 */
export default function UsersTab({ user }) {
  const canManage = user.permissions.includes('users.manage');
  const [users, setUsers] = useState(null);
  const [roles, setRoles] = useState([]);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null); // { kind: 'create'|'edit'|'reset'|'deactivate', user? }
  const [notice, setNotice] = useState(null);

  const load = useCallback(() => {
    api.users().then(setUsers).catch(setError);
  }, []);
  useEffect(() => {
    load();
    api.roles().then((r) => setRoles(r.roles)).catch(() => {});
  }, [load]);

  const byId = useMemo(() => new Map((users ?? []).map((u) => [u.id, u])), [users]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users ?? [])
      .filter((u) => !q || [u.displayName, u.username, u.email, u.roleName].some((v) => v?.toLowerCase().includes(q)))
      .map((u) => ({
        id: u.id,
        displayName: u.displayName,
        username: u.username,
        email: u.email ?? '',
        roleName: u.roleName,
        status: u.status,
        lastLoginAt: u.lastLoginAt ?? ''
      }));
  }, [users, query]);

  const done = (message) => {
    setDialog(null);
    setNotice(message);
    load();
  };

  const reactivate = async (u) => {
    try {
      await api.setUserActive(u.id, true);
      done(`${u.displayName} can sign in again.`);
    } catch (e) {
      setNotice(null);
      setError(e);
    }
  };

  if (!users) {
    return error ? (
      <InlineNotification kind="error" title="Could not load users" subtitle={error.message} hideCloseButton />
    ) : (
      <DataTableSkeleton headers={HEADERS} columnCount={HEADERS.length} rowCount={3} showHeader={false} />
    );
  }

  const assignable = roles.filter((r) => r.assignable);

  return (
    <Stack gap={5}>
      {notice && <InlineNotification kind="success" title={notice} lowContrast onCloseButtonClick={() => setNotice(null)} />}
      {error && users && (
        <InlineNotification kind="error" title="Not saved" subtitle={error.message} lowContrast onCloseButtonClick={() => setError(null)} />
      )}
      <DataTable rows={rows} headers={HEADERS}>
        {({ rows: tableRows, headers, getHeaderProps, getRowProps, getTableProps, getToolbarProps, getTableContainerProps }) => (
          <TableContainer
            title="Users"
            description={
              canManage
                ? 'Add people, change their role, reset a password or deactivate someone who has left.'
                : 'Everyone in this workspace. Only the Owner and Admins can change users.'
            }
            {...getTableContainerProps()}
          >
            <TableToolbar {...getToolbarProps()} aria-label="Users toolbar">
              <TableToolbarContent>
                <TableToolbarSearch
                  value={query}
                  onChange={(e) => setQuery(e ? e.target.value : '')}
                  placeholder="Search users"
                  persistent
                />
                {canManage && (
                  <Button renderIcon={Add} onClick={() => setDialog({ kind: 'create' })}>
                    Add user
                  </Button>
                )}
              </TableToolbarContent>
            </TableToolbar>
            <Table {...getTableProps()} aria-label="Users">
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader key={header.key} {...getHeaderProps({ header })}>
                      {header.header}
                    </TableHeader>
                  ))}
                  {canManage && <TableHeader aria-label="Actions" />}
                </TableRow>
              </TableHead>
              <TableBody>
                {tableRows.map((row) => {
                  const u = byId.get(row.id);
                  return (
                    <TableRow key={row.id} {...getRowProps({ row })}>
                      <TableCell>
                        {u.displayName}
                        {u.isYou && <span className="granite-muted"> (you)</span>}
                      </TableCell>
                      <TableCell>{u.username}</TableCell>
                      <TableCell>{u.email || <span className="granite-muted">Not set</span>}</TableCell>
                      <TableCell>{u.isAccountHolder ? `${u.roleName}, account holder` : u.roleName}</TableCell>
                      <TableCell>
                        {u.status === 'active' ? (
                          <ShapeIndicator kind="stable" label="Active" textSize={14} />
                        ) : (
                          <ShapeIndicator kind="draft" label="Deactivated" textSize={14} />
                        )}
                      </TableCell>
                      <TableCell>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}</TableCell>
                      {canManage && (
                        <TableCell className="cds--table-column-menu">
                          {u.canManage && (
                            <OverflowMenu size="sm" flipped aria-label={`Actions for ${u.displayName}`} iconDescription={`Actions for ${u.displayName}`}>
                              <OverflowMenuItem itemText="Edit" onClick={() => setDialog({ kind: 'edit', user: u })} />
                              <OverflowMenuItem itemText="Reset password" onClick={() => setDialog({ kind: 'reset', user: u })} />
                              {u.status === 'active' ? (
                                <OverflowMenuItem
                                  itemText="Deactivate"
                                  hasDivider
                                  onClick={() => setDialog({ kind: 'deactivate', user: u })}
                                />
                              ) : (
                                <OverflowMenuItem itemText="Reactivate" hasDivider onClick={() => reactivate(u)} />
                              )}
                            </OverflowMenu>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {!tableRows.length && (
              <p className="granite-type-body-01 granite-muted granite-table-empty">No users match “{query}”.</p>
            )}
          </TableContainer>
        )}
      </DataTable>

      <UserModal
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        target={dialog?.kind === 'edit' ? dialog.user : null}
        roles={assignable}
        onClose={() => setDialog(null)}
        onDone={(u, created) => done(created ? `${u.displayName} was added. Give them their username and temporary password.` : `${u.displayName} was updated.`)}
      />
      <ResetPasswordModal
        target={dialog?.kind === 'reset' ? dialog.user : null}
        onClose={() => setDialog(null)}
        onDone={(u) => done(`${u.displayName} has a new temporary password.`)}
      />
      <DeactivateModal
        target={dialog?.kind === 'deactivate' ? dialog.user : null}
        onClose={() => setDialog(null)}
        onDone={(u) => done(`${u.displayName} was deactivated.`)}
      />
    </Stack>
  );
}

/** Shared state for the dialog forms: values, the field error and a busy flag. */
function useForm(prefix, open, initial) {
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
  return { values, error, busy, field, run };
}

function FormError({ error, title }) {
  if (!error || error.field) return null;
  return <InlineNotification kind="error" title={title} subtitle={error.message} lowContrast hideCloseButton />;
}

/** Add a user, or edit one. New users get a temporary password to change at first sign-in. */
function UserModal({ open, target, roles, onClose, onDone }) {
  const editing = !!target;
  const initial = editing
    ? { displayName: target.displayName, email: target.email ?? '', jobTitle: target.jobTitle ?? '', roleId: target.roleId }
    : { displayName: '', username: '', email: '', jobTitle: '', roleId: 'role_member', password: '', confirmPassword: '' };
  const { values, error, busy, field, run } = useForm('user-form', open, initial);
  const role = roles.find((r) => r.id === values.roleId);
  // Someone's current role may be above what the actor can give (never the case for a manageable user, but be safe).
  const choices = editing && !roles.some((r) => r.id === target.roleId) ? [{ id: target.roleId, name: target.roleName }, ...roles] : roles;

  const submit = () =>
    run(async (v) => {
      if (editing) {
        const u = await api.updateUser(target.id, { displayName: v.displayName, email: v.email, jobTitle: v.jobTitle, roleId: v.roleId });
        onDone(u, false);
      } else {
        onDone(await api.createUser(v), true);
      }
    });

  const ready = editing
    ? values.displayName?.trim()
    : values.displayName?.trim() && values.username?.trim() && values.password && values.confirmPassword;

  return (
    <Modal
      open={open}
      size="sm"
      modalLabel="Users"
      modalHeading={editing ? `Edit ${target.displayName}` : 'Add a user'}
      hasScrollingContent
      primaryButtonText={busy ? 'Saving…' : editing ? 'Save changes' : 'Add user'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !ready}
      shouldSubmitOnEnter
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {!editing && (
          <p className="granite-type-body-01">
            Give the person their username and temporary password. They choose their own password when they first sign in.
          </p>
        )}
        <FormError error={error} title={editing ? 'Changes not saved' : 'User not added'} />
        <TextInput {...field('displayName', 'Name')} data-modal-primary-focus />
        {!editing && (
          <TextInput
            {...field('username', 'Username')}
            helperText="3 to 32 letters, numbers, dots, dashes or underscores. It can’t be changed later."
            autoComplete="off"
          />
        )}
        <TextInput {...field('email', 'Email (optional)')} type="email" autoComplete="off" />
        <TextInput {...field('jobTitle', 'Job title (optional)')} />
        <Select {...field('roleId', 'Role')} helperText={role?.description}>
          {choices.map((r) => (
            <SelectItem key={r.id} value={r.id} text={r.name} />
          ))}
        </Select>
        {!editing && (
          <>
            <PasswordInput {...field('password', 'Temporary password')} helperText="Use at least 8 characters." autoComplete="new-password" />
            <PasswordInput {...field('confirmPassword', 'Confirm temporary password')} autoComplete="new-password" />
          </>
        )}
      </Stack>
    </Modal>
  );
}

function ResetPasswordModal({ target, onClose, onDone }) {
  const open = !!target;
  const { values, error, busy, field, run } = useForm('reset-password', open, { password: '', confirmPassword: '' });
  return (
    <Modal
      open={open}
      size="sm"
      modalLabel="Users"
      modalHeading={target ? `Reset password for ${target.displayName}` : 'Reset password'}
      primaryButtonText={busy ? 'Saving…' : 'Reset password'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !values.password || !values.confirmPassword}
      shouldSubmitOnEnter
      onRequestClose={onClose}
      onRequestSubmit={() =>
        run(async (v) => {
          await api.resetPassword(target.id, v);
          onDone(target);
        })
      }
    >
      <Stack gap={6}>
        <p className="granite-type-body-01">
          They are signed out, and must choose a new password the next time they sign in with this temporary one.
        </p>
        <FormError error={error} title="Password not reset" />
        <PasswordInput {...field('password', 'Temporary password')} helperText="Use at least 8 characters." autoComplete="new-password" data-modal-primary-focus />
        <PasswordInput {...field('confirmPassword', 'Confirm temporary password')} autoComplete="new-password" />
      </Stack>
    </Modal>
  );
}

/**
 * A transactional modal, not a danger one: deactivating can be undone, and
 * carbon-website components/modal/usage.mdx keeps danger modals for
 * destructive or irreversible actions.
 */
function DeactivateModal({ target, onClose, onDone }) {
  const open = !!target;
  const { error, busy, run } = useForm('deactivate', open, {});
  return (
    <Modal
      open={open}
      size="xs"
      modalLabel="Users"
      modalHeading={target ? `Deactivate ${target.displayName}?` : 'Deactivate user?'}
      primaryButtonText={busy ? 'Deactivating…' : 'Deactivate'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() =>
        run(async () => {
          await api.setUserActive(target.id, false);
          onDone(target);
        })
      }
    >
      <Stack gap={5}>
        <p className="granite-type-body-01">
          They are signed out and can’t sign in. Their tasks, comments and time stay as they are. You can reactivate them at any time.
        </p>
        <FormError error={error} title="Not deactivated" />
      </Stack>
    </Modal>
  );
}
