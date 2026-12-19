import { useState } from 'react';
import { Button, Checkbox, IconButton, OverflowMenu, OverflowMenuItem, ProgressBar, TextInput } from '@carbon/react';
import { Add, TrashCan } from '@carbon/icons-react';
import { api } from '../api.js';

/** Checklists on a task: tick items off, add, rename and delete. */
export default function Checklists({ task, editable, run }) {
  return (
    <section className="granite-section" aria-label="Checklists">
      <div className="granite-section__head">
        <h2 className="granite-section__title">Checklists</h2>
        {editable && (
          <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => run(() => api.createChecklist(task.id, 'Checklist'))}>
            Add checklist
          </Button>
        )}
      </div>
      {task.checklists.length === 0 && <p className="granite-muted granite-type-body-compact-01">No checklists yet.</p>}
      {task.checklists.map((list) => (
        <Checklist key={list.id} list={list} editable={editable} run={run} />
      ))}
    </section>
  );
}

function Checklist({ list, editable, run }) {
  const [item, setItem] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(list.name);
  const done = list.items.filter((i) => i.isDone).length;

  const addItem = async () => {
    if (!item.trim()) return;
    await run(() => api.addChecklistItem(list.id, item));
    setItem('');
  };

  return (
    <div className="granite-checklist">
      <div className="granite-checklist__head">
        {renaming ? (
          <TextInput
            id={`rename-${list.id}`}
            labelText="Checklist name"
            hideLabel
            size="sm"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key === 'Enter') {
                await run(() => api.renameChecklist(list.id, name));
                setRenaming(false);
              }
              if (e.key === 'Escape') setRenaming(false);
            }}
            onBlur={() => setRenaming(false)}
          />
        ) : (
          <h3 className="granite-type-heading-compact-01">{list.name}</h3>
        )}
        <span className="granite-muted granite-type-label-01">
          {done} of {list.items.length}
        </span>
        {editable && (
          <OverflowMenu aria-label={`${list.name} actions`} iconDescription={`${list.name} actions`} size="sm" flipped>
            <OverflowMenuItem itemText="Rename" onClick={() => { setName(list.name); setRenaming(true); }} />
            <OverflowMenuItem itemText="Delete checklist" isDelete hasDivider onClick={() => run(() => api.deleteChecklist(list.id))} />
          </OverflowMenu>
        )}
      </div>
      {list.items.length > 0 && (
        <ProgressBar
          label={`${list.name} progress`}
          hideLabel
          size="small"
          max={list.items.length}
          value={done}
          status={done === list.items.length ? 'finished' : 'active'}
          className="granite-checklist__bar"
        />
      )}
      <ul className="granite-checklist__items">
        {list.items.map((i) => (
          <li key={i.id} className="granite-checklist__item">
            <Checkbox
              id={`item-${i.id}`}
              labelText={i.text}
              checked={i.isDone}
              disabled={!editable}
              onChange={(_e, { checked }) => run(() => api.updateChecklistItem(i.id, { isDone: checked }))}
            />
            {editable && (
              <IconButton kind="ghost" size="sm" label={`Delete ${i.text}`} align="left" onClick={() => run(() => api.deleteChecklistItem(i.id))}>
                <TrashCan />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <TextInput
          id={`add-item-${list.id}`}
          labelText={`Add an item to ${list.name}`}
          hideLabel
          size="sm"
          placeholder="Add an item, then press Enter"
          value={item}
          onChange={(e) => setItem(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addItem()}
        />
      )}
    </div>
  );
}
