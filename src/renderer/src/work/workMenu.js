// The actions offered for a space, folder or project: in the sidebar tree's
// right-click menu and in the page header's overflow menu. The main process
// checks access again, so these only hide what the role can never do.

export function workMenuItems(node, user, dialogs) {
  const can = (key) => user.permissions.includes(key);
  const items = [];
  const rename = { label: `Rename ${node.type}`, onClick: () => dialogs.open({ kind: 'rename', ...node }) };
  const remove = {
    label: `Delete ${node.type}`,
    kind: 'danger',
    onClick: () => dialogs.open({ kind: 'delete', ...node })
  };

  const time = { label: 'Time tracking', onClick: () => dialogs.open({ kind: 'space-time', ...node }) };
  const client = { label: 'Client', onClick: () => dialogs.open({ kind: 'client', ...node }) };

  if (node.type === 'space') {
    if (can('folders.manage')) items.push({ label: 'New folder', onClick: () => dialogs.open({ kind: 'create-folder', spaceId: node.id }) });
    if (can('projects.create')) {
      items.push({ label: 'New project', onClick: () => dialogs.open({ kind: 'create-project', spaceId: node.id }) });
    }
    if (can('spaces.manage') || can('spaces.create')) {
      items.push('divider', { label: 'Members and access', onClick: () => dialogs.open({ kind: 'members', id: node.id, name: node.name }) });
      if (can('clients.view')) items.push(client);
      items.push(time);
      items.push(rename, remove);
    }
  }
  if (node.type === 'folder') {
    if (can('projects.create')) {
      items.push({
        label: 'New project',
        onClick: () => dialogs.open({ kind: 'create-project', spaceId: node.spaceId, folderId: node.id })
      });
    }
    if (can('folders.manage')) items.push('divider', rename, remove);
  }
  if (node.type === 'project') {
    if (can('tasks.create')) items.push({ label: 'New task', onClick: () => dialogs.open({ kind: 'create-task', projectId: node.id }) });
    if (can('projects.create') || can('projects.manage')) items.push('divider', ...(can('clients.view') ? [client] : []), rename, remove);
  }
  while (items[0] === 'divider') items.shift();
  return items;
}
