import { useCallback, useEffect, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  InlineNotification,
  Modal,
  OverflowMenu,
  OverflowMenuItem,
  SkeletonText,
  StructuredListBody,
  StructuredListCell,
  StructuredListHead,
  StructuredListRow,
  StructuredListWrapper,
  Tag,
  TextInput,
  Tile
} from '@carbon/react';
import { Template } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import { timeAgo } from '../work/format.js';
import { api } from '../api.js';

/** Every task and project template, with rename and delete. */
export default function TemplatesPage({ navigate }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(() => api.templates(null).then(setList).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Templates</BreadcrumbItem>
      </Breadcrumb>
      <h1 className="granite-page__title">Templates</h1>
      <p className="granite-type-body-01 granite-muted">
        Save a task or project as a template from its ⋯ menu. Pick a template under “Start from” when you create a task or project.
      </p>
      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!list && !error && <SkeletonText paragraph lineCount={3} />}
      {list && !list.length && (
        <Tile className="granite-empty">
          <Template size={32} className="granite-empty__icon" aria-hidden="true" />
          <h2 className="granite-type-heading-03">No templates yet</h2>
          <p className="granite-type-body-01">Open a task or project, choose ⋯ and then “Save as template”.</p>
        </Tile>
      )}
      {list?.length > 0 && (
        <StructuredListWrapper aria-label="Templates">
          <StructuredListHead>
            <StructuredListRow head>
              <StructuredListCell head>Name</StructuredListCell>
              <StructuredListCell head>Kind</StructuredListCell>
              <StructuredListCell head>Tasks</StructuredListCell>
              <StructuredListCell head>Made by</StructuredListCell>
              <StructuredListCell head>
                <span className="cds--visually-hidden">Actions</span>
              </StructuredListCell>
            </StructuredListRow>
          </StructuredListHead>
          <StructuredListBody>
            {list.map((t) => (
              <StructuredListRow key={t.id}>
                <StructuredListCell>
                  <strong>{t.name}</strong>
                  {t.description && <div className="granite-muted granite-type-helper-text-01">{t.description}</div>}
                </StructuredListCell>
                <StructuredListCell>
                  <Tag size="sm" type={t.kind === 'project' ? 'purple' : 'blue'} className="granite-tag-tight">
                    {t.kind === 'project' ? 'Project' : 'Task'}
                  </Tag>
                </StructuredListCell>
                <StructuredListCell>{t.taskCount}</StructuredListCell>
                <StructuredListCell>
                  {t.createdByName ?? 'Someone'} · {timeAgo(t.createdAt)}
                </StructuredListCell>
                <StructuredListCell className="granite-row-actions">
                  <OverflowMenu aria-label={`${t.name} actions`} iconDescription={`${t.name} actions`} size="sm" flipped>
                    <OverflowMenuItem itemText="Rename" onClick={() => setRenaming({ ...t, value: t.name })} />
                    <OverflowMenuItem itemText="Delete" isDelete hasDivider onClick={() => setDeleting(t)} />
                  </OverflowMenu>
                </StructuredListCell>
              </StructuredListRow>
            ))}
          </StructuredListBody>
        </StructuredListWrapper>
      )}

      {renaming && (
        <Modal
          open
          size="sm"
          modalHeading="Rename template"
          modalLabel={renaming.name}
          primaryButtonText="Save"
          secondaryButtonText="Cancel"
          primaryButtonDisabled={!renaming.value.trim()}
          shouldSubmitOnEnter
          onRequestClose={() => setRenaming(null)}
          onRequestSubmit={async () => {
            try {
              await api.renameTemplate(renaming.id, renaming.value);
              setRenaming(null);
              load();
            } catch (e) {
              setRenaming({ ...renaming, error: e.message });
            }
          }}
        >
          <TextInput
            id="template-name"
            data-modal-primary-focus
            labelText="Template name"
            value={renaming.value}
            invalid={!!renaming.error}
            invalidText={renaming.error}
            onChange={(e) => setRenaming({ ...renaming, value: e.target.value, error: null })}
          />
        </Modal>
      )}
      {deleting && (
        <Modal
          open
          danger
          size="sm"
          modalHeading={`Delete ${deleting.name}?`}
          modalLabel="Delete template"
          primaryButtonText="Delete"
          secondaryButtonText="Cancel"
          onRequestClose={() => setDeleting(null)}
          onRequestSubmit={async () => {
            try {
              await api.deleteTemplate(deleting.id);
            } catch (e) {
              setError(e.message);
            }
            setDeleting(null);
            load();
          }}
        >
          <p className="granite-type-body-01">Tasks and projects already made from it stay as they are.</p>
        </Modal>
      )}
    </div>
  );
}
