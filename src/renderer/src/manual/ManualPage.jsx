// Help > Granite manual (F1): a contents tree and search on the left, the
// chosen topic on the right. Everything ships with the app, so it works offline.
//
// Carbon sources: tree view "is best used for on page navigation"
// (carbon-website components/tree-view/usage.mdx); search results use the
// on-page contained list (components/contained-list/usage.mdx); shortcuts use
// the structured list (components/structured-list/usage.mdx).
import { useEffect, useMemo, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  Column,
  ContainedList,
  ContainedListItem,
  FeatureFlags,
  Grid,
  Search,
  StructuredListBody,
  StructuredListCell,
  StructuredListHead,
  StructuredListRow,
  StructuredListWrapper,
  Tile,
  TreeNode,
  TreeView
} from '@carbon/react';
import { ArrowLeft, ArrowRight, Book, Document } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import Markdown from '../shell/Markdown.jsx';
import { SHOTS, TOPICS, sectionText } from './content.js';

const nodeId = (topicId, sectionId) => (sectionId ? `${topicId}/${sectionId}` : topicId);

/** Sections whose text has every word of the query. */
function searchManual(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = [];
  for (const topic of TOPICS) {
    for (const section of topic.sections) {
      const text = sectionText(topic, section);
      if (words.every((w) => text.includes(w))) hits.push({ topic, section });
    }
  }
  return hits;
}

export default function ManualPage({ route, navigate }) {
  const topic = TOPICS.find((t) => t.id === route.topic) ?? TOPICS[0];
  const index = TOPICS.indexOf(topic);
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchManual(query), [query]);

  const open = (topicId, sectionId) => navigate({ page: 'help', topic: topicId, section: sectionId });

  // Scroll to the chosen section, or to the top for a new topic.
  useEffect(() => {
    const target = route.section ? document.getElementById(`manual-${route.section}`) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else document.getElementById('main-content')?.scrollTo({ top: 0 });
  }, [topic.id, route.section]);

  return (
    <div className="granite-page granite-manual">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <CrumbLink onClick={() => open(TOPICS[0].id)}>Granite manual</CrumbLink>
        <BreadcrumbItem isCurrentPage>{topic.title}</BreadcrumbItem>
      </Breadcrumb>

      <Grid className="granite-manual__layout">
        <Column sm={4} md={3} lg={4} className="granite-manual__contents">
          <Search
            id="manual-search"
            size="md"
            labelText="Search the manual"
            placeholder="Search the manual"
            closeButtonLabelText="Clear search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query.trim() ? (
            <ContainedList
              kind="on-page"
              size="md"
              label={hits.length === 1 ? '1 result' : `${hits.length} results`}
              className="granite-manual__results"
            >
              {hits.length ? (
                hits.map(({ topic: t, section: s }) => (
                  <ContainedListItem key={nodeId(t.id, s.id)} renderIcon={Document} onClick={() => open(t.id, s.id)}>
                    {s.title}
                    <span className="granite-type-helper-text-01 granite-muted granite-manual__result-topic">{t.title}</span>
                  </ContainedListItem>
                ))
              ) : (
                <ContainedListItem>No sections match. Try other words.</ContainedListItem>
              )}
            </ContainedList>
          ) : (
            // Controlled selection needs the feature flag (same as the Spaces and Docs trees).
            <FeatureFlags enableTreeviewControllable>
              <TreeView
                label="Contents"
                hideLabel
                size="sm"
                className="granite-manual__tree"
                selected={[nodeId(topic.id, route.section)]}
                active={nodeId(topic.id, route.section)}
                onSelect={(ids) => {
                  const id = ids?.[0];
                  if (!id) return;
                  const [t, s] = String(id).split('/');
                  open(t, s);
                }}
              >
                {TOPICS.map((t, i) => (
                  <TreeNode
                    key={t.id}
                    id={t.id}
                    label={`${i + 1}. ${t.title}`}
                    renderIcon={Book}
                    isExpanded={t.id === topic.id ? true : undefined}
                  >
                    {t.sections.map((s) => (
                      <TreeNode key={s.id} id={nodeId(t.id, s.id)} label={s.title} />
                    ))}
                  </TreeNode>
                ))}
              </TreeView>
            </FeatureFlags>
          )}
        </Column>

        <Column sm={4} md={5} lg={12} className="granite-manual__article">
          <article aria-labelledby="manual-topic-title">
            <h1 id="manual-topic-title" className="granite-page__title">
              {topic.title}
            </h1>
            <p className="granite-type-body-01 granite-muted">{topic.summary}</p>

            {topic.sections.map((s) => (
              <section key={s.id} id={`manual-${s.id}`} className="granite-manual__section" aria-labelledby={`manual-${s.id}-title`}>
                <h2 id={`manual-${s.id}-title`} className="granite-manual__section-title">
                  {s.title}
                </h2>
                {s.body && <Markdown source={s.body} />}
                {s.shortcuts && <Shortcuts rows={s.shortcuts} />}
                {s.image && SHOTS[s.image] && (
                  <Tile className="granite-manual__shot">
                    <img src={SHOTS[s.image].src} alt={SHOTS[s.image].alt} />
                  </Tile>
                )}
              </section>
            ))}

            <nav aria-label="Other topics" className="granite-manual__pager">
              {index > 0 && (
                <Button kind="ghost" renderIcon={ArrowLeft} onClick={() => open(TOPICS[index - 1].id)}>
                  {TOPICS[index - 1].title}
                </Button>
              )}
              {index < TOPICS.length - 1 && (
                <Button kind="ghost" renderIcon={ArrowRight} onClick={() => open(TOPICS[index + 1].id)}>
                  {TOPICS[index + 1].title}
                </Button>
              )}
            </nav>
          </article>
        </Column>
      </Grid>
    </div>
  );
}

function Shortcuts({ rows }) {
  return (
    <StructuredListWrapper aria-label="Keyboard shortcuts" isCondensed>
      <StructuredListHead>
        <StructuredListRow head>
          <StructuredListCell head>Keys</StructuredListCell>
          <StructuredListCell head>What it does</StructuredListCell>
        </StructuredListRow>
      </StructuredListHead>
      <StructuredListBody>
        {rows.map(([keys, what]) => (
          <StructuredListRow key={keys}>
            <StructuredListCell noWrap>
              <kbd className="granite-md__code">{keys}</kbd>
            </StructuredListCell>
            <StructuredListCell>{what}</StructuredListCell>
          </StructuredListRow>
        ))}
      </StructuredListBody>
    </StructuredListWrapper>
  );
}
