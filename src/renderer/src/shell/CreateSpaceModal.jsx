import { useEffect, useState } from 'react';
import { Checkbox, ComboBox, InlineNotification, Modal, RadioButton, RadioButtonGroup, Stack, TextInput } from '@carbon/react';
import { api } from '../api.js';
import { matches } from '../work/ClientLinkModal.jsx';

export default function CreateSpaceModal({ user, open, onClose, onCreated }) {
  const canSeeClients = user.permissions.includes('clients.view');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('internal');
  const [client, setClient] = useState(null);
  const [clients, setClients] = useState([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setKind('internal');
      setClient(null);
      if (canSeeClients) api.clientChoices().then(setClients).catch(() => setClients([]));
      setIsPrivate(false);
      setError(null);
      setBusy(false);
    }
  }, [open, canSeeClients]);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const space = await api.createSpace({ name, kind, clientId: client?.id, isPrivate });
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
        {kind === 'client' && canSeeClients && (
          <ComboBox
            id="space-client"
            titleText="Client (optional)"
            placeholder="Choose a client"
            helperText={clients.length ? 'You can link or change the client later.' : 'There are no clients yet. Add them on the Clients page, then link this space.'}
            items={clients}
            itemToString={(c) => c?.name ?? ''}
            shouldFilterItem={({ item, inputValue }) => matches(item.name, inputValue, client?.name)}
            selectedItem={client}
            onChange={({ selectedItem }) => setClient(selectedItem ?? null)}
            invalid={error?.field === 'clientId'}
            invalidText={error?.field === 'clientId' ? error.message : undefined}
            autoAlign
          />
        )}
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
