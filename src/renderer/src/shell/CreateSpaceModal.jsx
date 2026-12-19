import { useEffect, useState } from 'react';
import { Checkbox, InlineNotification, Modal, RadioButton, RadioButtonGroup, Stack, TextInput } from '@carbon/react';
import { api } from '../api.js';

export default function CreateSpaceModal({ open, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState('internal');
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setKind('internal');
      setIsPrivate(false);
      setError(null);
      setBusy(false);
    }
  }, [open]);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const space = await api.createSpace({ name, kind, isPrivate });
      onCreated(space);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      modalHeading="Create a space"
      modalLabel="Spaces"
      primaryButtonText={busy ? 'Creating…' : 'Create space'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !name.trim()}
      shouldSubmitOnEnter
      onRequestClose={onClose}
      onRequestSubmit={submit}
      size="sm"
    >
      <Stack gap={6}>
        <p className="granite-type-body-01">
          A space holds the folders and projects for one client or one internal area, such as Marketing.
        </p>
        {error && !error.field && (
          <InlineNotification kind="error" title="Could not create the space" subtitle={error.message} lowContrast hideCloseButton />
        )}
        <TextInput
          id="space-name"
          data-modal-primary-focus
          labelText="Name"
          placeholder="Northwind"
          value={name}
          onChange={(e) => setName(e.target.value)}
          invalid={error?.field === 'name'}
          invalidText={error?.field === 'name' ? error.message : undefined}
        />
        <RadioButtonGroup legendText="Type" name="space-kind" valueSelected={kind} onChange={(value) => setKind(value)}>
          <RadioButton id="space-kind-internal" labelText="Internal" value="internal" />
          <RadioButton id="space-kind-client" labelText="Client" value="client" />
        </RadioButtonGroup>
        <Checkbox
          id="space-private"
          labelText="Private: only people I add can see it"
          checked={isPrivate}
          onChange={(_e, { checked }) => setIsPrivate(checked)}
        />
      </Stack>
    </Modal>
  );
}
