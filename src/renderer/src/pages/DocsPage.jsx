// Docs (step 3, part 4): a list of every doc by space, and the doc page
// with its page tree, a Markdown editor and a preview.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Breadcrumb, BreadcrumbItem, Button, Checkbox, ContentSwitcher, FeatureFlags, InlineNotification, Link, Modal, OverflowMenu, OverflowMenuItem, Select, SelectItem, SkeletonText, Stack, Switch, TextArea, TextInput, Tile, TreeNode, TreeView, Grid, Column } from '@carbon/react';
import { Add, Document, DocumentAdd } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import Markdown from '../shell/Markdown.jsx';
import { timeAgo } from '../work/format.js';
import { api } from '../api.js';

/** Builds space > page > sub-page nodes from the flat list. */
function buildTree(docs) {
  const bySpace = new Map();
  const children = new Map();
  for (const d of docs) {
    if (!bySpace.has(d.spaceId)) bySpace.set(d.spaceId, { id: d.spaceId, name: d.spaceName, docs: [] });
    if (d.parentId && docs.some((x) => x.id === d.parentId)) {
      if (!children.has(d.parentId)) children.set(d.parentId, []);
      children.get(d.parentId).push(d);
    } else bySpace.get(d.spaceId).docs.push(d);
  }
  return { spaces: [...bySpace.values()], children };
}

function DocNodes({ list, children }) {
  return list.map((d) => {
    const kids = children.get(d.id) ?? [];
    return (
      <TreeNode key={d.id} id={d.id} label={d.title} renderIcon={Document} isExpanded={kids.length ? true : undefined}>
        {kids.length ? <DocNodes list={kids} children={children} /> : undefined}
      </TreeNode>
    );
  });
}

function DocTree({ docs, selected, onOpen }) {
  const { spaces, children } = useMemo(() => buildTree(docs), [docs]);
  if (!docs.length) return null;
  return (
    // Controlled selection needs the feature flag (same as the Spaces tree).
    <FeatureFlags enableTreeviewControllable>
      <TreeView
        label="Docs"
        hideLabel
        size="xs"
        className="granite-tree"
        selected={selected ? [selected] : []}
        active={selected ?? ''}
        onSelect={(ids) => {
          const id = ids?.[0];
          if (id && !String(id).startsWith('space:')) onOpen(id);
        }}
      >
        {spaces.map((s) => (
          <TreeNode key={s.id} id={`space:${s.id}`} label={s.name} isExpanded>
            <DocNodes list={s.docs} children={children} />
          </TreeNode>
        ))}
      </TreeView>
    </FeatureFlags>
  );
}

export default function DocsPage({ route, navigate }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(null); // { parentId? }

  const loadList = useCallback(() => api.docs().then(setList).catch((e) => setError(e.message)), []);
  useEffect(() => {
    loadList();
  }, [loadList]);

  const open = (id) => navigate({ page: 'doc', id });

  return (
    <div className="granite-page granite-docs">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        {route.page === 'doc' ? <CrumbLink onClick={() => navigate({ page: 'docs' })}>Docs</CrumbLink> : <BreadcrumbItem isCurrentPage>Docs</BreadcrumbItem>}
      </Breadcrumb>
      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!list && !error && <SkeletonText paragraph lineCount={4} />}
      {list && (
        <Grid withRowGap className="granite-docs__layout">
          <Column sm={4} md={8} lg={4}>
          <aside className="granite-docs__tree" aria-label="All docs">
            <div className="granite-docs__tree-head">
              <h2 className="granite-section__title">Docs</h2>
              {list.canCreate && (
                <Button kind="ghost" size="sm" hasIconOnly renderIcon={Add} iconDescription="New doc" tooltipPosition="left" onClick={() => setCreating({})} />
              )}
            </div>
            <DocTree docs={list.docs} selected={route.page === 'doc' ? route.id : null} onOpen={open} />
            {!list.docs.length && <p className="granite-type-body-compact-01 granite-muted">No docs yet.</p>}
          </aside>
          </Column>
          <Column sm={4} md={8} lg={12} className="granite-docs__main">
            {route.page === 'doc' ? (
              <DocEditor
                key={route.id}
                id={route.id}
                navigate={navigate}
                onChanged={loadList}
                onAddPage={(parentId) => setCreating({ parentId })}
              />
            ) : (
              <DocsHome list={list} onOpen={open} onCreate={() => setCreating({})} />
            )}
          </Column>
        </Grid>
      )}
      {creating && list && (
        <NewDocModal
          spaces={list.spaces}
          parentId={creating.parentId}
          onClose={() => setCreating(null)}
          onSaved={(doc) => {
            setCreating(null);
            loadList();
            open(doc.id);
          }}
        />
      )}
    </div>
  );
}

