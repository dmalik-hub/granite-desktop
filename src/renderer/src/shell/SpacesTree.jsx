import { useEffect, useState } from 'react';
import { FeatureFlags, TreeNode, TreeView } from '@carbon/react';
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
export default function SpacesTree({ spaces, current, onOpen }) {
  const [expanded, setExpanded] = useState(() => new Set(spaces.map((s) => nodeId('space', s.id))));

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

  const project = (p) => <TreeNode key={p.id} id={nodeId('project', p.id)} label={p.name} renderIcon={ListBulleted} />;

  return (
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
          if (target) onOpen(target);
        }}
      >
        {spaces.map((s) => {
          const sid = nodeId('space', s.id);
          const hasChildren = s.folders.length + s.projects.length > 0;
          return (
            <TreeNode key={s.id} label={s.name} renderIcon={Grid} {...(hasChildren ? toggleProps(sid) : { id: sid })}>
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
                        >
                          {f.projects.length ? f.projects.map(project) : undefined}
                        </TreeNode>
                      );
                    }),
                    ...s.projects.map(project)
                  ]
                : undefined}
            </TreeNode>
          );
        })}
      </TreeView>
    </FeatureFlags>
  );
}
