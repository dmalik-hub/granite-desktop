import { Fragment, useEffect, useState } from 'react';
import {
  DataTableSkeleton,
  InlineNotification,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow
} from '@carbon/react';
import { Checkmark } from '@carbon/icons-react';
import { api } from '../api.js';

/**
 * Settings > Roles: the five built-in roles and what each one can do.
 * Read-only: the roles are fixed. Plain Carbon tables (TableContainer with a
 * title and description, carbon-website components/data-table/usage.mdx).
 */
export default function RolesTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.roles().then(setData).catch(setError);
  }, []);

  if (error) return <InlineNotification kind="error" title="Could not load roles" subtitle={error.message} hideCloseButton />;
  if (!data) return <DataTableSkeleton columnCount={3} rowCount={5} showHeader={false} showToolbar={false} />;

  const { roles, permissions } = data;
  const areas = [...new Set(permissions.map((p) => p.area))];

  return (
    <Stack gap={7}>
      <TableContainer title="Roles" description="Every person has one of these built-in roles. The Owner is the account holder and can’t be changed.">
        <Table aria-label="Roles">
          <TableHead>
            <TableRow>
              <TableHeader>Role</TableHeader>
              <TableHeader>What it is for</TableHeader>
              <TableHeader>Active users</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {roles.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.name}</TableCell>
                <TableCell>{r.description}</TableCell>
                <TableCell>{r.userCount}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <TableContainer
        title="What each role can do"
        description="Access to a space also matters: a private space is open only to its members, and guests can only view or comment there."
      >
        <Table aria-label="Permissions by role" size="sm">
          <TableHead>
            <TableRow>
              <TableHeader>Permission</TableHeader>
              {roles.map((r) => (
                <TableHeader key={r.id}>{r.name}</TableHeader>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {areas.map((area) => (
              <Fragment key={area}>
                <TableRow>
                  <TableCell colSpan={roles.length + 1} className="granite-type-heading-compact-01">
                    {area}
                  </TableCell>
                </TableRow>
                {permissions
                  .filter((p) => p.area === area)
                  .map((p) => (
                    <TableRow key={p.key}>
                      <TableCell>{p.description}</TableCell>
                      {roles.map((r) => (
                        <TableCell key={r.id}>
                          {r.permissions.includes(p.key) ? (
                            <Checkmark aria-label={`${r.name}: allowed`} />
                          ) : (
                            <span className="cds--visually-hidden">{`${r.name}: not allowed`}</span>
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
