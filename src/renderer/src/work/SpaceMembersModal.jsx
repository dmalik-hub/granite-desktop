import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  ComboBox,
  ContainedList,
  ContainedListItem,
  Dropdown,
  IconButton,
  InlineNotification,
  Loading,
  Modal,
  Select,
  SelectItem,
  Stack
} from '@carbon/react';
import { Close } from '@carbon/icons-react';
import { api } from '../api.js';

export const ACCESS_LABELS = { view: 'Can view', comment: 'Can comment', edit: 'Can edit', full: 'Full access' };
const LEVELS = Object.keys(ACCESS_LABELS);
const GUEST_LEVELS = ['view', 'comment'];

/**
 * Who can open a space and what they can do in it. Changes save as they are
 * made, so the only footer button is Done. The member list is Carbon's
 * disclosed contained list (carbon-website components/contained-list/usage.mdx:
 * lists in a temporary, elevated context, with inline actions in each row).
 */
export default function SpaceMembersModal({ space, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(null);
  const [level, setLevel] = useState('edit');
  const [busy, setBusy] = useState(false);

  const apply = useCallback(
    async (fn) => {
      setBusy(true);
      setError(null);
      try {
        setData(await fn());
        onChanged?.();
      } catch (e) {
        setError(e);
      }
      setBusy(false);
    },
    [onChanged]
  );

  useEffect(() => {
    api.spaceMembers(space.id).then(setData).catch(setError);
  }, [space.id]);

  const levelsFor = (person) => (person?.roleKey === 'guest' ? GUEST_LEVELS : LEVELS);
  const addLevels = levelsFor(adding);
  const addLevel = addLevels.includes(level) ? level : addLevels.at(-1);

  return (
    <Modal
      open
      size="md"
      modalLabel={space.name}
      modalHeading="Members and access"
      primaryButtonText="Done"
      onRequestClose={onClose}
      onRequestSubmit={onClose}
    >
      {!data ? (
        error ? (
          <InlineNotification kind="error" title="Could not load members" subtitle={error.message} lowContrast hideCloseButton />
        ) : (
          <Loading withOverlay={false} small description="Loading members" />
        )
      ) : (
        <Stack gap={6}>
          <p className="granite-type-body-01">
            {data.space.isPrivate
              ? 'This space is private: only the people listed here can open it.'
              : 'Everyone except guests can open this space and work in it. Add people here to give them another access level, or to let a guest in.'}{' '}
            Guests can only view or comment.
          </p>
          {error && (
            <InlineNotification kind="error" title="Not saved" subtitle={error.message} lowContrast onCloseButtonClick={() => setError(null)} />
          )}

          <Stack gap={5}>
            <ComboBox
              id="members-add-person"
              titleText="Add a person"
              placeholder="Choose a person"
              items={data.others}
              itemToString={(u) => (u ? `${u.displayName} (${u.roleName})` : '')}
              selectedItem={adding}
              onChange={({ selectedItem }) => setAdding(selectedItem ?? null)}
              autoAlign
            />
            <Select id="members-add-level" labelText="Access" value={addLevel} onChange={(e) => setLevel(e.target.value)}>
              {addLevels.map((l) => (
                <SelectItem key={l} value={l} text={ACCESS_LABELS[l]} />
              ))}
            </Select>
            <div>
              <Button
                kind="tertiary"
                disabled={!adding || busy}
                onClick={() =>
                  apply(async () => {
                    const next = await api.addSpaceMember(space.id, adding.id, addLevel);
                    setAdding(null);
                    return next;
                  })
                }
              >
                Add to space
              </Button>
            </div>
          </Stack>

          <ContainedList kind="disclosed" label={`People in this space (${data.members.length})`} size="lg">
            {data.members.map((m) => (
              <ContainedListItem
                key={m.id}
                action={
                  <div className="granite-members__actions">
                    <Dropdown
                      id={`members-level-${m.id}`}
                      type="inline"
                      size="sm"
                      titleText={`Access for ${m.displayName}`}
                      hideLabel
                      label={ACCESS_LABELS[m.accessLevel]}
                      items={levelsFor(m)}
                      itemToString={(l) => ACCESS_LABELS[l] ?? ''}
                      selectedItem={m.accessLevel}
                      disabled={busy}
                      autoAlign
                      onChange={({ selectedItem }) =>
                        selectedItem && selectedItem !== m.accessLevel && apply(() => api.updateSpaceMember(space.id, m.id, selectedItem))
                      }
                    />
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Remove ${m.displayName}`}
                      align="left"
                      disabled={busy}
                      onClick={() => apply(() => api.removeSpaceMember(space.id, m.id))}
                    >
                      <Close />
                    </IconButton>
                  </div>
                }
              >
                {m.displayName}
                <span className="granite-muted">{m.id === data.you ? ` (you, ${m.roleName})` : ` (${m.roleName})`}</span>
              </ContainedListItem>
            ))}
          </ContainedList>
        </Stack>
      )}
    </Modal>
  );
}
