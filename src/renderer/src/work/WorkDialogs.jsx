import { useCallback, useEffect, useState } from 'react';
import { InlineNotification, Modal, Select, SelectItem, Stack, TextInput } from '@carbon/react';
import { api } from '../api.js';
import ClientLinkModal from './ClientLinkModal.jsx';
import SpaceMembersModal from './SpaceMembersModal.jsx';
import SpaceTimeModal from './SpaceTimeModal.jsx';

const TYPE_NAMES = { space: 'space', folder: 'folder', project: 'project', task: 'task' };

/**
 * One place for the create, rename and delete dialogs used by the sidebar
 * tree (right-click), the page headers and the list and board views.
 *
 * open({ kind: 'create-folder', spaceId })
 * open({ kind: 'create-project', spaceId, folderId? })
 * open({ kind: 'create-task', projects, projectId?, statusId?, parentTaskId?, dueDate? })
 * open({ kind: 'save-template', type: 'task' | 'project', id, name })
 * open({ kind: 'rename', type, id, name })
 * open({ kind: 'delete', type, id, name })
 * open({ kind: 'members', id, name }) (a space's members and access)
 * open({ kind: 'client', type: 'space' | 'project', id, name }) (which client it is for)
 * open({ kind: 'space-time', id, name }) (a space's time tracking settings)
 *
 * onDone(action, result) runs after a change is saved.
 */
export function useWorkDialogs(onDone) {
  const [action, setAction] = useState(null);
  const open = useCallback((a) => setAction(a), []);
  const close = useCallback(() => setAction(null), []);

  const element = action ? (
    action.kind === 'members' ? (
      <SpaceMembersModal space={action} onClose={close} onChanged={() => onDone(action, null)} />
    ) : action.kind === 'client' ? (
      <ClientLinkModal place={action} onClose={close} onDone={(r) => { close(); onDone(action, r); }} />
    ) : action.kind === 'space-time' ? (
      <SpaceTimeModal space={action} onClose={close} onDone={(r) => { close(); onDone(action, r); }} />
    ) : action.kind === 'delete' ? (
      <DeleteModal action={action} onClose={close} onDone={(r) => { close(); onDone(action, r); }} />
    ) : (
      <NameModal action={action} onClose={close} onDone={(r) => { close(); onDone(action, r); }} />
    )
  ) : null;

  return { open, element };
}

function headingFor(action) {
  switch (action.kind) {
    case 'create-folder':
      return { heading: 'Create a folder', label: 'Folders', button: 'Create folder', field: 'Folder name', placeholder: 'Website' };
    case 'create-project':
      return { heading: 'Create a project', label: 'Projects', button: 'Create project', field: 'Project name', placeholder: 'Website refresh' };
    case 'create-task':
      return action.parentTaskId
        ? { heading: 'Add a subtask', label: 'Tasks', button: 'Add subtask', field: 'Subtask name', placeholder: 'Write headline' }
        : { heading: 'Create a task', label: 'Tasks', button: 'Create task', field: 'Task name', placeholder: 'Homepage hero copy' };
    case 'save-template':
      return {
        heading: `Save ${action.type} as a template`,
        label: action.name,
        button: 'Save template',
        field: 'Template name',
        placeholder: action.type === 'task' ? 'Blog post' : 'Website launch'
      };
    default:
      return {
        heading: `Rename ${TYPE_NAMES[action.type]}`,
        label: action.name,
        button: 'Save',
        field: 'Name',
        placeholder: ''
      };
  }
}

