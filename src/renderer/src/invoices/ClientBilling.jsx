// The Billing and Invoices parts of a client's page.
import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Column,
  Grid,
  InlineNotification,
  StructuredListBody,
  StructuredListCell,
  StructuredListHead,
  StructuredListRow,
  StructuredListWrapper
} from '@carbon/react';
import { Add, Edit } from '@carbon/icons-react';
import BillingModal from './BillingModal.jsx';
import InvoicesTable from './InvoiceTables.jsx';
import NewInvoiceModal from './NewInvoiceModal.jsx';
import { api } from '../api.js';

export function Billing({ client, onSaved }) {
  const [billing, setBilling] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => api.clientBilling(client.id).then(setBilling).catch(setError), [client.id]);
  useEffect(() => {
    load();
  }, [load, client]);

  if (error) return <InlineNotification kind="error" title="Could not load the billing details" subtitle={error.message} hideCloseButton />;
  if (!billing) return null;
  const address = [
    billing.addressLine1,
    billing.addressLine2,
    [billing.city, billing.region, billing.postalCode].filter(Boolean).join(', '),
    billing.country
  ].filter(Boolean);
  const facts = [
    ['Name on invoices', billing.billingName ?? client.name],
    ['Address', address.length > 0 && <span className="granite-prewrap">{address.join('\n')}</span>],
    ['Tax ID', billing.taxId],
    ['Billing email', billing.billingEmail ?? client.email],
    ...(billing.canInvoice
      ? [
          ['Currency', billing.currency ?? `${billing.accountCurrency} (same as your account)`],
          ['Hourly rate', billing.hourlyRate && `${billing.hourlyRate} ${billing.currency ?? billing.accountCurrency}`]
        ]
      : [])
  ];
  return (
    <section aria-labelledby="client-billing">
      <Grid>
        <Column sm={4} md={8} lg={10}>
          <div className="granite-section__head">
            <h2 id="client-billing" className="granite-section__title">
              Billing
            </h2>
            {billing.canManage && (
              <Button kind="ghost" size="sm" renderIcon={Edit} onClick={() => setEditing(true)}>
                Edit billing
              </Button>
            )}
          </div>
          <StructuredListWrapper isCondensed aria-label="Billing details" className="granite-client__details">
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
                  <StructuredListCell>{value || <span className="granite-muted">Not set</span>}</StructuredListCell>
                </StructuredListRow>
              ))}
            </StructuredListBody>
          </StructuredListWrapper>
        </Column>
      </Grid>
      {editing && (
        <BillingModal
          client={client}
          onClose={() => setEditing(false)}
          onSaved={(b) => {
            setEditing(false);
            setBilling(b);
            onSaved();
          }}
        />
      )}
    </section>
  );
}

/** Only for roles with invoices.manage. */
export function ClientInvoices({ client, navigate }) {
  const [invoices, setInvoices] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    api.invoices(client.id).then(setInvoices).catch(setError);
  }, [client.id]);
  if (error) return <InlineNotification kind="error" title="Could not load invoices" subtitle={error.message} hideCloseButton />;
  if (!invoices) return null;
  return (
    <>
      <InvoicesTable
        invoices={invoices}
        title="Invoices"
        description={`What you have billed ${client.name}. Totals include tax.`}
        navigate={navigate}
        empty="No invoices yet."
        action={
          <Button kind="tertiary" renderIcon={Add} onClick={() => setCreating(true)}>
            New invoice
          </Button>
        }
      />
      {creating && <NewInvoiceModal client={client} onClose={() => setCreating(false)} onCreated={(i) => navigate({ page: 'invoice', id: i.id })} />}
    </>
  );
}
