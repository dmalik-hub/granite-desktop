import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Column,
  DataTable,
  DataTableSkeleton,
  Grid,
  InlineLoading,
  InlineNotification,
  Modal,
  NumberInput,
  OverflowMenu,
  OverflowMenuItem,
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
  TextInput,
  Toggle
} from '@carbon/react';
import { FolderOpen } from '@carbon/icons-react';
import { api } from '../api.js';

const HEADERS = [
  { key: 'createdAt', header: 'Made' },
  { key: 'kind', header: 'Kind' },
  { key: 'createdBy', header: 'By' },
  { key: 'contents', header: 'Contents' },
  { key: 'size', header: 'Size' },
  { key: 'appVersion', header: 'Granite version' }
];

const KIND_LABELS = { manual: 'Manual', auto: 'Automatic', 'before-restore': 'Before a restore' };

const when = (iso) => (iso ? new Date(iso).toLocaleString() : '');

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Settings > Backup (Owner and Admin, permission backup.manage).
 * Carbon usage followed (carbon-website, src/pages):
 * - components/button/usage.mdx: one primary button per page ("Back up now");
 *   other actions are tertiary or ghost.
 * - components/toggle/usage.mdx: a toggle for a setting that applies right away.
 * - components/data-table/usage.mdx: toolbar action and row overflow menu.
 * - components/modal/usage.mdx, "Danger modal": restoring replaces all data,
 *   so it is confirmed in a danger modal.
 * - Form layout as in AccountTab (patterns/forms-pattern): one column, 32px
 *   between fields (Stack gap 7), 48px between groups (Stack gap 9).
 */
