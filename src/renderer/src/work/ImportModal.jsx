// Import tasks from a CSV file into a project (step 3, part 4):
// choose the file, match its columns to task fields, import, see errors.
import { useState } from 'react';
import {
  Button,
  InlineNotification,
  Modal,
  Select,
  SelectItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow
} from '@carbon/react';
import { DocumentImport } from '@carbon/icons-react';
import { api } from '../api.js';

export default function ImportModal({ projectId, title, onClose, onImported }) {
  const [file, setFile] = useState(null); // preview from the main process
  const [mapping, setMapping] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    setError(null);
    try {
      const preview = await api.pickImport(projectId);
      if (!preview) return;
      setFile(preview);
      setMapping(preview.mapping);
      setResult(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const run = async () => {
    if (mapping.title === undefined) return setError('Match a column to “Task name”.');
    setBusy(true);
    setError(null);
    try {
      const r = await api.importTasks(file.token, mapping);
      setResult(r);
      onImported();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const step = result ? 'done' : file ? 'map' : 'pick';

  return (
    <Modal
      open
      size="lg"
      modalHeading={`Import tasks into ${title}`}
      primaryButtonText={step === 'done' ? 'Done' : step === 'map' ? (busy ? 'Importing…' : `Import ${file.rowCount} ${file.rowCount === 1 ? 'row' : 'rows'}`) : 'Choose CSV file…'}
      primaryButtonDisabled={busy}
      secondaryButtonText={step === 'done' ? undefined : 'Cancel'}
      onRequestClose={onClose}
      onRequestSubmit={step === 'done' ? onClose : step === 'map' ? run : choose}
      hasScrollingContent={step === 'map'}
    >
      <Stack gap={5}>
        {error && <InlineNotification kind="error" title="Import problem" subtitle={error} lowContrast onClose={() => setError(null)} />}

        {step === 'pick' && (
          <>
            <p className="granite-type-body-01">
              Pick a CSV file, for example one exported from Excel, Google Sheets or ClickUp. The first row must hold the column names. Each other row becomes a
              task in this project.
            </p>
            <p className="granite-type-body-compact-01 granite-muted">
              Status matches this space’s status names. Priority can be Urgent, High, Normal, Low or 1 to 4. Assignees match usernames or display names,
              separated by commas. Dates can be 2026-12-31 or 12/31/2026.
            </p>
          </>
        )}

        {step === 'map' && (
          <>
            <p className="granite-type-body-01">
              <DocumentImport size={16} aria-hidden="true" /> {file.fileName}: {file.rowCount} {file.rowCount === 1 ? 'row' : 'rows'}.
              {' '}
              <Button kind="ghost" size="sm" onClick={choose}>
                Choose another file
              </Button>
            </p>
            {file.tooMany && (
              <InlineNotification kind="warning" title="Large file" subtitle={`Only the first ${file.rowCount} rows will be imported.`} lowContrast hideCloseButton />
            )}
            <h3 className="granite-type-heading-compact-01">Match columns to task fields</h3>
            <div className="granite-import-map">
              {Object.entries(file.fields).map(([field, label]) => (
                <Select
                  key={field}
                  id={`map-${field}`}
                  labelText={field === 'title' ? `${label} (required)` : label}
                  value={mapping[field] ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setMapping((m) => {
                      const next = { ...m };
                      if (v === '') delete next[field];
                      else next[field] = Number(v);
                      return next;
                    });
                  }}
                >
                  <SelectItem value="" text="Don’t import" />
                  {file.headers.map((h, i) => (
                    <SelectItem key={i} value={i} text={h} />
                  ))}
                </Select>
              ))}
            </div>
            <TableContainer title="First rows of the file">
              <Table size="sm" aria-label="First rows of the file">
                <TableHead>
                  <TableRow>
                    {file.headers.map((h, i) => (
                      <TableHeader key={i}>{h}</TableHeader>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {file.sample.map((row, r) => (
                    <TableRow key={r}>
                      {file.headers.map((_, i) => (
                        <TableCell key={i}>{row[i] ?? ''}</TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}

        {step === 'done' && (
          <>
            <InlineNotification
              kind={result.errors.length ? 'warning' : 'success'}
              title={`${result.created} ${result.created === 1 ? 'task' : 'tasks'} imported`}
              subtitle={result.errors.length ? `${result.errors.length} ${result.errors.length === 1 ? 'row was' : 'rows were'} skipped.` : 'Every row was imported.'}
              lowContrast
              hideCloseButton
            />
            {result.errors.length > 0 && (
              <TableContainer title="Skipped rows">
                <Table size="sm" aria-label="Skipped rows">
                  <TableHead>
                    <TableRow>
                      <TableHeader>Row</TableHeader>
                      <TableHeader>Problem</TableHeader>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {result.errors.slice(0, 100).map((e) => (
                      <TableRow key={e.row}>
                        <TableCell>{e.row}</TableCell>
                        <TableCell>{e.message}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </>
        )}
      </Stack>
    </Modal>
  );
}
