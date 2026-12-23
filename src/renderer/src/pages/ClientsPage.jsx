// Clients (CRM): the list of clients, and one client with its details,
// contacts and the spaces and projects run for it.
//
// Carbon sources: data tables with a toolbar and row overflow menu
// (carbon-website components/data-table/usage.mdx), a structured list for the
// read-only details (components/structured-list/usage.mdx, "Default"),
// read-only tags for the status label (components/tag/usage.mdx) and
// remove versus delete (patterns/common-actions).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  Checkbox,
  Column,
  ComboBox,
  DataTable,
  DataTableSkeleton,
  Dropdown,
  Grid,
  InlineNotification,
  Link,
  Loading,
  Modal,
  OverflowMenu,
  OverflowMenuItem,
  Select,
  SelectItem,
  SkeletonText,
  Stack,
  StructuredListBody,
  StructuredListCell,
  StructuredListHead,
  StructuredListRow,
  StructuredListWrapper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TableToolbar,
  TableToolbarContent,
  TableToolbarSearch,
  Tag,
  TextArea,
  TextInput,
  Tile
} from '@carbon/react';
import { Add, Edit, Enterprise, Report } from '@carbon/icons-react';
import { CrumbLink } from './PlaceholderPage.jsx';
import HelpLink from '../manual/HelpLink.jsx';
import { FormError, useForm } from '../shell/useForm.jsx';
import { Billing, ClientInvoices } from '../invoices/ClientBilling.jsx';
import { matches } from '../work/ClientLinkModal.jsx';
import { api } from '../api.js';

const STATUSES = {
  lead: { label: 'Lead', tag: 'blue' },
  active: { label: 'Active', tag: 'green' },
  paused: { label: 'Paused', tag: 'warm-gray' },
  former: { label: 'Former', tag: 'gray' }
};

const FILTERS = [
  { id: 'current', text: 'All current clients' },
  ...Object.entries(STATUSES).map(([id, s]) => ({ id, text: s.label })),
  { id: 'archived', text: 'Archived' }
];

/** Status label of a client; an archived client shows only that. */
export function ClientTag({ client }) {
  const s = client.archivedAt ? { label: 'Archived', tag: 'outline' } : STATUSES[client.status];
  return (
    <Tag type={s.tag} size="sm" className="granite-tag-tight">
      {s.label}
    </Tag>
  );
}

const NotSet = () => <span className="granite-muted">Not set</span>;

/** A link that opens a page inside Granite. */
function PageLink({ to, navigate, children }) {
  return (
    <Link
      href="#"
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </Link>
  );
}

/** Opens a new message in the PC's email app. */
function EmailLink({ email }) {
  if (!email) return <NotSet />;
  return (
    <Link href={`mailto:${encodeURIComponent(email).replace('%40', '@')}`} target="_blank" rel="noreferrer">
      {email}
    </Link>
  );
}

const CLIENT_HEADERS = [
  { key: 'name', header: 'Name' },
  { key: 'status', header: 'Status' },
  { key: 'industry', header: 'Industry' },
  { key: 'mainContact', header: 'Main contact' },
  { key: 'projectCount', header: 'Projects' },
  { key: 'openTasks', header: 'Open tasks' }
];

