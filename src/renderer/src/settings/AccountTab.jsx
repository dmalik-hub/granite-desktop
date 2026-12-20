import { useEffect, useState } from 'react';
import { Button, Column, Form, Grid, InlineNotification, Loading, Stack, TextInput } from '@carbon/react';
import { api } from '../api.js';

const FIELDS = [
  'businessName', 'legalName', 'taxId', 'email', 'phone', 'website',
  'addressLine1', 'addressLine2', 'city', 'region', 'postalCode', 'country'
];

/**
 * Settings > Account: the account holder (business) profile. The Owner edits
 * it; everyone else sees it in Carbon's read-only state (carbon-website
 * patterns/read-only-states-pattern: "Permissions" use case). Layout as in
 * the forms pattern: single column with related fields on one line (city,
 * region, postal code), 32px between fields, 40px between groups and 48px
 * before the left-aligned primary button.
 */
export default function AccountTab({ onSaved }) {
  const [values, setValues] = useState(null);
  const [meta, setMeta] = useState({});
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .accountProfile()
      .then((a) => {
        setMeta({ canEdit: a.canEdit, holderName: a.holderName });
        setValues(Object.fromEntries(FIELDS.map((k) => [k, a[k] ?? ''])));
      })
      .catch(setError);
  }, []);

  if (!values) {
    return error ? (
      <InlineNotification kind="error" title="Could not load the account" subtitle={error.message} hideCloseButton />
    ) : (
      <Loading withOverlay={false} small description="Loading the account" />
    );
  }

  const readOnly = !meta.canEdit;
  const field = (key, label, extra = {}) => ({
    id: `account-${key}`,
    labelText: label,
    value: values[key],
    readOnly,
    onChange: (e) => {
      setSaved(false);
      setValues((v) => ({ ...v, [key]: e.target.value }));
    },
    invalid: error?.field === key,
    invalidText: error?.field === key ? error.message : undefined,
    ...extra
  });

  async function save(e) {
    e.preventDefault();
    if (busy || readOnly) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api.updateAccount(values);
      setSaved(true);
      onSaved?.();
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <Grid>
      <Column sm={4} md={6} lg={8}>
        <Form onSubmit={save} aria-labelledby="account-heading">
          <Stack gap={9}>
            <Stack gap={8}>
              <div>
                <h2 id="account-heading" className="granite-type-heading-03">
                  Account holder
                </h2>
                <p className="granite-type-body-01 granite-muted">
                  The business that owns this copy of Granite. Its name shows in the side panel and on the sign-in screen.
                  {meta.holderName ? ` The Owner is ${meta.holderName}.` : ''}
                  {readOnly ? ' Only the Owner can change these details.' : ''}
                </p>
              </div>
              {error && !error.field && (
                <InlineNotification kind="error" title="Account not saved" subtitle={error.message} lowContrast hideCloseButton />
              )}
              {saved && <InlineNotification kind="success" title="Account details saved" lowContrast onCloseButtonClick={() => setSaved(false)} />}

              <Stack gap={7}>
                <h3 className="granite-type-heading-compact-01">Business</h3>
                <TextInput {...field('businessName', readOnly ? 'Business or workspace name' : 'Business or workspace name (required)')} />
                <TextInput {...field('legalName', 'Legal name')} helperText="If it differs from the name above, for invoices and contracts." />
                <TextInput {...field('taxId', 'Tax ID')} />
              </Stack>

              <Stack gap={7}>
                <h3 className="granite-type-heading-compact-01">Contact</h3>
                <TextInput {...field('email', 'Email', { type: 'email' })} />
                <TextInput {...field('phone', 'Phone', { type: 'tel' })} />
                <TextInput {...field('website', 'Website')} />
              </Stack>

              <Stack gap={7}>
                <h3 className="granite-type-heading-compact-01">Address</h3>
                <TextInput {...field('addressLine1', 'Address line 1')} />
                <TextInput {...field('addressLine2', 'Address line 2')} />
                <Grid>
                  <Column sm={4} md={2} lg={3}>
                    <TextInput {...field('city', 'City')} />
                  </Column>
                  <Column sm={4} md={2} lg={3}>
                    <TextInput {...field('region', 'State or region')} />
                  </Column>
                  <Column sm={4} md={2} lg={2}>
                    <TextInput {...field('postalCode', 'Postal code')} />
                  </Column>
                </Grid>
                <TextInput {...field('country', 'Country')} />
              </Stack>
            </Stack>
            {!readOnly && (
              <div>
                <Button type="submit" disabled={busy}>
                  {busy ? 'Saving…' : 'Save account details'}
                </Button>
              </div>
            )}
          </Stack>
        </Form>
      </Column>
    </Grid>
  );
}
