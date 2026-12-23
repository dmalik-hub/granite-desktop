import { useEffect, useState } from 'react';
import { Checkbox, Modal, RadioButton, RadioButtonGroup, SkeletonText, Stack } from '@carbon/react';
import { FormError } from '../shell/useForm.jsx';
import { api } from '../api.js';

/** A space's own time tracking settings. */
export default function SpaceTimeModal({ space, onClose, onDone }) {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.spaceTime(space.id).then(setSettings).catch(setError);
  }, [space.id]);
  const billable = settings?.billableDefault;
  return (
    <Modal
      open
      size="sm"
      modalHeading="Time tracking"
      modalLabel={space.name}
      primaryButtonText={busy ? 'Saving…' : 'Save'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !settings}
      onRequestClose={onClose}
      onRequestSubmit={async () => {
        setBusy(true);
        try {
          onDone(await api.updateSpaceTime(space.id, settings));
        } catch (e) {
          setError(e);
          setBusy(false);
        }
      }}
    >
      <Stack gap={6}>
        <FormError error={error} title="Settings not saved" />
        {!settings && !error && <SkeletonText paragraph lineCount={3} />}
        {settings && (
          <>
            <Checkbox
              id="space-time-on"
              labelText="Track time in this space"
              helperText="Turning it off keeps the time already tracked."
              checked={settings.timeTracking}
              onChange={(_, { checked }) => setSettings((s) => ({ ...s, timeTracking: checked }))}
            />
            <RadioButtonGroup
              legendText="New time in this space starts as"
              name="space-time-billable"
              orientation="vertical"
              valueSelected={billable === null ? 'workspace' : billable ? 'yes' : 'no'}
              onChange={(v) => setSettings((s) => ({ ...s, billableDefault: v === 'workspace' ? null : v === 'yes' }))}
            >
              <RadioButton
                id="space-time-workspace"
                value="workspace"
                labelText={`Same as the workspace (${settings.workspaceDefault ? 'billable' : 'not billable'})`}
              />
              <RadioButton id="space-time-yes" value="yes" labelText="Billable" />
              <RadioButton id="space-time-no" value="no" labelText="Not billable" />
            </RadioButtonGroup>
          </>
        )}
      </Stack>
    </Modal>
  );
}
