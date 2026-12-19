import { useEffect, useState } from 'react';
import { Button, ComboBox, IconButton, Select, SelectItem, Tag } from '@carbon/react';
import { Add, Unlink } from '@carbon/icons-react';
import { shortDate } from './format.js';
import { api } from '../api.js';

const GROUPS = [
  ['waitingOn', 'Waiting on', 'This task can start once these are done.'],
  ['blocking', 'Blocking', 'These tasks are waiting on this one.'],
  ['related', 'Linked', 'Related tasks, with no waiting.']
];

const RELATIONS = [
  ['waiting_on', 'Waiting on'],
  ['blocking', 'Blocking'],
  ['relates_to', 'Linked to']
];

/** Task page section: tasks this one waits on, blocks or links to. */
export default function Dependencies({ task, editable, run, navigate }) {
  const deps = task.dependencies;
  const total = deps.waitingOn.length + deps.blocking.length + deps.related.length;
  const openBlockers = deps.waitingOn.filter((t) => !t.done).length;
  const [adding, setAdding] = useState(false);

  return (
    <section className="granite-section" aria-label="Dependencies">
      <div className="granite-section__head">
        <h2 className="granite-section__title">
          Dependencies <span className="granite-muted">{total || ''}</span>
        </h2>
        {openBlockers > 0 && (
          <Tag type="warm-gray" size="sm" className="granite-tag-tight">
            Waiting on {openBlockers} {openBlockers === 1 ? 'task' : 'tasks'}
          </Tag>
        )}
      </div>
      {GROUPS.map(([key, title, help]) =>
        deps[key].length ? (
          <div key={key} className="granite-deps__group">
            <h3 className="granite-type-label-01 granite-muted" title={help}>
              {title}
            </h3>
            <ul className="granite-subtasks">
              {deps[key].map((d) => (
                <li key={d.id} className="granite-subtasks__item">
                  <span className="granite-status__swatch" style={{ background: d.statusColor }} title={d.statusName} aria-hidden="true" />
                  <button
                    type="button"
                    className={`granite-link-button${d.done ? ' granite-done-text' : ''}`}
                    onClick={() => navigate({ page: 'task', id: d.id, projectId: d.projectId })}
                  >
                    {d.title}
                  </button>
                  <span className="granite-muted granite-subtasks__status">{d.statusName}</span>
                  <span className="granite-muted">{d.projectName !== task.projectName ? d.projectName : ''}</span>
                  <span className="granite-subtasks__due">{d.dueDate ? shortDate(d.dueDate) : ''}</span>
                  {editable && (
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Remove link to ${d.title}`}
                      align="left"
                      onClick={() => run(() => api.removeDependency(task.id, d.id))}
                    >
                      <Unlink />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null
      )}
      {!total && !adding && <p className="granite-muted granite-type-body-compact-01">No dependencies.</p>}
      {editable &&
        (adding ? (
          <AddDependency task={task} run={run} onDone={() => setAdding(false)} />
        ) : (
          <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => setAdding(true)}>
            Add dependency
          </Button>
        ))}
    </section>
  );
}

function AddDependency({ task, run, onDone }) {
  const [relation, setRelation] = useState('waiting_on');
  const [choices, setChoices] = useState([]);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.dependencyChoices(task.id, '').then(setChoices).catch(() => setChoices([]));
  }, [task.id]);

  const linked = new Set([...task.dependencies.waitingOn, ...task.dependencies.blocking, ...task.dependencies.related].map((t) => t.id));
  const items = choices.filter((c) => !linked.has(c.id));

  const save = async () => {
    if (!picked || busy) return;
    setBusy(true);
    const ok = await run(() => api.addDependency(task.id, picked.id, relation));
    setBusy(false);
    if (ok !== undefined) onDone();
  };

  return (
    <div className="granite-deps__add">
      <Select id="dep-relation" labelText="This task is" size="md" value={relation} onChange={(e) => setRelation(e.target.value)}>
        {RELATIONS.map(([v, t]) => (
          <SelectItem key={v} value={v} text={t} />
        ))}
      </Select>
      <ComboBox
        id="dep-task"
        titleText="Task"
        placeholder="Type to find a task in this space"
        size="md"
        items={items}
        itemToString={(t) => (t ? t.title : '')}
        itemToElement={(t) => (
          <span className="granite-deps__choice">
            <span>{t.title}</span>
            <span className="granite-muted">
              {t.projectName} · {t.statusName}
            </span>
          </span>
        )}
        shouldFilterItem={({ item, inputValue }) => !inputValue || item.title.toLowerCase().includes(inputValue.toLowerCase())}
        selectedItem={picked}
        onChange={({ selectedItem }) => setPicked(selectedItem ?? null)}
      />
      <div className="granite-inline-actions">
        <Button size="md" disabled={!picked || busy} onClick={save}>
          Add
        </Button>
        <Button size="md" kind="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