function DocsHome({ list, onOpen, onCreate }) {
  const recent = [...list.docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 12);
  return (
    <>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Docs</h1>
          <p className="granite-type-body-01 granite-muted">Wiki pages for each space: briefs, processes, meeting notes. Pages can have sub-pages.</p>
        </div>
        {list.canCreate && (
          <div className="granite-page__actions">
            <Button renderIcon={DocumentAdd} onClick={onCreate}>
              New doc
            </Button>
          </div>
        )}
      </div>
      {!list.docs.length ? (
        <Tile className="granite-empty">
          <Document size={32} className="granite-empty__icon" aria-hidden="true" />
          <h2 className="granite-type-heading-03">No docs yet</h2>
          <p className="granite-type-body-01">{list.canCreate ? 'Choose “New doc” to write the first page.' : 'Docs your team writes will show here.'}</p>
        </Tile>
      ) : (
        <>
          <h2 className="granite-section__title">Recently updated</h2>
          <Grid withRowGap className="granite-goal-grid">
            {recent.map((d) => (
              <Column as={Tile} sm={4} md={4} lg={8} key={d.id} className="granite-goal-card">
                <Link
                  href="#"
                  className="granite-type-heading-compact-01"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpen(d.id);
                  }}
                >
                  {d.title}
                </Link>
                <p className="granite-type-helper-text-01 granite-muted">
                  {d.spaceName} · updated {timeAgo(d.updatedAt)}
                  {d.updatedByName ? ` by ${d.updatedByName}` : ''}
                  {d.isPrivate ? ' · Private' : ''}
                </p>
              </Column>
            ))}
          </Grid>
        </>
      )}
    </>
  );
}

const MODES = ['edit', 'split', 'preview'];

