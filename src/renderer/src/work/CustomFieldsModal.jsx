import { useState } from 'react';
import {
  Button,
  IconButton,
  InlineNotification,
  Modal,
  NumberInput,
  Select,
  SelectItem,
  Stack,
  StructuredListBody,
  StructuredListCell,
  StructuredListHead,
  StructuredListRow,
  StructuredListWrapper,
  Tag,
  TextInput
} from '@carbon/react';
import { Add, Edit, TrashCan } from '@carbon/icons-react';
import { FIELD_TYPE_LABELS } from './FieldValue.jsx';
import { api } from '../api.js';

/** Carbon Tag types offered as option colours (text contrast is handled by Carbon). */
const COLORS = [
  ['gray', 'Gray'],
  ['cool-gray', 'Cool gray'],
  ['warm-gray', 'Warm gray'],
  ['red', 'Red'],
  ['magenta', 'Magenta'],
  ['purple', 'Purple'],
  ['blue', 'Blue'],
  ['cyan', 'Cyan'],
  ['teal', 'Teal'],
  ['green', 'Green']
];

const WHERE = { workspace: 'Whole workspace', space: 'Space', folder: 'Folder', project: 'Project' };

/**
 * Lists the custom fields used at a space, folder or project and lets people
 * with custom_fields.manage add, edit and delete them.
 *
 * locations: [{ type, id, name }] from the narrowest (this page) outwards.
 */