export default function ClientsPage({ route, user, navigate, onListsChanged }) {
  const canManage = user.permissions.includes('clients.manage');
  const [clients, setClients] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('current');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState(route.notice ?? null);

  useEffect(() => {
    api.clients().then(setClients).catch(setError);
  }, []);
  // "New client" (+) in the side panel. The request is cleared from the route
  // once handled, so it can't reopen later.
  useEffect(() => {
    if (!route.create) return;
    if (canManage) setCreating(true);
    navigate({ ...route, create: undefined });
  }, [route, canManage, navigate]);

  const byId = useMemo(() => new Map((clients ?? []).map((c) => [c.id, c])), [clients]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (clients ?? [])
      .filter((c) => (filter === 'archived' ? c.archivedAt : !c.archivedAt && (filter === 'current' || c.status === filter)))
      .filter((c) => !q || [c.name, c.industry, c.mainContact].some((v) => v?.toLowerCase().includes(q)))
      .map((c) => ({ ...c, industry: c.industry ?? '', mainContact: c.mainContact ?? '' }));
  }, [clients, query, filter]);

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        <BreadcrumbItem isCurrentPage>Clients</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Clients</h1>
          <p className="granite-type-body-01 granite-muted">The companies you work for, their contacts and the work you run for them.</p>
        </div>
        <div className="granite-page__actions">
          <HelpLink topic="clients" navigate={navigate} />
        </div>
      </div>

      {notice && <InlineNotification kind="success" title={notice} lowContrast onCloseButtonClick={() => setNotice(null)} />}
      {error && <InlineNotification kind="error" title="Could not load clients" subtitle={error.message} hideCloseButton />}
      {!clients && !error && <DataTableSkeleton headers={CLIENT_HEADERS} columnCount={CLIENT_HEADERS.length} rowCount={3} showHeader={false} />}

      {clients && !clients.length && (
        <Tile className="granite-empty">
          <Enterprise size={32} className="granite-empty__icon" aria-hidden="true" />
          <h2 className="granite-type-heading-03">{canManage ? 'Start by adding a client' : 'No clients yet'}</h2>
          <p className="granite-type-body-01">
            {canManage
              ? 'Keep each client’s details and contacts here, then link the spaces and projects you run for them.'
              : 'Clients your team adds will show here.'}
          </p>
          {canManage && (
            <Button renderIcon={Add} onClick={() => setCreating(true)}>
              Add client
            </Button>
          )}
        </Tile>
      )}

      {clients?.length > 0 && (
        <>
          <div className="granite-filters" role="group" aria-label="Filters">
            <Dropdown
              id="clients-filter"
              titleText="Show"
              label="All current clients"
              size="md"
              items={FILTERS}
              itemToString={(i) => i?.text ?? ''}
              selectedItem={FILTERS.find((f) => f.id === filter)}
              onChange={({ selectedItem }) => setFilter(selectedItem.id)}
            />
          </div>
          <DataTable rows={rows} headers={CLIENT_HEADERS} isSortable>
            {({ rows: tableRows, headers, getHeaderProps, getRowProps, getTableProps, getToolbarProps, getTableContainerProps }) => (
              <TableContainer {...getTableContainerProps()}>
                <TableToolbar {...getToolbarProps()} aria-label="Clients toolbar">
                  <TableToolbarContent>
                    <TableToolbarSearch
                      value={query}
                      onChange={(e) => setQuery(e ? e.target.value : '')}
                      placeholder="Search clients"
                      persistent
                    />
                    {canManage && (
                      <Button renderIcon={Add} onClick={() => setCreating(true)}>
                        Add client
                      </Button>
                    )}
                  </TableToolbarContent>
                </TableToolbar>
                <Table {...getTableProps()} aria-label="Clients">
                  <TableHead>
                    <TableRow>
                      {headers.map((header) => (
                        <TableHeader key={header.key} {...getHeaderProps({ header })}>
                          {header.header}
                        </TableHeader>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {tableRows.map((row) => {
                      const c = byId.get(row.id);
                      if (!c) return null;
                      return (
                        <TableRow key={row.id} {...getRowProps({ row })}>
                          <TableCell>
                            <PageLink to={{ page: 'client', id: c.id }} navigate={navigate}>
                              {c.name}
                            </PageLink>
                          </TableCell>
                          <TableCell>
                            <ClientTag client={c} />
                          </TableCell>
                          <TableCell>{c.industry || <NotSet />}</TableCell>
                          <TableCell>{c.mainContact || <NotSet />}</TableCell>
                          <TableCell>{c.projectCount}</TableCell>
                          <TableCell>{c.openTasks}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                {!tableRows.length && (
                  <p className="granite-type-body-01 granite-muted granite-table-empty">
                    {query.trim() ? `No clients here match “${query.trim()}”.` : 'No clients with this status.'}
                  </p>
                )}
              </TableContainer>
            )}
          </DataTable>
        </>
      )}

      {creating && (
        <ClientModal
          onClose={() => setCreating(false)}
          onSaved={(c) => {
            onListsChanged?.();
            navigate({ page: 'client', id: c.id });
          }}
        />
      )}
    </div>
  );
}

/** One client. */
export function ClientPage({ route, user, navigate, version, onListsChanged, onWorkChanged }) {
  const [client, setClient] = useState(null);
  const [error, setError] = useState(null);
  const [failed, setFailed] = useState(null); // a change that was not saved
  const [notice, setNotice] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind: 'edit' | 'archive' | 'delete' | 'contact' | 'delete-contact' | 'link', contact? }

  const load = useCallback(() => api.client(route.id).then(setClient).catch(setError), [route.id]);
  useEffect(() => {
    load();
  }, [load, version]);

  if (!client) {
    return error ? (
      <InlineNotification kind="error" title="Could not open this client" subtitle={error.message} hideCloseButton />
    ) : (
      <SkeletonText heading width="40%" />
    );
  }

  const saved = (next, message) => {
    setDialog(null);
    setFailed(null);
    setClient(next);
    setNotice(message);
    onListsChanged?.();
  };
  const run = async (fn, message) => {
    try {
      saved(await fn(), message);
    } catch (e) {
      setNotice(null);
      setFailed(e);
    }
  };
  const linked = async (message) => {
    setDialog(null);
    setNotice(message);
    onWorkChanged?.();
    await load();
  };
  const unlink = async (item) => {
    try {
      await api.setPlaceClient({ type: item.type, id: item.id }, null);
      setFailed(null);
      await linked(`${item.name} is no longer linked to ${client.name}.`);
    } catch (e) {
      setNotice(null);
      setFailed(e);
    }
  };
  const close = () => setDialog(null);

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'clients' })}>Clients</CrumbLink>
        <BreadcrumbItem isCurrentPage>{client.name}</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">{client.name}</h1>
          <ClientTag client={client} />
        </div>
        <div className="granite-page__actions">
          <Button kind="tertiary" renderIcon={Report} onClick={() => navigate({ page: 'client-report', id: client.id })}>
            Progress report
          </Button>
          {client.canManage && (
            <Button kind="tertiary" renderIcon={Edit} onClick={() => setDialog({ kind: 'edit' })}>
              Edit client
            </Button>
          )}
          <HelpLink topic="clients" section="client-page" navigate={navigate} />
          {client.canManage && (
            <OverflowMenu flipped size="lg" iconDescription="Client options" aria-label="Client options">
              {client.archivedAt ? (
                <OverflowMenuItem
                  itemText="Restore client"
                  onClick={() => run(() => api.setClientArchived(client.id, false), `${client.name} was restored.`)}
                />
              ) : (
                <OverflowMenuItem itemText="Archive client" onClick={() => setDialog({ kind: 'archive' })} />
              )}
              <OverflowMenuItem itemText="Delete client" isDelete hasDivider onClick={() => setDialog({ kind: 'delete' })} />
            </OverflowMenu>
          )}
        </div>
      </div>

      <Stack gap={9}>
        {(notice || failed) && (
          <div>
            {notice && <InlineNotification kind="success" title={notice} lowContrast onCloseButtonClick={() => setNotice(null)} />}
            {failed && (
              <InlineNotification kind="error" title="Not saved" subtitle={failed.message} lowContrast onCloseButtonClick={() => setFailed(null)} />
            )}
          </div>
        )}
        <Details client={client} />
        <Billing
          client={client}
          onSaved={() => {
            setFailed(null);
            setNotice('Billing details saved.');
          }}
        />
        <Contacts
          client={client}
          onAdd={() => setDialog({ kind: 'contact' })}
          onEdit={(contact) => setDialog({ kind: 'contact', contact })}
          onDelete={(contact) => setDialog({ kind: 'delete-contact', contact })}
          onMakeMain={(k) => run(() => api.updateContact(k.id, { ...k, isPrimary: true }), `${k.name} is now the main contact.`)}
        />
        <LinkedWork client={client} navigate={navigate} onLink={() => setDialog({ kind: 'link' })} onUnlink={unlink} />
        {user.permissions.includes('invoices.manage') && <ClientInvoices client={client} navigate={navigate} />}
      </Stack>

      {dialog?.kind === 'edit' && <ClientModal client={client} onClose={close} onSaved={(c) => saved(c, 'Client details saved.')} />}
      {dialog?.kind === 'contact' && (
        <ContactModal client={client} contact={dialog.contact} onClose={close} onSaved={(c, name) => saved(c, `${name} was ${dialog.contact ? 'updated' : 'added'}.`)} />
      )}
      {dialog?.kind === 'link' && <LinkModal client={client} onClose={close} onLinked={(name) => linked(`${name} is now linked to ${client.name}.`)} />}
      {dialog?.kind === 'archive' && (
        <ConfirmModal
          label="Clients"
          heading={`Archive ${client.name}?`}
          button="Archive"
          body="It leaves the list of current clients and can’t be linked to new work. Its contacts, spaces and projects stay as they are. You can restore it at any time."
          onClose={close}
          onConfirm={async () => saved(await api.setClientArchived(client.id, true), `${client.name} was archived.`)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmModal
          danger
          label="Clients"
          heading={`Delete ${client.name}?`}
          button="Delete"
          body="The client and its contacts will be deleted. Its spaces, projects and tasks stay, without a client. This cannot be undone."
          onClose={close}
          onConfirm={async () => {
            await api.deleteClient(client.id);
            onWorkChanged?.();
            navigate({ page: 'clients', notice: `${client.name} was deleted.` });
          }}
        />
      )}
      {dialog?.kind === 'delete-contact' && (
        <ConfirmModal
          danger
          label={client.name}
          heading={`Delete ${dialog.contact.name}?`}
          button="Delete"
          body="This contact’s details will be deleted. This cannot be undone."
          onClose={close}
          onConfirm={async () => saved(await api.deleteContact(dialog.contact.id), `${dialog.contact.name} was deleted.`)}
        />
      )}
    </div>
  );
}

function Details({ client }) {
  const facts = [
    ['Industry', client.industry],
    [
      'Website',
      client.website &&
        (client.website.startsWith('https://') ? (
          <Link href={client.website} target="_blank" rel="noreferrer">
            {client.website.replace(/^https:\/\//, '')}
          </Link>
        ) : (
          client.website
        ))
    ],
    ['Email', client.email && <EmailLink email={client.email} />],
    ['Phone', client.phone],
    ['Notes', client.notes && <span className="granite-prewrap">{client.notes}</span>]
  ];
  return (
    <section aria-labelledby="client-details">
      <h2 id="client-details" className="granite-section__title">
        Details
      </h2>
      <Grid>
        <Column sm={4} md={8} lg={10}>
          <StructuredListWrapper isCondensed aria-label="Client details" className="granite-client__details">
            <StructuredListHead>
              <StructuredListRow head>
                <StructuredListCell head>Detail</StructuredListCell>
                <StructuredListCell head>Value</StructuredListCell>
              </StructuredListRow>
            </StructuredListHead>
            <StructuredListBody>
              {facts.map(([label, value]) => (
                <StructuredListRow key={label}>
                  <StructuredListCell noWrap>{label}</StructuredListCell>
                  <StructuredListCell>{value || <NotSet />}</StructuredListCell>
                </StructuredListRow>
              ))}
            </StructuredListBody>
          </StructuredListWrapper>
        </Column>
      </Grid>
    </section>
  );
}

const CONTACT_HEADERS = [
  { key: 'name', header: 'Name' },
  { key: 'jobTitle', header: 'Job title' },
  { key: 'email', header: 'Email' },
  { key: 'phone', header: 'Phone' },
  { key: 'notes', header: 'Notes' }
];

function Contacts({ client, onAdd, onEdit, onDelete, onMakeMain }) {
  const byId = new Map(client.contacts.map((k) => [k.id, k]));
  return (
    <DataTable rows={client.contacts} headers={CONTACT_HEADERS}>
      {({ rows, headers, getHeaderProps, getRowProps, getTableProps, getToolbarProps, getTableContainerProps }) => (
        <TableContainer title="Contacts" description={`The people you work with at ${client.name}.`} {...getTableContainerProps()}>
          {client.canManage && (
            <TableToolbar {...getToolbarProps()} aria-label="Contacts toolbar">
              <TableToolbarContent>
                <Button renderIcon={Add} onClick={onAdd}>
                  Add contact
                </Button>
              </TableToolbarContent>
            </TableToolbar>
          )}
          {client.contacts.length > 0 ? (
            <Table {...getTableProps()} aria-label="Contacts">
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader key={header.key} {...getHeaderProps({ header })}>
                      {header.header}
                    </TableHeader>
                  ))}
                  {client.canManage && <TableHeader aria-label="Actions" />}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => {
                  const k = byId.get(row.id);
                  if (!k) return null;
                  return (
                    <TableRow key={row.id} {...getRowProps({ row })}>
                      <TableCell>
                        {k.name}
                        {k.isPrimary && <span className="granite-muted"> (main contact)</span>}
                      </TableCell>
                      <TableCell>{k.jobTitle || <NotSet />}</TableCell>
                      <TableCell>
                        <EmailLink email={k.email} />
                      </TableCell>
                      <TableCell>{k.phone || <NotSet />}</TableCell>
                      <TableCell>{k.notes ? <span className="granite-prewrap">{k.notes}</span> : <NotSet />}</TableCell>
                      {client.canManage && (
                        <TableCell className="cds--table-column-menu">
                          <OverflowMenu size="sm" flipped aria-label={`Actions for ${k.name}`} iconDescription={`Actions for ${k.name}`}>
                            <OverflowMenuItem itemText="Edit" onClick={() => onEdit(k)} />
                            {!k.isPrimary && <OverflowMenuItem itemText="Make main contact" onClick={() => onMakeMain(k)} />}
                            <OverflowMenuItem itemText="Delete" isDelete hasDivider onClick={() => onDelete(k)} />
                          </OverflowMenu>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="granite-type-body-01 granite-muted granite-table-empty">
              No contacts yet.{client.canManage ? ' Choose “Add contact” to add the first one.' : ''}
            </p>
          )}
        </TableContainer>
      )}
    </DataTable>
  );
}

const WORK_HEADERS = [
  { key: 'name', header: 'Name' },
  { key: 'kind', header: 'Type' },
  { key: 'spaceName', header: 'Space' },
  { key: 'openTasks', header: 'Open tasks' },
  { key: 'doneTasks', header: 'Done tasks' }
];

function LinkedWork({ client, navigate, onLink, onUnlink }) {
  const items = [
    ...client.spaces.map((s) => ({ ...s, type: 'space', kind: 'Space', spaceName: s.name })),
    ...client.projects.map((p) => ({ ...p, type: 'project', kind: 'Project' }))
  ];
  const byId = new Map(items.map((i) => [i.id, i]));
  const anyUnlink = items.some((i) => i.canUnlink);
  return (
    <DataTable rows={items} headers={WORK_HEADERS}>
      {({ rows, headers, getHeaderProps, getRowProps, getTableProps, getToolbarProps, getTableContainerProps }) => (
        <TableContainer
          title="Spaces and projects"
          description="Work you run for this client. A linked space brings all its projects, except those linked to another client."
          {...getTableContainerProps()}
        >
          {!client.archivedAt && (
            <TableToolbar {...getToolbarProps()} aria-label="Spaces and projects toolbar">
              <TableToolbarContent>
                <Button kind="tertiary" renderIcon={Add} onClick={onLink}>
                  Link work
                </Button>
              </TableToolbarContent>
            </TableToolbar>
          )}
          {items.length > 0 ? (
            <Table {...getTableProps()} aria-label="Spaces and projects">
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader key={header.key} {...getHeaderProps({ header })}>
                      {header.header}
                    </TableHeader>
                  ))}
                  {anyUnlink && <TableHeader aria-label="Actions" />}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => {
                  const i = byId.get(row.id);
                  if (!i) return null;
                  return (
                    <TableRow key={row.id} {...getRowProps({ row })}>
                      <TableCell>
                        <PageLink to={{ page: i.type, id: i.id }} navigate={navigate}>
                          {i.name}
                        </PageLink>
                      </TableCell>
                      <TableCell>{i.kind}</TableCell>
                      <TableCell>{i.spaceName}</TableCell>
                      <TableCell>{i.openTasks}</TableCell>
                      <TableCell>{i.doneTasks}</TableCell>
                      {anyUnlink && (
                        <TableCell className="cds--table-column-menu">
                          {i.canUnlink && (
                            <OverflowMenu size="sm" flipped aria-label={`Actions for ${i.name}`} iconDescription={`Actions for ${i.name}`}>
                              <OverflowMenuItem itemText="Remove link" onClick={() => onUnlink(i)} />
                            </OverflowMenu>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="granite-type-body-01 granite-muted granite-table-empty">No spaces or projects are linked to this client yet.</p>
          )}
        </TableContainer>
      )}
    </DataTable>
  );
}

/**
 * Add or edit a client. Most fields are optional, so only the required one is
 * marked (carbon-website patterns/forms-pattern, "Optional vs. mandatory").
 */
function ClientModal({ client, onClose, onSaved }) {
  const { error, busy, field, run } = useForm('client-form', true, {
    name: client?.name ?? '',
    status: client?.status ?? 'active',
    industry: client?.industry ?? '',
    website: client?.website ?? '',
    email: client?.email ?? '',
    phone: client?.phone ?? '',
    notes: client?.notes ?? ''
  });
  return (
    <Modal
      open
      size="sm"
      modalLabel="Clients"
      modalHeading={client ? `Edit ${client.name}` : 'Add a client'}
      hasScrollingContent
      primaryButtonText={busy ? 'Saving…' : client ? 'Save changes' : 'Add client'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => run(async (v) => onSaved(client ? await api.updateClient(client.id, v) : await api.createClient(v)))}
    >
      <Stack gap={6}>
        <FormError error={error} title={client ? 'Changes not saved' : 'Client not added'} />
        <TextInput {...field('name', 'Name (required)')} data-modal-primary-focus />
        <Select {...field('status', 'Status')}>
          {Object.entries(STATUSES).map(([k, s]) => (
            <SelectItem key={k} value={k} text={s.label} />
          ))}
        </Select>
        <TextInput {...field('industry', 'Industry')} />
        <TextInput {...field('website', 'Website')} helperText="For example northwind.com" />
        <TextInput {...field('email', 'Email')} type="email" helperText="The company’s general address. Add people under Contacts." />
        <TextInput {...field('phone', 'Phone')} type="tel" />
        <TextArea {...field('notes', 'Notes')} rows={3} enableCounter maxCount={2000} />
      </Stack>
    </Modal>
  );
}

function ContactModal({ client, contact, onClose, onSaved }) {
  const first = !client.contacts.length;
  const { values, setValues, error, busy, field, run } = useForm('contact-form', true, {
    name: contact?.name ?? '',
    jobTitle: contact?.jobTitle ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    notes: contact?.notes ?? '',
    isPrimary: contact?.isPrimary ?? first
  });
  return (
    <Modal
      open
      size="sm"
      modalLabel={client.name}
      modalHeading={contact ? `Edit ${contact.name}` : 'Add a contact'}
      hasScrollingContent
      primaryButtonText={busy ? 'Saving…' : contact ? 'Save changes' : 'Add contact'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() =>
        run(async (v) => onSaved(contact ? await api.updateContact(contact.id, v) : await api.addContact(client.id, v), v.name.trim()))
      }
    >
      <Stack gap={6}>
        <FormError error={error} title={contact ? 'Changes not saved' : 'Contact not added'} />
        <TextInput {...field('name', 'Name (required)')} data-modal-primary-focus />
        <TextInput {...field('jobTitle', 'Job title')} />
        <TextInput {...field('email', 'Email')} type="email" />
        <TextInput {...field('phone', 'Phone')} type="tel" />
        <TextArea {...field('notes', 'Notes')} rows={3} enableCounter maxCount={2000} />
        {/* A client's first contact is always its main contact, so there is nothing to choose. */}
        {(contact || !first) && (
          <Checkbox
            id="contact-form-primary"
            labelText="Main contact"
            helperText="The person to reach first. Each client has one."
            checked={values.isPrimary}
            onChange={(_, { checked }) => setValues((v) => ({ ...v, isPrimary: checked }))}
          />
        )}
      </Stack>
    </Modal>
  );
}

const linkLabel = (i) =>
  i
    ? `${i.name} (${i.type === 'space' ? 'space' : `project in ${i.spaceName}`}${i.clientName ? `, now for ${i.clientName}` : ''})`
    : '';

function LinkModal({ client, onClose, onLinked }) {
  const [choices, setChoices] = useState(null);
  const [item, setItem] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.clientLinkChoices(client.id).then(setChoices).catch(setError);
  }, [client.id]);

  const submit = async () => {
    if (busy || !item) return;
    setBusy(true);
    setError(null);
    try {
      await api.setPlaceClient({ type: item.type, id: item.id }, client.id);
      onLinked(item.name);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      modalLabel={client.name}
      modalHeading="Link a space or project"
      primaryButtonText={busy ? 'Linking…' : 'Link'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !item}
      onRequestClose={onClose}
      onRequestSubmit={submit}
    >
      <Stack gap={6}>
        <p className="granite-type-body-01">
          Linking a space covers all its projects. If the work is for another client now, it moves to {client.name}.
        </p>
        <FormError error={error && { message: error.message }} title={choices ? 'Not linked' : 'Could not load your work'} />
        {choices ? (
          <ComboBox
            id="client-link-work"
            titleText="Space or project"
            placeholder="Choose a space or project"
            helperText={choices.length ? 'Only work you can change is listed.' : 'There is no other work you can link.'}
            items={choices}
            itemToString={linkLabel}
            shouldFilterItem={({ item: i, inputValue }) => matches(linkLabel(i), inputValue, linkLabel(item))}
            selectedItem={item}
            onChange={({ selectedItem }) => setItem(selectedItem ?? null)}
            autoAlign
          />
        ) : (
          !error && <Loading withOverlay={false} small description="Loading spaces and projects" />
        )}
      </Stack>
    </Modal>
  );
}

/** Archiving can be undone, so it is a transactional modal; deleting is a danger modal. */
function ConfirmModal({ danger = false, label, heading, button, body, onClose, onConfirm }) {
  const { error, busy, run } = useForm('client-confirm', true, {});
  return (
    <Modal
      open
      danger={danger}
      size="xs"
      modalLabel={label}
      modalHeading={heading}
      primaryButtonText={busy ? 'Saving…' : button}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => run(onConfirm)}
    >
      <Stack gap={5}>
        <p className="granite-type-body-01">{body}</p>
        <FormError error={error} title="Not saved" />
      </Stack>
    </Modal>
  );
}