function DocEditor({ id, navigate, onChanged, onAddPage }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [mode, setMode] = useState(() => localStorage.getItem('granite.doc.mode') ?? 'split');
  const [saveState, setSaveState] = useState('saved'); // saved | saving | unsaved | error
  const [deleting, setDeleting] = useState(false);
  const timer = useRef(null);
  const latest = useRef({ content: '' });

  useEffect(() => {
    api
      .doc(id)
      .then((d) => {
        setDoc(d);
        setTitle(d.title);
        setContent(d.content);
        latest.current.content = d.content;
        if (!d.canEdit) setMode('preview');
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const save = useCallback(
    async (patch) => {
      setSaveState('saving');
      try {
        const d = await api.updateDoc(id, patch);
        setDoc((old) => ({ ...old, ...d, content: old?.content ?? d.content }));
        setSaveState('saved');
        if ('title' in patch) onChanged();
      } catch (e) {
        setSaveState('error');
        setError(e.message);
      }
    },
    [id, onChanged]
  );

  // Content saves itself a moment after you stop typing, and when you leave.
  const changeContent = (value) => {
    setContent(value);
    latest.current.content = value;
    setSaveState('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save({ content: latest.current.content }), 800);
  };
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        api.updateDoc(id, { content: latest.current.content }).catch(() => {});
      }
    },
    [id]
  );

  if (!doc) {
    return error ? <InlineNotification kind="error" title="Could not open this doc" subtitle={error} hideCloseButton /> : <SkeletonText heading width="40%" />;
  }

  const status = { saved: `Saved · updated ${timeAgo(doc.updatedAt)}`, saving: 'Saving…', unsaved: 'Unsaved changes', error: 'Not saved' }[saveState];

  return (
    <div className="granite-doc">
      {doc.trail.length > 0 && (
        <Breadcrumb noTrailingSlash aria-label="Parent pages" className="granite-doc__trail">
          {doc.trail.map((t) => (
            <CrumbLink key={t.id} onClick={() => navigate({ page: 'doc', id: t.id })}>
              {t.title}
            </CrumbLink>
          ))}
          <BreadcrumbItem isCurrentPage>{doc.title}</BreadcrumbItem>
        </Breadcrumb>
      )}
      <div className="granite-page__header">
        <div className="granite-doc__title">
          {doc.canEdit ? (
            <TextInput
              id="doc-title"
              labelText="Title"
              hideLabel
              size="lg"
              value={title}
              maxLength={200}
              className="granite-doc__title-input"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => title.trim() && title !== doc.title && save({ title })}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          ) : (
            <h1 className="granite-page__title">{doc.title}</h1>
          )}
          <p className="granite-type-helper-text-01 granite-muted" aria-live="polite">
            {doc.spaceName}
            {doc.isPrivate ? ' · Private' : ''} · {doc.canEdit ? status : 'Read only'}
          </p>
        </div>
        <div className="granite-page__actions">
          {doc.canEdit && (
            <ContentSwitcher
              size="md"
              className="granite-doc__modes"
              selectedIndex={MODES.indexOf(mode)}
              onChange={({ name }) => {
                setMode(name);
                localStorage.setItem('granite.doc.mode', name);
              }}
            >
              <Switch name="edit" text="Write" />
              <Switch name="split" text="Side by side" />
              <Switch name="preview" text="Preview" />
            </ContentSwitcher>
          )}
          {doc.canEdit && (
            <OverflowMenu flipped size="lg" iconDescription="Doc options" aria-label="Doc options">
              <OverflowMenuItem itemText="Add sub-page" onClick={() => onAddPage(doc.id)} />
              <OverflowMenuItem itemText="Delete doc" isDelete hasDivider onClick={() => setDeleting(true)} />
            </OverflowMenu>
          )}
        </div>
      </div>
      {error && <InlineNotification kind="error" title="That change was not saved" subtitle={error} lowContrast onClose={() => setError(null)} />}

      <div className={`granite-doc__body granite-doc__body--${mode}`}>
        {mode !== 'preview' && (
          <TextArea
            id="doc-content"
            labelText="Content (Markdown)"
            hideLabel
            className="granite-doc__editor"
            rows={24}
            value={content}
            placeholder={'# Heading\n\nWrite with **bold**, *italic*, - lists, - [ ] to-dos, > quotes and [links](https://example.com).'}
            onChange={(e) => changeContent(e.target.value)}
            onBlur={() => {
              if (saveState === 'unsaved') {
                clearTimeout(timer.current);
                timer.current = null;
                save({ content: latest.current.content });
              }
            }}
          />
        )}
        {mode !== 'edit' && (
          <Tile className="granite-doc__preview" aria-label="Preview">
            <Markdown source={content} />
          </Tile>
        )}
      </div>

      {doc.children.length > 0 && (
        <section className="granite-section" aria-label="Sub-pages">
          <h2 className="granite-section__title">Sub-pages</h2>
          <ul className="granite-doc__children">
            {doc.children.map((c) => (
              <li key={c.id}>
                <Document size={16} aria-hidden="true" />{' '}
                <Link
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate({ page: 'doc', id: c.id });
                  }}
                >
                  {c.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {deleting && (
        <Modal
          open
          danger
          size="xs"
          modalHeading={`Delete “${doc.title}”?`}
          primaryButtonText="Delete"
          secondaryButtonText="Cancel"
          onRequestClose={() => setDeleting(false)}
          onRequestSubmit={async () => {
            setDeleting(false);
            try {
              clearTimeout(timer.current);
              timer.current = null;
              const where = await api.deleteDoc(doc.id);
              onChanged();
              navigate(where.parentId ? { page: 'doc', id: where.parentId } : { page: 'docs' });
            } catch (e) {
              setError(e.message);
            }
          }}
        >
          <p className="granite-type-body-01">
            {doc.children.length ? 'Its sub-pages are deleted too. ' : ''}This cannot be undone.
          </p>
        </Modal>
      )}
    </div>
  );
}

function NewDocModal({ spaces, parentId, onClose, onSaved }) {
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      onSaved(await api.createDoc({ spaceId, parentId, title: title || 'Untitled', isPrivate }));
    } catch (e) {
      setErrors(e.field ? { [e.field]: e.message } : { form: e.message });
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      modalHeading={parentId ? 'New sub-page' : 'New doc'}
      primaryButtonText="Create"
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || (!parentId && !spaceId)}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {errors.form && <InlineNotification kind="error" title="Not created" subtitle={errors.form} lowContrast hideCloseButton />}
        {!parentId && (
          <Select id="doc-space" labelText="Space" value={spaceId} invalid={!!errors.spaceId} invalidText={errors.spaceId} onChange={(e) => setSpaceId(e.target.value)}>
            {spaces.map((s) => (
              <SelectItem key={s.id} value={s.id} text={s.name} />
            ))}
          </Select>
        )}
        <TextInput
          id="doc-new-title"
          labelText="Title"
          placeholder="Untitled"
          value={title}
          maxLength={200}
          data-modal-primary-focus
          invalid={!!errors.title}
          invalidText={errors.title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Checkbox id="doc-private" labelText="Private (only you can see it)" checked={isPrivate} onChange={(_, { checked }) => setIsPrivate(checked)} />
      </Stack>
    </Modal>
  );
}
