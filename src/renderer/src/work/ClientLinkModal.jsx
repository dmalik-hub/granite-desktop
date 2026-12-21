import { useEffect, useState } from 'react';
import { ComboBox, Loading, Modal, Stack } from '@carbon/react';
import { api } from '../api.js';
import { FormError } from '../shell/useForm.jsx';

/** "Client…" on a space or project: choose which client it is for, or clear it. */
export default function ClientLinkModal({ place, onClose, onDone }) {
  const [info, setInfo] = useState(null);
  const [client, setClient] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .placeClient({ type: place.type, id: place.id })
      .then((d) => {
        setInfo(d);
        setClient(d.client ? d.choices.find((c) => c.id === d.client.id) : null);
      })
      .catch(setError);
  }, [place.type, place.id]);

  const submit = async () => {
    if (busy || !info) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await api.setPlaceClient({ type: place.type, id: place.id }, client?.id ?? null));
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const helper = !info?.choices.length
    ? 'There are no clients yet. Add them on the Clients page.'
    : place.type === 'space'
      ? 'Projects in this space are for this client too, unless they have their own.'
      : info.inherited
        ? `Leave empty to use the space’s client, ${info.inherited.name}.`
        : 'Leave empty if this project is not for a client.';

  return (
    <Modal
      open
      size="sm"
      modalLabel={place.name}
      modalHeading={`Choose the client for this ${place.type}`}
      primaryButtonText={busy ? 'Saving…' : 'Save'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !info}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        <FormError error={error && { message: error.message }} title={info ? 'Not saved' : 'Could not load clients'} />
        {info ? (
          <ComboBox
            id="place-client"
            titleText="Client"
            placeholder="Choose a client"
            helperText={helper}
            items={info.choices}
            itemToString={(c) => c?.name ?? ''}
            shouldFilterItem={({ item, inputValue }) => matches(item.name, inputValue, client?.name)}
            selectedItem={client}
            onChange={({ selectedItem }) => setClient(selectedItem ?? null)}
            autoAlign
          />
        ) : (
          !error && <Loading withOverlay={false} small description="Loading clients" />
        )}
      </Stack>
    </Modal>
  );
}

/** ComboBox filter: contains the typed text; shows everything while the current choice is untouched. */
export const matches = (label, typed, current) =>
  !typed || typed === current || label.toLowerCase().includes(typed.toLowerCase());