export default function CustomFieldsModal({ open, fields, locations, canManageWorkspace, onClose, onChanged }) {
  const [editing, setEditing] = useState(null); // null = list, {} = new, field = edit
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState(null);

  const close = () => {
    setEditing(null);
    setConfirm(null);
    setError(null);
    onClose();
  };

  if (!open) return null;

  if (editing) {
    return (
      <FieldForm
        field={editing.id ? editing : null}
        locations={locations.filter((l) => l.type !== 'workspace' || canManageWorkspace)}
        onCancel={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
    );
  }

  if (confirm) {
    return (
      <Modal
        open
        danger
        size="sm"
        modalHeading={`Delete ${confirm.name}?`}
        modalLabel="Custom fields"
        primaryButtonText="Delete field"
        secondaryButtonText="Cancel"
        onRequestClose={() => setConfirm(null)}
        onRequestSubmit={async () => {
          try {
            await api.deleteField(confirm.id);
            setConfirm(null);
            onChanged();
          } catch (e) {
            setError(e.message);
            setConfirm(null);
          }
        }}
      >
        <p className="granite-type-body-01">The value of this field on every task will be deleted too. This cannot be undone.</p>
      </Modal>
    );
  }

  const label = (f) => (f.location === 'workspace' ? WHERE.workspace : `${WHERE[f.location]}: ${locationName(f, locations)}`);

  return (
    <Modal
      open
      size="md"
      passiveModal
      modalHeading="Custom fields"
      modalLabel={locations[0]?.name}
      onRequestClose={close}
    >
      <Stack gap={5}>
        <p className="granite-type-body-01">
          Fields add your own columns to tasks, like a budget, a channel or an approval box. A field set on a space applies to every
          folder and project in it.
        </p>
        {error && <InlineNotification kind="error" title="Could not delete" subtitle={error} lowContrast onClose={() => setError(null)} />}
        {fields.length ? (
          <StructuredListWrapper aria-label="Custom fields" isCondensed>
            <StructuredListHead>
              <StructuredListRow head>
                <StructuredListCell head>Name</StructuredListCell>
                <StructuredListCell head>Type</StructuredListCell>
                <StructuredListCell head>Applies to</StructuredListCell>
                <StructuredListCell head>
                  <span className="cds--visually-hidden">Actions</span>
                </StructuredListCell>
              </StructuredListRow>
            </StructuredListHead>
            <StructuredListBody>
              {fields.map((f) => (
                <StructuredListRow key={f.id}>
                  <StructuredListCell>{f.name}</StructuredListCell>
                  <StructuredListCell>{FIELD_TYPE_LABELS[f.type]}</StructuredListCell>
                  <StructuredListCell>{label(f)}</StructuredListCell>
                  <StructuredListCell className="granite-row-actions">
                    <IconButton kind="ghost" size="sm" label={`Edit ${f.name}`} align="left" onClick={() => setEditing(f)}>
                      <Edit />
                    </IconButton>
                    <IconButton kind="ghost" size="sm" label={`Delete ${f.name}`} align="left" onClick={() => setConfirm(f)}>
                      <TrashCan />
                    </IconButton>
                  </StructuredListCell>
                </StructuredListRow>
              ))}
            </StructuredListBody>
          </StructuredListWrapper>
        ) : (
          <p className="granite-muted">No custom fields here yet.</p>
        )}
        <div>
          <Button kind="tertiary" size="md" renderIcon={Add} onClick={() => setEditing({})}>
            Add field
          </Button>
        </div>
      </Stack>
    </Modal>
  );
}

function locationName(field, locations) {
  const id = field.projectId ?? field.folderId ?? field.spaceId;
  return locations.find((l) => l.id === id)?.name ?? 'elsewhere';
}

function FieldForm({ field, locations, onCancel, onSaved }) {
  const [name, setName] = useState(field?.name ?? '');
  const [type, setType] = useState(field?.type ?? 'text');
  const [where, setWhere] = useState(`${locations[0].type}:${locations[0].id ?? ''}`);
  const [description, setDescription] = useState(field?.description ?? '');
  const [currency, setCurrency] = useState(field?.settings?.currency ?? 'USD');
  const [precision, setPrecision] = useState(field?.settings?.precision ?? 0);
  const [max, setMax] = useState(field?.settings?.max ?? 5);
  const [options, setOptions] = useState(
    field?.options?.length ? field.options : [{ label: '', color: 'blue' }, { label: '', color: 'green' }]
  );
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const hasOptions = type === 'dropdown' || type === 'labels';

  const submit = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    const settings = { currency, precision: Number(precision), max: Number(max) };
    try {
      if (field) {
        await api.updateField(field.id, { name, description, settings, ...(hasOptions ? { options } : {}) });
      } else {
        const [locType, locId] = where.split(':');
        await api.createField({ location: { type: locType, id: locId || null }, name, type, description, settings, options });
      }
      onSaved();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const setOption = (i, patch) => setOptions((all) => all.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  return (
    <Modal
      open
      size="md"
      modalHeading={field ? `Edit ${field.name}` : 'Add a custom field'}
      modalLabel="Custom fields"
      primaryButtonText={busy ? 'Saving…' : field ? 'Save' : 'Add field'}
      secondaryButtonText="Back"
      primaryButtonDisabled={busy || !name.trim()}
      onRequestClose={onCancel}
      onSecondarySubmit={onCancel}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {error && !['name', 'currency', 'precision', 'max'].includes(error.field) && (
          <InlineNotification kind="error" title="Could not save" subtitle={error.message} lowContrast hideCloseButton />
        )}
        <TextInput
          id="field-name"
          data-modal-primary-focus
          labelText="Field name"
          placeholder="Budget"
          value={name}
          onChange={(e) => setName(e.target.value)}
          invalid={error?.field === 'name'}
          invalidText={error?.field === 'name' ? error.message : undefined}
        />
        <Select
          id="field-type"
          labelText="Type"
          value={type}
          disabled={!!field}
          helperText={field ? 'The type cannot change once values are stored.' : undefined}
          onChange={(e) => setType(e.target.value)}
        >
          {Object.entries(FIELD_TYPE_LABELS).map(([k, v]) => (
            <SelectItem key={k} value={k} text={v} />
          ))}
        </Select>
        {!field && (
          <Select id="field-where" labelText="Applies to" value={where} onChange={(e) => setWhere(e.target.value)}>
            {locations.map((l) => (
              <SelectItem
                key={`${l.type}:${l.id ?? ''}`}
                value={`${l.type}:${l.id ?? ''}`}
                text={l.type === 'workspace' ? 'Whole workspace' : `${WHERE[l.type]}: ${l.name}`}
              />
            ))}
          </Select>
        )}
        {type === 'money' && (
          <TextInput
            id="field-currency"
            labelText="Currency"
            helperText="3-letter code, like USD, EUR or SAR"
            maxLength={3}
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            invalid={error?.field === 'currency'}
            invalidText={error?.field === 'currency' ? error.message : undefined}
          />
        )}
        {type === 'number' && (
          <NumberInput id="field-precision" label="Decimal places" min={0} max={4} value={precision} onChange={(_e, { value }) => setPrecision(value)} />
        )}
        {type === 'rating' && (
          <NumberInput id="field-max" label="Highest rating" min={1} max={10} value={max} onChange={(_e, { value }) => setMax(value)} />
        )}
        {hasOptions && (
          <fieldset className="granite-options">
            <legend className="cds--label">Options</legend>
            {options.map((o, i) => (
              <div key={o.id ?? `new-${i}`} className="granite-options__row">
                <TextInput
                  id={`option-${i}`}
                  labelText={`Option ${i + 1}`}
                  hideLabel
                  placeholder={`Option ${i + 1}`}
                  value={o.label}
                  onChange={(e) => setOption(i, { label: e.target.value })}
                />
                <Select id={`option-color-${i}`} labelText={`Option ${i + 1} colour`} hideLabel value={o.color} onChange={(e) => setOption(i, { color: e.target.value })}>
                  {COLORS.map(([k, v]) => (
                    <SelectItem key={k} value={k} text={v} />
                  ))}
                </Select>
                <Tag type={o.color} size="md" className="granite-tag-tight granite-options__preview">
                  {o.label || 'Preview'}
                </Tag>
                <IconButton
                  kind="ghost"
                  size="md"
                  label={`Remove option ${i + 1}`}
                  align="left"
                  disabled={options.length < 2}
                  onClick={() => setOptions((all) => all.filter((_, j) => j !== i))}
                >
                  <TrashCan />
                </IconButton>
              </div>
            ))}
            <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => setOptions((all) => [...all, { label: '', color: 'gray' }])}>
              Add option
            </Button>
          </fieldset>
        )}
        <TextInput
          id="field-description"
          labelText="Description (optional)"
          helperText="Shown under the field on each task"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Stack>
    </Modal>
  );
}