function NameModal({ action, onClose, onDone }) {
  const [name, setName] = useState(action.kind === 'rename' || action.kind === 'save-template' ? action.name : '');
  const [description, setDescription] = useState('');
  const [templates, setTemplates] = useState([]);
  const [templateId, setTemplateId] = useState('');
  const templateKind = { 'create-task': 'task', 'create-project': 'project' }[action.kind];
  useEffect(() => {
    if (templateKind) api.templates(templateKind).then(setTemplates).catch(() => setTemplates([]));
  }, [templateKind]);
  const [projectId, setProjectId] = useState(action.projectId ?? action.projects?.[0]?.id ?? '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const h = headingFor(action);
  const chooseProject = action.kind === 'create-task' && !action.parentTaskId && !action.projectId;

  useEffect(() => setError(null), [name]);

  async function submit() {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      let result;
      if (action.kind === 'create-folder') result = await api.createFolder({ spaceId: action.spaceId, name });
      else if (action.kind === 'create-project') {
        const input = { spaceId: action.spaceId, folderId: action.folderId, name };
        result = templateId ? await api.createProjectFromTemplate(templateId, input) : await api.createProject(input);
      } else if (action.kind === 'create-task') {
        const input = {
          projectId,
          parentTaskId: action.parentTaskId,
          statusId: action.statusId,
          dueDate: action.dueDate,
          title: name
        };
        result = templateId ? await api.createTaskFromTemplate(templateId, input) : await api.createTask(input);
      } else if (action.kind === 'save-template') {
        const fn = action.type === 'task' ? api.saveTaskTemplate : api.saveProjectTemplate;
        result = await fn(action.id, { name, description });
      } else {
        const fn = { space: api.renameSpace, folder: api.renameFolder, project: api.renameProject }[action.type];
        result = action.type === 'task' ? await api.updateTask(action.id, { title: name }) : await fn(action.id, name);
      }
      onDone(result);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      size="sm"
      modalHeading={h.heading}
      modalLabel={h.label}
      primaryButtonText={busy ? 'Saving…' : h.button}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !name.trim() || (chooseProject && !projectId)}
      shouldSubmitOnEnter
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        {error && !error.field && (
          <InlineNotification kind="error" title="Could not save" subtitle={error.message} lowContrast hideCloseButton />
        )}
        {templates.length > 0 && (
          <Select
            id="work-template"
            labelText="Start from"
            value={templateId}
            onChange={(e) => {
              setTemplateId(e.target.value);
              const t = templates.find((x) => x.id === e.target.value);
              if (t && !name.trim()) setName(t.name);
            }}
          >
            <SelectItem value="" text={templateKind === 'task' ? 'Blank task' : 'Blank project'} />
            {templates.map((t) => (
              <SelectItem key={t.id} value={t.id} text={`Template: ${t.name}`} />
            ))}
          </Select>
        )}
        {chooseProject && (
          <Select id="task-project" labelText="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {action.projects.map((p) => (
              <SelectItem key={p.id} value={p.id} text={p.name} />
            ))}
          </Select>
        )}
        <TextInput
          id="work-name"
          data-modal-primary-focus
          labelText={h.field}
          placeholder={h.placeholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
          invalid={!!error?.field}
          invalidText={error?.field ? error.message : undefined}
        />
        {action.kind === 'save-template' && (
          <TextInput
            id="template-description"
            labelText="Description (optional)"
            helperText={
              action.type === 'task'
                ? 'Saves the description, priority, tags, people, checklists, custom field values and subtasks. Dates are not saved.'
                : 'Saves every task in the project with its subtasks, checklists and custom field values. Dates are not saved.'
            }
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Stack>
    </Modal>
  );
}

const DELETE_WARNINGS = {
  space: 'Every folder, project, task, comment and file in this space will be deleted.',
  folder: 'Every project in this folder, with its tasks, comments and files, will be deleted.',
  project: 'Every task in this project, with its comments and files, will be deleted.',
  task: 'Its subtasks, checklists, comments and files will be deleted too.'
};

function DeleteModal({ action, onClose, onDone }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      const fn = {
        space: api.deleteSpace,
        folder: api.deleteFolder,
        project: api.deleteProject,
        task: api.deleteTask
      }[action.type];
      onDone(await fn(action.id));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      danger
      size="sm"
      modalHeading={`Delete ${action.name}?`}
      modalLabel={`Delete ${TYPE_NAMES[action.type]}`}
      primaryButtonText={busy ? 'Deleting…' : 'Delete'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={5}>
        <p className="granite-type-body-01">{DELETE_WARNINGS[action.type]} This cannot be undone.</p>
        {error && <InlineNotification kind="error" title="Could not delete" subtitle={error.message} lowContrast hideCloseButton />}
      </Stack>
    </Modal>
  );
}
