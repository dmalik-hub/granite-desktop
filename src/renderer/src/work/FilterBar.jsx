// Filters and saved views for a space, folder or project (step 3, part 4).
// The filters run here on the tasks the page already loaded; a saved view
// stores them (and the layout) in the views table.
import { useEffect, useState } from 'react';
import { Button, Checkbox, Dropdown, Modal, MultiSelect, Stack, TextInput } from '@carbon/react';
import { Close, Save, TrashCan } from '@carbon/icons-react';
import { PRIORITIES, addDays, today } from './format.js';
import { api } from '../api.js';

export const EMPTY_FILTERS = { text: '', statusIds: [], assigneeIds: [], priorities: [], due: 'any', time: 'any', showDone: true };

const DUE = [
  { id: 'any', text: 'Any due date' },
  { id: 'overdue', text: 'Overdue' },
  { id: 'today', text: 'Due today' },
  { id: 'week', text: 'Due in the next 7 days' },
  { id: 'none', text: 'No due date' }
];

const TIME = [
  { id: 'any', text: 'Any time' },
  { id: 'tracked', text: 'Has time' },
  { id: 'none', text: 'No time' },
  { id: 'over', text: 'Over the estimate' }
];

export const filtersActive = (f) =>
  Boolean(f.text?.trim() || f.statusIds?.length || f.assigneeIds?.length || f.priorities?.length || (f.due && f.due !== 'any') || (f.time && f.time !== 'any') || f.showDone === false);

/** Returns the page data with only the tasks that match the filters. */
export function applyFilters(data, f) {
  if (!filtersActive(f)) return data;
  const done = new Set(data.statuses.filter((s) => s.category === 'done' || s.category === 'closed').map((s) => s.id));
  const q = f.text?.trim().toLowerCase();
  const now = today();
  const week = addDays(now, 7);
  const tasks = data.tasks.filter((t) => {
    if (q && !t.title.toLowerCase().includes(q) && !t.tags.some((g) => g.name.toLowerCase().includes(q))) return false;
    if (f.statusIds?.length && !f.statusIds.includes(t.statusId)) return false;
    if (f.assigneeIds?.length && !t.assignees.some((a) => f.assigneeIds.includes(a.id))) return false;
    if (f.priorities?.length && !f.priorities.includes(t.priority)) return false;
    if (f.showDone === false && done.has(t.statusId)) return false;
    const due = t.dueDate?.slice(0, 10);
    if (f.due === 'overdue' && !(due && due < now && !done.has(t.statusId))) return false;
    if (f.due === 'today' && due !== now) return false;
    if (f.due === 'week' && !(due && due >= now && due <= week)) return false;
    if (f.due === 'none' && due) return false;
    if (f.time === 'tracked' && !t.trackedSeconds) return false;
    if (f.time === 'none' && t.trackedSeconds) return false;
    if (f.time === 'over' && !(t.timeEstimateMinutes && t.trackedSeconds > t.timeEstimateMinutes * 60)) return false;
    return true;
  });
  return { ...data, tasks };
}

/**
 * The bar under the view tabs: saved view picker, filter fields, and
 * Save view / Delete view / Clear.
 */
