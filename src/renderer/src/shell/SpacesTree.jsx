import { useEffect, useState } from 'react';
import { FeatureFlags, Menu, MenuItem, MenuItemDivider, TreeNode, TreeView } from '@carbon/react';
import { Folder, Grid, ListBulleted } from '@carbon/icons-react';

// Tree node ids double as DOM ids, so they avoid characters like ":".
export const nodeId = (type, id) => `${type[0]}_${id}`;
export function parseNodeId(value) {
  const type = { s: 'space', f: 'folder', p: 'project' }[value?.[0]];
  return type ? { type, id: value.slice(2) } : null;
}

/** Ids of the nodes above the current page, so they can be opened. */
function ancestorsOf(spaces, current) {
  if (!current) return [];
  for (const s of spaces) {
    const sid = nodeId('space', s.id);
    if (current === sid) return [];
    for (const f of s.folders) {
      const fid = nodeId('folder', f.id);
      if (current === fid) return [sid];
      if (f.projects.some((p) => nodeId('project', p.id) === current)) return [sid, fid];
    }
    if (s.projects.some((p) => nodeId('project', p.id) === current)) return [sid];
  }
  return [];
}

/**
 * Space > Folder > Project tree. Uses Carbon's controllable TreeView API
 * (enable-treeview-controllable flag) so the highlighted node follows the
 * current page, including when you leave the tree for another page.
 */
export default function SpacesTree({ spaces, current, onOpen, menuItems }) {
  const [expanded, setExpanded] = useState(() => new Set(spaces.map((s) => nodeId('space', s.id))));
  // Right-click menu (Carbon Menu at the pointer, as useContextMenu does).
  const [menu, setMenu] = useState(null);

  // TreeNode spreads extra props onto its <li>, so onContextMenu works there.
  // Nodes are nested <li>s, so stop the event reaching the parent nodes.
  const contextProps = (node) =>
    menuItems
      ? {
          onContextMenu: (e) => {
            e.preventDefault();
            e.stopPropagation();
            const items = menuItems(node);
            if (items.length) setMenu({ x: e.clientX, y: e.clientY, node, items });
          }
        }
      : {};

  useEffect(() => {
    const open = ancestorsOf(spaces, current);
    if (open.length) setExpanded((prev) => new Set([...prev, ...open]));
  }, [spaces, current]);

  const toggleProps = (id) => ({
    id,
    isExpanded: expanded.has(id),
    onToggle: (isOpen) =>
      setExpanded((prev) => {
        const next = new Set(prev);
        if (isOpen) next.add(id);
        else next.delete(id);
        return next;
      })
  });

  const project = (p, s, f) => (
    <TreeNode
      key={p.id}
      id={nodeId('project', p.id)}
      label={p.name}
      renderIcon={ListBulleted}
      {...contextProps({ type: 'project', id: p.id, name: p.name, spaceId: s.id, folderId: f?.id ?? null })}
    />
  );

  return (
    <>
    <FeatureFlags enableTreeviewControllable>
      <TreeView
        label="Spaces"
        hideLabel
        size="xs"
        className="granite-tree"
        selected={current ? [current] : []}
        active={current ?? ''}
        onSelect={(ids) => {
          const target = parseNodeId(ids?.[0]);
          if (!target) return;
          // Opening a space or folder also shows what is inside it.
          if (target.type !== 'project') setExpanded((prev) => new Set([...prev, ids[0]]));
          onOpen(target);
        }}
      >
        {spaces.map((s) => {
          const sid = nodeId('space', s.id);
          const hasChildren = s.folders.length + s.projects.length > 0;
          return (
            <TreeNode
              key={s.id}
              label={s.name}
              renderIcon={Grid}
              {...(hasChildren ? toggleProps(sid) : { id: sid })}
              {...contextProps({ type: 'space', id: s.id, name: s.name, spaceId: s.id })}
            >
              {hasChildren
                ? [
                    ...s.folders.map((f) => {
                      const fid = nodeId('folder', f.id);
                      return (
                        <TreeNode
                          key={f.id}
                          label={f.name}
                          renderIcon={Folder}
                          {...(f.projects.length ? toggleProps(fid) : { id: fid })}
                          {...contextProps({ type: 'folder', id: f.id, name: f.name, spaceId: s.id, folderId: f.id })}
                        >
                          {f.projects.length ? f.projects.map((p) => project(p, s, f)) : undefined}
                        </TreeNode>
                      );
                    }),
                    ...s.projects.map((p) => project(p, s, null))
                  ]
                : undefined}
            </TreeNode>
          );
        })}
      </TreeView>
    </FeatureFlags>
    {menu && (
      <Menu open label={`${menu.node.name} actions`} mode="basic" size="sm" x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
        {menu.items.map((item, i) =>
          item === 'divider' ? (
            <MenuItemDivider key={`d${i}`} />
          ) : (
            <MenuItem key={item.label} label={item.label} kind={item.kind} onClick={item.onClick} />
          )
        )}
      </Menu>
    )}
    </>
  );
}
