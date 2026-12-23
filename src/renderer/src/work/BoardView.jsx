import { useState } from 'react';
import { Button, Tile } from '@carbon/react';
import { Add } from '@carbon/icons-react';
import { TaskTime, TimerButton, useTaskMenu } from '../time/bits.jsx';
import { Assignees, DueDate, PriorityTag, StatusLabel, TaskMeta, TaskTags } from './TaskBits.jsx';

/** Position between two neighbours (sort_order is REAL for this). */
function orderBetween(before, after) {
  if (before == null && after == null) return 1;
  if (before == null) return after - 1;
  if (after == null) return before + 1;
  return (before + after) / 2;
}

/**
 * Board (kanban) view: one column per status. Drag a card to another
 * column, or between cards, to change its status and position.
 */
export default function BoardView({ data, canCreate, showProject, onOpen, onNewTask, onUpdate, dialogs }) {
  const menu = useTaskMenu({ data, onOpen, onNewTask, dialogs });
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null); // { statusId, beforeId }

  const roots = data.tasks.filter((t) => !t.parentTaskId);
  const column = (statusId) => roots.filter((t) => t.statusId === statusId).sort((a, b) => a.sortOrder - b.sortOrder);

  const drop = (statusId, beforeId) => {
    const task = roots.find((t) => t.id === dragId);
    setDragId(null);
    setOver(null);
    if (!task || beforeId === task.id) return;
    const list = column(statusId).filter((t) => t.id !== task.id);
    const index = beforeId ? list.findIndex((t) => t.id === beforeId) : list.length;
    const sortOrder = orderBetween(list[index - 1]?.sortOrder, list[index]?.sortOrder);
    const patch = { sortOrder };
    if (task.statusId !== statusId) patch.statusId = statusId;
    onUpdate(task.id, patch);
  };

  return (
    <div className="granite-board">
      {data.statuses.map((status) => {
        const cards = column(status.id);
        return (
          <section
            key={status.id}
            className={`granite-board__col${over?.statusId === status.id ? ' granite-board__col--over' : ''}`}
            aria-label={status.name}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              if (over?.statusId !== status.id || over.beforeId) setOver({ statusId: status.id, beforeId: null });
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(status.id, over?.statusId === status.id ? over.beforeId : null);
            }}
          >
            <div className="granite-board__head" style={{ borderTopColor: status.color }}>
              <StatusLabel status={status} count={cards.length} />
            </div>
            <div className="granite-board__cards">
              {cards.map((t) => (
                <Tile
                  key={t.id}
                  className={[
                    'granite-card',
                    dragId === t.id && 'granite-card--dragging',
                    over?.beforeId === t.id && 'granite-card--drop-before'
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  {...menu.contextProps(t)}
                  draggable={data.access !== 'view'}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', t.id);
                    setDragId(t.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOver(null);
                  }}
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (over?.beforeId !== t.id) setOver({ statusId: status.id, beforeId: t.id });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    drop(status.id, t.id);
                  }}
                >
                  {showProject && <p className="granite-card__project">{t.projectName}</p>}
                  <button type="button" className="granite-link-button granite-card__title" onClick={() => onOpen(t)}>
                    {t.title}
                  </button>
                  <TaskTags tags={t.tags} />
                  <div className="granite-card__foot">
                    <span className="granite-card__left">
                      <PriorityTag value={t.priority} />
                      <DueDate task={t} statuses={data.statuses} />
                    </span>
                    <Assignees people={t.assignees} />
                  </div>
                  <div className="granite-card__foot">
                    <span className="granite-card__left">
                      <TaskMeta task={t} />
                      <TaskTime task={t} subtasks={data.tasks.filter((s) => s.parentTaskId === t.id)} loadedAt={data.loadedAt} />
                    </span>
                    {data.canTrack && <TimerButton task={t} />}
                  </div>
                </Tile>
              ))}
              {canCreate && (
                <Button kind="ghost" size="sm" renderIcon={Add} onClick={() => onNewTask({ statusId: status.id })} className="granite-board__add">
                  Add task
                </Button>
              )}
            </div>
          </section>
        );
      })}
      {menu.element}
    </div>
  );
}