export default function BackupTab() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [running, setRunning] = useState(false);
  const [restore, setRestore] = useState(null); // backup details + token

  const load = useCallback(() => {
    api.backupState().then(setState).catch(setError);
  }, []);
  useEffect(() => {
    load();
    return window.granite?.onMenuCommand(({ command }) => {
      if (command === 'backup-changed') load();
    });
  }, [load]);

  const act = async (fn, success) => {
    setError(null);
    try {
      const result = await fn();
      if (success) setNotice(typeof success === 'function' ? success(result) : success);
      load();
      return result;
    } catch (e) {
      setNotice(null);
      setError(e);
      return null;
    }
  };

  const backUpNow = async () => {
    setRunning(true);
    await act(api.runBackup, (r) => ({ title: 'Backup saved', subtitle: r.fileName, fileName: r.fileName }));
    setRunning(false);
  };

  const update = (patch) => act(() => api.updateBackup(patch));

  const offerRestore = async (fn) => {
    const offer = await act(fn);
    if (offer) setRestore(offer);
  };

  if (!state) {
    return error ? (
      <InlineNotification kind="error" title="Could not load backups" subtitle={error.message} hideCloseButton />
    ) : (
      <DataTableSkeleton headers={HEADERS} columnCount={HEADERS.length} rowCount={3} showHeader={false} />
    );
  }

  const rows = state.backups.map((b) => ({
    id: b.fileName,
    createdAt: when(b.createdAt),
    kind: KIND_LABELS[b.kind],
    createdBy: b.createdBy ?? (b.kind === 'auto' ? 'Granite' : ''),
    contents: `${plural(b.spaces, 'space')}, ${plural(b.tasks, 'task')}, ${plural(b.files, 'file')}`,
    size: formatSize(b.size),
    appVersion: b.appVersion ?? ''
  }));

  return (
    <Stack gap={9}>
      {notice && (
        <InlineNotification kind="success" title={notice.title} subtitle={notice.subtitle} lowContrast onCloseButtonClick={() => setNotice(null)} />
      )}
      {error && (
        <InlineNotification kind="error" title="That didn’t work" subtitle={error.message} lowContrast onCloseButtonClick={() => setError(null)} />
      )}

      <Grid>
        <Column sm={4} md={6} lg={8}>
          <Stack gap={9}>
            <section aria-labelledby="backup-now-heading">
              <Stack gap={7}>
                <div>
                  <h2 id="backup-now-heading" className="granite-type-heading-03">
                    Back up now
                  </h2>
                  <p className="granite-type-body-01 granite-muted">
                    Saves everything in Granite in one backup file: spaces, tasks, docs, goals, time, users and attachments.
                  </p>
                </div>
                <p className="granite-type-body-01">
                  {state.lastBackup ? `Last backup: ${when(state.lastBackup.createdAt)}.` : 'No backup made yet.'}
                  {state.lastRestore ? ` Last restore: ${when(state.lastRestore.at)}, from the backup of ${when(state.lastRestore.createdAt)}.` : ''}
                </p>
                <div>
                  {running ? (
                    <InlineLoading status="active" description="Backing up…" />
                  ) : (
                    <Button onClick={backUpNow}>Back up now</Button>
                  )}
                </div>
              </Stack>
            </section>

            <section aria-labelledby="backup-auto-heading">
              <Stack gap={7}>
                <div>
                  <h2 id="backup-auto-heading" className="granite-type-heading-03">
                    Automatic backups
                  </h2>
                  <p className="granite-type-body-01 granite-muted">
                    Granite backs up by itself while it is open. If a backup is missed because Granite was closed, it runs soon after you open Granite.
                  </p>
                </div>
                {state.lastError && (
                  <InlineNotification
                    kind="error"
                    title="The last automatic backup failed"
                    subtitle={`${when(state.lastError.at)}: ${state.lastError.message}`}
                    lowContrast
                    hideCloseButton
                  />
                )}
                <Toggle
                  id="backup-auto"
                  labelText="Back up automatically"
                  labelA="Off"
                  labelB="On"
                  toggled={state.auto}
                  onToggle={(on) => update({ auto: on })}
                />
                {state.auto && (
                  <>
                    <Select
                      id="backup-frequency"
                      labelText="How often"
                      value={state.frequency}
                      onChange={(e) => update({ frequency: e.target.value })}
                      helperText={state.nextAutoAt ? `Next backup: ${Date.parse(state.nextAutoAt) <= Date.now() ? 'in the next few minutes' : when(state.nextAutoAt)}.` : undefined}
                    >
                      <SelectItem value="daily" text="Every day" />
                      <SelectItem value="weekly" text="Every week" />
                    </Select>
                    <KeepInput value={state.keep} onSave={(keep) => update({ keep })} />
                  </>
                )}
              </Stack>
            </section>

            <section aria-labelledby="backup-folder-heading">
              <Stack gap={7}>
                <div>
                  <h2 id="backup-folder-heading" className="granite-type-heading-03">
                    Backup folder
                  </h2>
                  <p className="granite-type-body-01 granite-muted">
                    For the best protection, choose a folder on another drive, a USB drive or a synced folder such as OneDrive.
                  </p>
                </div>
                {state.folderError && (
                  <InlineNotification kind="warning" title="Can’t open the backup folder" subtitle={state.folderError} lowContrast hideCloseButton />
                )}
                <TextInput id="backup-folder" labelText="Folder" value={state.folder} readOnly />
                <div className="granite-inline-actions">
                  <Button kind="tertiary" onClick={() => act(api.chooseBackupFolder)}>
                    Change folder…
                  </Button>
                  <Button kind="ghost" renderIcon={FolderOpen} onClick={() => act(api.openBackupFolder)}>
                    Open folder
                  </Button>
                  {!state.isDefaultFolder && (
                    <Button kind="ghost" onClick={() => act(api.useDefaultBackupFolder)}>
                      Use the default folder
                    </Button>
                  )}
                </div>
              </Stack>
            </section>
          </Stack>
        </Column>
      </Grid>

      <DataTable rows={rows} headers={HEADERS}>
        {({ rows: tableRows, headers, getHeaderProps, getRowProps, getTableProps, getToolbarProps, getTableContainerProps }) => (
          <TableContainer
            title="Restore"
            description="Backups in the backup folder, newest first. Restoring replaces everything in Granite with the backup."
            {...getTableContainerProps()}
          >
            <TableToolbar {...getToolbarProps()} aria-label="Backups toolbar">
              <TableToolbarContent>
                <Button kind="tertiary" onClick={() => offerRestore(api.pickRestore)}>
                  Restore from file…
                </Button>
              </TableToolbarContent>
            </TableToolbar>
            <Table {...getTableProps()} aria-label="Backups">
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader key={header.key} {...getHeaderProps({ header })}>
                      {header.header}
                    </TableHeader>
                  ))}
                  <TableHeader aria-label="Actions" />
                </TableRow>
              </TableHead>
              <TableBody>
                {tableRows.map((row) => (
                  <TableRow key={row.id} {...getRowProps({ row })}>
                    {row.cells.map((cell) => (
                      <TableCell key={cell.id}>{cell.value}</TableCell>
                    ))}
                    <TableCell className="cds--table-column-menu">
                      <OverflowMenu size="sm" flipped aria-label="Backup actions" iconDescription="Backup actions">
                        <OverflowMenuItem itemText="Restore…" onClick={() => offerRestore(() => api.inspectBackup(row.id))} />
                        <OverflowMenuItem itemText="Show in folder" onClick={() => act(() => api.showBackup(row.id))} />
                      </OverflowMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {!tableRows.length && (
              <p className="granite-type-body-01 granite-muted granite-table-empty">
                There are no backups in this folder yet. To restore a backup kept somewhere else, select Restore from file.
              </p>
            )}
          </TableContainer>
        )}
      </DataTable>

      <RestoreModal backup={restore} onClose={() => setRestore(null)} />
    </Stack>
  );
}

