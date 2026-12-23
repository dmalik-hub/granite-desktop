// A client's billing details: who and where invoices go to, and at what rate.
import { useEffect, useState } from 'react';
import { InlineNotification, Loading, Modal, Stack, TextInput } from '@carbon/react';
import { FormError, useForm } from '../shell/useForm.jsx';
import { CurrencyField } from './money.jsx';
import { api } from '../api.js';

export const BILLING_KEYS = ['billingName', 'billingEmail', 'addressLine1', 'addressLine2', 'city', 'region', 'postalCode', 'country', 'taxId'];

export default function BillingModal({ client, onClose, onSaved }) {
  const [billing, setBilling] = useState(null);
  const [failed, setFailed] = useState(null);
  const { values, setValues, error, busy, field, run } = useForm('billing', true, {});
  useEffect(() => {
    api
      .clientBilling(client.id)
      .then((b) => {
        setBilling(b);
        setValues(Object.fromEntries([...BILLING_KEYS, 'currency', 'hourlyRate'].map((k) => [k, b[k] ?? ''])));
      })
      .catch(setFailed);
  }, [client.id, setValues]);

  return (
    <Modal
      open
      size="sm"
      modalLabel={client.name}
      modalHeading="Edit billing details"
      hasScrollingContent
      primaryButtonText={busy ? 'Saving…' : 'Save changes'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !billing}
      onRequestClose={onClose}
      onRequestSubmit={() => run(async (v) => onSaved(await api.updateClientBilling(client.id, v)))}
    >
      {failed && <InlineNotification kind="error" title="Could not load the billing details" subtitle={failed.message} lowContrast hideCloseButton />}
      {!billing && !failed && <Loading withOverlay={false} small description="Loading billing details" />}
      {billing && (
        <Stack gap={6}>
          <FormError error={error} title="Changes not saved" />
          <TextInput {...field('billingName', 'Name on invoices')} helperText={`If it differs from ${client.name}.`} data-modal-primary-focus />
          <TextInput {...field('addressLine1', 'Address line 1')} />
          <TextInput {...field('addressLine2', 'Address line 2')} />
          <TextInput {...field('city', 'City')} />
          <TextInput {...field('region', 'State or region')} />
          <TextInput {...field('postalCode', 'Postal code')} />
          <TextInput {...field('country', 'Country')} />
          <TextInput {...field('taxId', 'Tax ID')} />
          <TextInput {...field('billingEmail', 'Billing email')} type="email" helperText="If it differs from the client’s email." />
          {billing.canInvoice && (
            <>
              <CurrencyField
                id="billing-currency"
                value={values.currency}
                placeholder={`Same as your account (${billing.accountCurrency})`}
                helperText="New invoices use it. Existing ones keep theirs."
                onChange={(currency) => setValues((v) => ({ ...v, currency }))}
                error={error?.field === 'currency' ? error.message : null}
              />
              <TextInput {...field('hourlyRate', `Hourly rate (${values.currency || billing.accountCurrency})`)} />
            </>
          )}
        </Stack>
      )}
    </Modal>
  );
}
