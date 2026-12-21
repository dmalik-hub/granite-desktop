// Search across tasks, docs, comments, spaces/folders/projects, clients and people.
import { Fragment, useEffect, useState } from 'react';
import { Breadcrumb, BreadcrumbItem, ContentSwitcher, InlineNotification, Link, Search, SkeletonText, Switch, Tile, Grid, Column } from '@carbon/react';
import { Search as SearchIcon } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import Initials from '../shell/Initials.jsx';
import { ClientTag } from './ClientsPage.jsx';
import { StatusLabel } from '../work/TaskBits.jsx';
import { shortDate, timeAgo } from '../work/format.js';
import { api } from '../api.js';

const TYPES = [
  ['all', 'All'],
  ['tasks', 'Tasks'],
  ['docs', 'Docs'],
  ['comments', 'Comments'],
  ['projects', 'Places'],
  ['clients', 'Clients'],
  ['people', 'People']
];

/** Shows search matches marked [[like this]] by the database as <mark>. */
export function Snippet({ text }) {
  if (!text) return null;
  const parts = text.split(/(\[\[.*?\]\])/g);
  return (
    <span>
      {parts.map((p, i) =>
        p.startsWith('[[') && p.endsWith(']]') ? <mark key={i}>{p.slice(2, -2)}</mark> : <Fragment key={i}>{p}</Fragment>
      )}
    </span>
  );
}

const go = (navigate, route) => (e) => {
  e.preventDefault();
  navigate(route);
};

export default function SearchPage({ route, navigate }) {
  const [query, setQuery] = useState(route.query ?? '');
  const [type, setType] = useState('all');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setQuery(route.query ?? ''), [route.query]);

  // Search as you type, a moment after the last key.
  useEffect(() => {
    if (!query.trim()) {
      setResult(null);
      return undefined;
    }
    const id = setTimeout(() => {
      setBusy(true);
      api
        .search(query, { types: type === 'all' ? undefined : [type] })
        .then((r) => {
          setResult(r);
          setError(null);
        })
        .catch((e) => setError(e.message))
        .finally(() => setBusy(false));
    }, 200);
    return () => clearTimeout(id);
  }, [query, type]);

  const total = result ? result.tasks.length + result.docs.length + result.comments.length + result.projects.length + result.clients.length + result.people.length : 0;

  return (
    <div className="granite-page granite-search-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Search</BreadcrumbItem>
      </Breadcrumb>
      <h1 className="granite-page__title">Search</h1>
      <Grid>
        <Column sm={4} md={8} lg={8}>
      <Search
        id="search-page-input"
        size="lg"
        labelText="Search tasks, docs, comments, projects, clients and people"
        placeholder="Search tasks, docs, comments, projects, clients and people"
        closeButtonLabelText="Clear search"
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
      />
        </Column>
      </Grid>
      <ContentSwitcher
        size="md"
        className="granite-switcher"
        selectedIndex={TYPES.findIndex(([k]) => k === type)}
        onChange={({ index }) => setType(TYPES[index][0])}
      >
        {TYPES.map(([k, label]) => (
          <Switch key={k} name={k} text={label} />
        ))}
      </ContentSwitcher>

      {error && <InlineNotification kind="error" title="Search failed" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {busy && !result && <SkeletonText paragraph lineCount={4} />}
      {!query.trim() && (
        <Tile className="granite-empty">
          <SearchIcon size={32} className="granite-empty__icon" aria-hidden="true" />
          <h2 className="granite-type-heading-03">Type to search</h2>
          <p className="granite-type-body-01">Words match from their start, so “holi” finds “Holiday promo”. Press Ctrl+K anywhere to search.</p>
        </Tile>
      )}
      {result && query.trim() && (
        <p className="granite-type-body-compact-01 granite-muted" aria-live="polite">
          {total ? `${total} ${total === 1 ? 'result' : 'results'}` : `Nothing matches “${result.query}”.`}
        </p>
      )}

      {result?.tasks.length > 0 && (
        <section className="granite-results" aria-label="Tasks">
          <h2 className="granite-section__title">Tasks</h2>
          <ul>
            {result.tasks.map((t) => (
              <li key={t.id}>
                <div className="granite-results__line">
                  <Link href="#" onClick={go(navigate, { page: 'task', id: t.id, projectId: t.projectId })}>
                    {t.title}
                  </Link>
                  <StatusLabel status={{ name: t.statusName, color: t.statusColor }} />
                </div>
                <p className="granite-type-helper-text-01 granite-muted">
                  {t.spaceName} · {t.projectName}
                  {t.dueDate ? ` · due ${shortDate(t.dueDate)}` : ''}
                </p>
                {t.snippet && t.snippet !== t.title && (
                  <p className="granite-type-body-compact-01 granite-results__snippet">
                    <Snippet text={t.snippet} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result?.docs.length > 0 && (
        <section className="granite-results" aria-label="Docs">
          <h2 className="granite-section__title">Docs</h2>
          <ul>
            {result.docs.map((d) => (
              <li key={d.id}>
                <Link href="#" onClick={go(navigate, { page: 'doc', id: d.id })}>
                  {d.title}
                </Link>
                <p className="granite-type-helper-text-01 granite-muted">
                  {d.spaceName} · updated {timeAgo(d.updatedAt)}
                </p>
                {d.snippet && (
                  <p className="granite-type-body-compact-01 granite-results__snippet">
                    <Snippet text={d.snippet} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result?.comments.length > 0 && (
        <section className="granite-results" aria-label="Comments">
          <h2 className="granite-section__title">Comments</h2>
          <ul>
            {result.comments.map((c) => (
              <li key={c.id}>
                <p className="granite-type-body-compact-01">
                  {c.author} on{' '}
                  <Link href="#" onClick={go(navigate, { page: 'task', id: c.taskId, projectId: c.projectId })}>
                    {c.taskTitle}
                  </Link>
                  <span className="granite-muted"> · {timeAgo(c.createdAt)}</span>
                </p>
                <p className="granite-type-body-compact-01 granite-results__snippet">
                  <Snippet text={c.snippet} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {result?.projects.length > 0 && (
        <section className="granite-results" aria-label="Spaces, folders and projects">
          <h2 className="granite-section__title">Spaces, folders and projects</h2>
          <ul>
            {result.projects.map((p) => (
              <li key={`${p.type}:${p.id}`}>
                <Link href="#" onClick={go(navigate, { page: p.type, id: p.id })}>
                  {p.name}
                </Link>
                <p className="granite-type-helper-text-01 granite-muted">
                  {p.type === 'space' ? 'Space' : `${p.type === 'folder' ? 'Folder' : 'Project'} in ${p.spaceName}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {result?.clients.length > 0 && (
        <section className="granite-results" aria-label="Clients">
          <h2 className="granite-section__title">Clients</h2>
          <ul>
            {result.clients.map((c) => (
              <li key={c.id}>
                <div className="granite-results__line">
                  <Link href="#" onClick={go(navigate, { page: 'client', id: c.id })}>
                    {c.name}
                  </Link>
                  <ClientTag client={c} />
                </div>
                {c.contacts && <p className="granite-type-helper-text-01 granite-muted">Contact: {c.contacts}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result?.people.length > 0 && (
        <section className="granite-results" aria-label="People">
          <h2 className="granite-section__title">People</h2>
          <ul>
            {result.people.map((u) => (
              <li key={u.id} className="granite-results__person">
                <Initials name={u.displayName} />
                <div>
                  <p className="granite-type-body-compact-01">{u.displayName}</p>
                  <p className="granite-type-helper-text-01 granite-muted">
                    @{u.username} · {u.roleName}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