/** How many automatic backups to keep; saved when the value is valid. */
function KeepInput({ value, onSave }) {
  const [keep, setKeep] = useState(value);
  useEffect(() => setKeep(value), [value]);
  const valid = Number.isInteger(Number(keep)) && keep >= 1 && keep <= 100;
  return (
    <NumberInput
      id="backup-keep"
      label="Automatic backups to keep"
      helperText="When there are more, the oldest automatic backups are deleted. Backups you make yourself are always kept."
      min={1}
      max={100}
      step={1}
      value={keep}
      invalid={!valid}
      invalidText="Enter a number from 1 to 100."
      onChange={(_e, { value: next }) => {
        const n = Number(next);
        setKeep(n);
        if (Number.isInteger(n) && n >= 1 && n <= 100 && n !== value) onSave(n);
      }}
    />
  );
}

/**
 * Restoring replaces all data, so Carbon's danger modal confirms it
 * (carbon-website components/modal/usage.mdx, "Danger modal"), with
 * guidance on what will happen (patterns/common-actions, "Delete").
 */
function RestoreModal({ backup, onClose }) {
  const [status, setStatus] = useState('inactive');
  const [error, setError] = useState(null);
  useEffect(() => {
    if (backup) {
      setStatus('inactive');
      setError(null);
    }
  }, [backup]);

  const submit = async () => {
    setStatus('active');
    setError(null);
    try {
      await api.restoreBackup(backup.token);
      setStatus('finished');
    } catch (e) {
      setError(e);
      setStatus('inactive');
    }
  };

  return (
    <Modal
      open={!!backup}
      danger
      size="sm"
      modalLabel="Restore"
      modalHeading="Restore this backup?"
      primaryButtonText="Restore and restart"
      secondaryButtonText="Cancel"
      loadingStatus={status}
      loadingDescription={status === 'finished' ? 'Restarting Granite…' : 'Restoring…'}
      preventCloseOnClickOutside
      onRequestClose={status === 'inactive' ? onClose : () => {}}
      onRequestSubmit={submit}
    >
      {backup && (
        <Stack gap={5}>
          <p className="granite-type-body-01">
            Everything in Granite now is replaced by this backup: spaces, tasks, docs, goals, time, users and attachments. Work done since the backup was made is removed.
          </p>
          <p className="granite-type-body-01">
            Granite first saves a backup of what you have now (“Before a restore”), so you can go back to it. Then Granite restarts. Everyone signs in with the usernames and passwords in the backup.
          </p>
          <dl className="granite-type-body-01 granite-facts">
            <dt className="granite-type-heading-compact-01">Backup</dt>
            <dd>{backup.fileName}</dd>
            <dt className="granite-type-heading-compact-01">Made</dt>
            <dd>
              {when(backup.createdAt)}
              {backup.appVersion ? ` with Granite ${backup.appVersion}` : ''}
              {backup.createdBy ? ` by ${backup.createdBy}` : ''}
            </dd>
            <dt className="granite-type-heading-compact-01">Contains</dt>
            <dd>
              {backup.workspace ? `${backup.workspace}: ` : ''}
              {plural(backup.users, 'user')}, {plural(backup.spaces, 'space')}, {plural(backup.tasks, 'task')}, {plural(backup.files, 'attachment')}
            </dd>
          </dl>
          {error && <InlineNotification kind="error" title="Not restored" subtitle={error.message} lowContrast hideCloseButton />}
        </Stack>
      )}
    </Modal>
  );
}