export default function FilterBar({ scope, data, user, filters, onFilters, layout, onLayout }) {
  const [views, setViews] = useState([]);
  const [current, setCurrent] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.views(scope).then(setViews).catch(() => setViews([]));
  }, [scope]);

  const statusItems = data.statuses.map((s) => ({ id: s.id, text: s.name }));
  const userItems = data.users.map((u) => ({ id: u.id, text: u.displayName }));
  const priorityItems = PRIORITIES.map((p) => ({ id: p.value, text: p.label }));
  const pick = (items, ids) => items.filter((i) => ids?.includes(i.id));
  const set = (patch) => onFilters({ ...filters, ...patch });

  const viewItems = [{ id: '', text: 'All tasks' }, ...views.map((v) => ({ id: v.id, text: v.isPrivate ? v.name : `${v.name} (shared)` }))];
  const chooseView = (item) => {
    const v = views.find((x) => x.id === item?.id) ?? null;
    setCurrent(v);
    onFilters(v ? { ...EMPTY_FILTERS, ...v.filters } : EMPTY_FILTERS);
    if (v) onLayout(v.layout);
  };

  const removeView = async () => {
    if (!current) return;
    try {
      await api.deleteView(current.id);
      setViews((list) => list.filter((v) => v.id !== current.id));
      setCurrent(null);
      onFilters(EMPTY_FILTERS);
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="granite-filters" role="group" aria-label="Filters">
      <Dropdown
        id="saved-view"
        titleText="Saved view"
        label="All tasks"
        size="md"
        items={viewItems}
        itemToString={(i) => i?.text ?? ''}
        selectedItem={viewItems.find((i) => i.id === (current?.id ?? '')) ?? viewItems[0]}
        onChange={({ selectedItem }) => chooseView(selectedItem)}
      />
      <MultiSelect
        id="filter-status"
        titleText="Status"
        label="Any status"
        size="md"
        items={statusItems}
        itemToString={(i) => i?.text ?? ''}
        selectedItems={pick(statusItems, filters.statusIds)}
        sortItems={(items) => items}
        onChange={({ selectedItems }) => set({ statusIds: selectedItems.map((i) => i.id) })}
      />
      <MultiSelect
        id="filter-assignee"
        titleText="Assignee"
        label="Anyone"
        size="md"
        items={userItems}
        itemToString={(i) => i?.text ?? ''}
        selectedItems={pick(userItems, filters.assigneeIds)}
        onChange={({ selectedItems }) => set({ assigneeIds: selectedItems.map((i) => i.id) })}
      />
      <MultiSelect
        id="filter-priority"
        titleText="Priority"
        label="Any priority"
        size="md"
        items={priorityItems}
        itemToString={(i) => i?.text ?? ''}
        selectedItems={pick(priorityItems, filters.priorities)}
        sortItems={(items) => items}
        onChange={({ selectedItems }) => set({ priorities: selectedItems.map((i) => i.id) })}
      />
      <Dropdown
        id="filter-due"
        titleText="Due date"
        label="Any due date"
        size="md"
        items={DUE}
        itemToString={(i) => i?.text ?? ''}
        selectedItem={DUE.find((d) => d.id === (filters.due ?? 'any'))}
        onChange={({ selectedItem }) => set({ due: selectedItem.id })}
      />
      <Dropdown
        id="filter-time"
        titleText="Time tracked"
        label="Any time"
        size="md"
        items={TIME}
        itemToString={(i) => i?.text ?? ''}
        selectedItem={TIME.find((d) => d.id === (filters.time ?? 'any'))}
        onChange={({ selectedItem }) => set({ time: selectedItem.id })}
      />
      <Checkbox
        id="filter-done"
        labelText="Show done tasks"
        checked={filters.showDone !== false}
        onChange={(_, { checked }) => set({ showDone: checked })}
        className="granite-filters__check"
      />
      <div className="granite-filters__actions">
        {filtersActive(filters) && (
          <Button kind="ghost" size="md" renderIcon={Close} onClick={() => chooseView(null)}>
            Clear
          </Button>
        )}
        <Button kind="tertiary" size="md" renderIcon={Save} onClick={() => setSaving(true)}>
          Save view
        </Button>
        {current?.mine && (
          <Button kind="danger--ghost" size="md" hasIconOnly iconDescription={`Delete view ${current.name}`} renderIcon={TrashCan} onClick={removeView} />
        )}
      </div>
      {error && (
        <p className="granite-type-helper-text-01 granite-overdue-text" role="alert">
          {error}
        </p>
      )}
      {saving && (
        <SaveViewModal
          canShare={user.permissions.includes('views.share')}
          onClose={() => setSaving(false)}
          onSave={async ({ name, shared }) => {
            const v = await api.saveView({ scope, name, layout, filters, shared });
            setViews((list) => [...list, v]);
            setCurrent(v);
            setSaving(false);
          }}
        />
      )}
    </div>
  );
}

function SaveViewModal({ canShare, onClose, onSave }) {
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!name.trim()) return setError('Give the view a name.');
    setBusy(true);
    try {
      await onSave({ name: name.trim(), shared });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      modalHeading="Save view"
      primaryButtonText={busy ? 'Saving…' : 'Save'}
      primaryButtonDisabled={busy}
      secondaryButtonText="Cancel"
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={5}>
        <p className="granite-type-body-01">Saves the current filters and view (list, board, calendar or timeline) under a name.</p>
        <TextInput
          id="view-name"
          labelText="Name"
          value={name}
          maxLength={80}
          invalid={!!error}
          invalidText={error}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          data-modal-primary-focus
        />
        {canShare && (
          <Checkbox id="view-shared" labelText="Share with everyone who can see this place" checked={shared} onChange={(_, { checked }) => setShared(checked)} />
        )}
      </Stack>
    </Modal>
  );
}
