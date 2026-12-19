// Migration 002: built-in roles and the permission catalogue.
// System roles get fixed ids so code can refer to them safely.

const PERMISSIONS = [
  ['account.manage', 'Account', 'Edit the account holder (business) profile'],
  ['users.view', 'Users', 'See the list of users'],
  ['users.manage', 'Users', 'Create, edit, disable and reset passwords for users'],
  ['roles.manage', 'Users', 'Create and edit roles and their permissions'],
  ['clients.view', 'Clients', 'See clients'],
  ['clients.manage', 'Clients', 'Create, edit and archive clients'],
  ['spaces.create', 'Spaces', 'Create new spaces'],
  ['spaces.manage', 'Spaces', 'Edit, archive and manage members of any space'],
  ['spaces.view_all', 'Spaces', 'See every space, including private ones'],
  ['projects.create', 'Projects', 'Create projects in spaces the user can edit'],
  ['projects.manage', 'Projects', 'Edit and archive any project'],
  ['tasks.create', 'Tasks', 'Create tasks'],
  ['tasks.edit_any', 'Tasks', 'Edit any task, not only own or assigned ones'],
  ['tasks.delete', 'Tasks', 'Delete tasks'],
  ['comments.create', 'Tasks', 'Comment on tasks'],
  ['activity.view', 'Admin', 'See the activity log'],
  ['backup.manage', 'Admin', 'Back up and restore the database'],
  ['app.update', 'Admin', 'Install app updates']
];

const ALL = PERMISSIONS.map(([key]) => key);

const ROLES = [
  {
    id: 'role_owner', key: 'owner', name: 'Owner', rank: 100,
    description: 'Account holder. Full access, cannot be removed.',
    permissions: ALL
  },
  {
    id: 'role_admin', key: 'admin', name: 'Admin', rank: 80,
    description: 'Manages users, clients and all work.',
    permissions: ALL.filter((k) => k !== 'account.manage')
  },
  {
    id: 'role_manager', key: 'manager', name: 'Manager', rank: 60,
    description: 'Runs spaces and projects, manages clients.',
    permissions: [
      'users.view', 'clients.view', 'clients.manage', 'spaces.create', 'spaces.manage',
      'projects.create', 'projects.manage', 'tasks.create', 'tasks.edit_any',
      'tasks.delete', 'comments.create', 'activity.view'
    ]
  },
  {
    id: 'role_member', key: 'member', name: 'Member', rank: 40,
    description: 'Works on tasks in the spaces they belong to.',
    permissions: ['users.view', 'clients.view', 'projects.create', 'tasks.create', 'comments.create']
  },
  {
    id: 'role_guest', key: 'guest', name: 'Guest', rank: 10,
    description: 'Read-only access to spaces they are invited to; can comment.',
    permissions: ['comments.create']
  }
];

export default {
  version: 2,
  name: 'seed_roles',
  up(db) {
    const insertPerm = db.prepare(
      'INSERT INTO permissions (key, area, description) VALUES (?, ?, ?)'
    );
    for (const p of PERMISSIONS) insertPerm.run(...p);

    const insertRole = db.prepare(
      `INSERT INTO roles (id, key, name, description, is_system, rank)
       VALUES (@id, @key, @name, @description, 1, @rank)`
    );
    const grant = db.prepare(
      'INSERT INTO role_permissions (role_id, permission_key) VALUES (?, ?)'
    );
    for (const role of ROLES) {
      insertRole.run(role);
      for (const key of role.permissions) grant.run(role.id, key);
    }
  }
};
