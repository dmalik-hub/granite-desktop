// Home: an overview of the work in progress for the signed-in user.
import { useEffect, useState } from 'react';
import { ClickableTile, InlineNotification, Link, ProgressBar, SkeletonText, Tile, Grid, Column } from '@carbon/react';
import { Task } from '@carbon/icons-react';
import { HealthTag } from './GoalsPage.jsx';
import { PriorityTag, StatusLabel } from '../work/TaskBits.jsx';
import { addDays, shortDate } from '../work/format.js';
import { api } from '../api.js';

const UP_NEXT = 8;
const GOALS = 4;

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

const isOpen = (t) => t.statusCategory !== 'done' && t.statusCategory !== 'closed';

/** Counts for the four tiles, from the user's open assigned tasks. */
function summarize(tasks, now) {
  const open = tasks.filter(isOpen);
  const weekEnd = addDays(now, 6);
  return {
    open,
    tiles: [
      ['Overdue', open.filter((t) => t.dueDate && t.dueDate < now).length],
      ['Due today', open.filter((t) => t.dueDate === now).length],
      ['Due in the next 7 days', open.filter((t) => t.dueDate && t.dueDate >= now && t.dueDate <= weekEnd).length],
      ['In progress', open.filter((t) => t.statusCategory === 'in_progress').length]
    ]
  };
}

export default function HomePage({ user, account, navigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([api.myTasks(), api.goals()])
      .then(([mine, goals]) => setData({ ...mine, goals }))
      .catch((e) => setError(e.message));
  }, []);

  const summary = data && summarize(data.tasks, data.today);
  const goals = data?.goals.filter((g) => g.health !== 'done').slice(0, GOALS) ?? [];
  const openTask = (t) => navigate({ page: 'task', id: t.id, projectId: t.projectId });

  return (
    <div className="granite-page">
      <h1 className="granite-page__title">
        {greeting()}, {user.firstName || user.displayName}
      </h1>
      <p className="granite-type-body-01 granite-muted">
        {account?.businessName} · Signed in as {user.username} ({user.roleName})
      </p>

      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} hideCloseButton />}
      {!data && !error && <SkeletonText paragraph lineCount={4} />}

      {data && (
        <>
          <Grid withRowGap className="granite-tiles">
            {summary.tiles.map(([label, n]) => (
              <Column sm={2} md={4} lg={4} key={label}>
                <ClickableTile onClick={() => navigate({ page: 'my-tasks' })}>
                  <div className="granite-type-label-01">{label}</div>
                  <div className="granite-tile-value">{n}</div>
                </ClickableTile>
              </Column>
            ))}
          </Grid>

          <Grid withRowGap className="granite-mywork">
            <Column sm={4} md={8} lg={11} className="granite-mywork__tasks">
              {!summary.open.length ? (
                <Tile className="granite-empty">
                  <Task size={32} className="granite-empty__icon" aria-hidden="true" />
                  <h2 className="granite-type-heading-03">Nothing on your plate</h2>
                  <p className="granite-type-body-01">Open tasks assigned to you show here, soonest due first.</p>
                </Tile>
              ) : (
                <section className="granite-mywork__group" aria-label="Up next">
                  <h2 className="granite-section__title">
                    Up next <span className="granite-muted">({summary.open.length})</span>
                  </h2>
                  <ul className="granite-mywork__list">
                    {summary.open.slice(0, UP_NEXT).map((t) => {
                      const late = t.dueDate && t.dueDate < data.today;
                      return (
                        <li key={t.id} className="granite-mywork__row">
                          <StatusLabel status={{ name: t.statusName, color: t.statusColor }} />
                          <div className="granite-mywork__title">
                            <Link
                              href="#"
                              onClick={(e) => {
                                e.preventDefault();
                                openTask(t);
                              }}
                            >
                              {t.title}
                            </Link>
                            <span className="granite-type-helper-text-01 granite-muted">
                              {t.spaceName} · {t.projectName}
                            </span>
                          </div>
                          {t.priority ? <PriorityTag value={t.priority} /> : <span />}
                          <span className={`granite-type-body-compact-01${late ? ' granite-overdue-text' : ''}`}>
                            {t.dueDate ? shortDate(t.dueDate) : ''}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {summary.open.length > UP_NEXT && (
                    <Link
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate({ page: 'my-tasks' });
                      }}
                    >
                      See all in My Tasks
                    </Link>
                  )}
                </section>
              )}
            </Column>

            <Column sm={4} md={8} lg={5}>
              <Tile className="granite-mywork__reminders">
                <h2 className="granite-section__title">Goals</h2>
                {!goals.length && <p className="granite-type-body-compact-01 granite-muted">No open goals yet.</p>}
                <ul>
                  {goals.map((g) => (
                    <li key={g.id} className="granite-home__goal">
                      <div className="granite-home__goal-head">
                        <Link
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            navigate({ page: 'goal', id: g.id });
                          }}
                        >
                          {g.name}
                        </Link>
                        <HealthTag health={g.health} />
                      </div>
                      <ProgressBar label={`${g.name} progress`} hideLabel value={g.percent} max={100} size="small" helperText={`${g.percent}%`} />
                    </li>
                  ))}
                </ul>
                <Link
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate({ page: 'goals' });
                  }}
                >
                  All goals
                </Link>
              </Tile>
            </Column>
          </Grid>
        </>
      )}
    </div>
  );
}
