// One invoice. A draft can be changed here; once issued it is fixed, and can
// be exported, marked as paid or voided.
//
// Carbon sources: one primary button per page, others tertiary
// (carbon-website components/button/usage.mdx, "Emphasis"), text inputs for
// prices and hours (components/number-input/usage.mdx, "When not to use") and
// danger modals for what can't be undone (components/modal/usage.mdx).
import { useCallback, useEffect, useState } from 'react';
import {
  ActionableNotification,
  Breadcrumb,
  BreadcrumbItem,
  Button,
  InlineLoading,
  InlineNotification,
  Modal,
  OverflowMenu,
  OverflowMenuItem,
  Select,
  SelectItem,
  SkeletonText,
  Stack,
  TextArea,
  TextInput
} from '@carbon/react';
import { Add, Edit, Export } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import HelpLink from '../manual/HelpLink.jsx';
import DateField from '../work/DateField.jsx';
import { addDays, daysBetween, today } from '../work/format.js';
import { FormError, useForm } from '../shell/useForm.jsx';
import BillingModal from './BillingModal.jsx';
import InvoiceDocument, { invoiceTitle } from './InvoiceDocument.jsx';
import { InvoiceTag } from './InvoiceTables.jsx';
import { api } from '../api.js';

export default function InvoicePage({ route, user, navigate, exportFile }) {
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState(null);
  const [failed, setFailed] = useState(null); // a change that was not saved
  const [notice, setNotice] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [dialog, setDialog] = useState(null); // { kind, line? }

  const load = useCallback(() => api.invoice(route.id).then(setInvoice).catch(setError), [route.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (!invoice) {
    return error ? (
      <InlineNotification kind="error" title="Could not open this invoice" subtitle={error.message} hideCloseButton />
    ) : (
      <SkeletonText heading width="40%" />
    );
  }

  const close = () => setDialog(null);
  const saved = (next, message) => {
    setDialog(null);
    setFailed(null);
    setInvoice(next);
    setNotice(message);
  };
  const run = async (fn, message) => {
    try {
      saved(await fn(), message);
    } catch (e) {
      setNotice(null);
      setFailed(e);
    }
  };
  const exportPdf = async () => {
    setExporting(true);
    await exportFile(() => api.exportInvoice(invoice.id));
    setExporting(false);
  };

  const draft = invoice.status === 'draft';
  const title = invoiceTitle(invoice);
  const { from, to } = invoice.parties;
  const canEditClient = user.permissions.includes('clients.manage');
  const lineMenu = (line) => (
    <OverflowMenu size="sm" flipped aria-label={`Actions for ${line.description}`} iconDescription={`Actions for ${line.description}`}>
      <OverflowMenuItem itemText="Edit" onClick={() => setDialog({ kind: 'line', line })} />
      <OverflowMenuItem
        itemText="Remove"
        onClick={() =>
          run(
            () => api.removeInvoiceLine(line.id),
            line.fromTime ? `${line.description} was removed. Its time can be invoiced again.` : `${line.description} was removed.`
          )
        }
      />
    </OverflowMenu>
  );

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'clients' })}>Clients</CrumbLink>
        <CrumbLink onClick={() => navigate({ page: 'client', id: invoice.clientId })}>{invoice.clientName}</CrumbLink>
        <BreadcrumbItem isCurrentPage>{title}</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">{title}</h1>
          <InvoiceTag invoice={invoice} />
        </div>
        <div className="granite-page__actions">
          {user.permissions.includes('data.export') &&
            (exporting ? (
              <InlineLoading status="active" description="Exporting…" />
            ) : (
              <Button kind="tertiary" renderIcon={Export} onClick={exportPdf}>
                Export to PDF
              </Button>
            ))}
          {draft && (
            <Button disabled={!invoice.lines.length} onClick={() => setDialog({ kind: 'issue' })}>
              Issue invoice
            </Button>
          )}
          {invoice.status === 'issued' && <Button onClick={() => setDialog({ kind: 'paid' })}>Mark as paid</Button>}
          <HelpLink topic="invoices" section={draft ? 'edit-draft' : 'after-issue'} navigate={navigate} />
          {invoice.status !== 'void' && (
            <OverflowMenu flipped size="lg" iconDescription="Invoice options" aria-label="Invoice options">
              {draft && <OverflowMenuItem itemText="Delete draft" isDelete onClick={() => setDialog({ kind: 'delete' })} />}
              {invoice.status === 'issued' && <OverflowMenuItem itemText="Void invoice" isDelete onClick={() => setDialog({ kind: 'void' })} />}
              {invoice.status === 'paid' && (
                <OverflowMenuItem
                  itemText="Mark as unpaid"
                  onClick={() => run(() => api.markInvoiceUnpaid(invoice.id), `${title} is no longer marked as paid.`)}
                />
              )}
            </OverflowMenu>
          )}
        </div>
      </div>

      <Stack gap={5}>
        {notice && <InlineNotification kind="success" title={notice} lowContrast onCloseButtonClick={() => setNotice(null)} />}
        {failed && (
          <InlineNotification kind="error" title="Not saved" subtitle={failed.message} lowContrast onCloseButtonClick={() => setFailed(null)} />
        )}
        {draft && !from.addressLine1 && (
          <ActionableNotification
            inline
            lowContrast
            hideCloseButton
            kind="info"
            title="Your business address is missing."
            subtitle={user.permissions.includes('account.manage') ? '' : 'The Owner can add it in Settings > Account.'}
            {...(user.permissions.includes('account.manage')
              ? { actionButtonLabel: 'Add it in Settings', onActionButtonClick: () => navigate({ page: 'settings', tab: 'account', at: Date.now() }) }
              : {})}
          />
        )}
        {draft && !to.addressLine1 && canEditClient && (
          <ActionableNotification
            inline
            lowContrast
            hideCloseButton
            kind="info"
            title={`${invoice.clientName} has no billing address.`}
            actionButtonLabel="Add address"
            onActionButtonClick={() => setDialog({ kind: 'billing' })}
          />
        )}
        {draft && (
          <div className="granite-page__actions">
            <Button kind="tertiary" size="md" renderIcon={Add} onClick={() => setDialog({ kind: 'line' })}>
              Add line
            </Button>
            <Button kind="tertiary" size="md" renderIcon={Edit} onClick={() => setDialog({ kind: 'details' })}>
              Tax and notes
            </Button>
          </div>
        )}
      </Stack>

      <InvoiceDocument invoice={invoice} lineActions={draft ? lineMenu : null} />

      {dialog?.kind === 'line' && <LineModal invoice={invoice} line={dialog.line} onClose={close} onSaved={(i) => saved(i, dialog.line ? 'Line saved.' : 'Line added.')} />}
      {dialog?.kind === 'details' && <DetailsModal invoice={invoice} onClose={close} onSaved={(i) => saved(i, 'Tax and notes saved.')} />}
      {dialog?.kind === 'issue' && <IssueModal invoice={invoice} onClose={close} onSaved={(i) => saved(i, `${invoiceTitle(i)} was issued.`)} />}
      {dialog?.kind === 'paid' && <PaidModal invoice={invoice} onClose={close} onSaved={(i) => saved(i, `${title} is marked as paid.`)} />}
      {dialog?.kind === 'billing' && (
        <BillingModal
          client={{ id: invoice.clientId, name: invoice.clientName }}
          onClose={close}
          onSaved={async () => saved(await api.invoice(invoice.id), 'Billing details saved.')}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DangerModal
          label={invoice.clientName}
          heading="Delete this draft?"
          button="Delete"
          body="The draft and its lines will be deleted. The time on it can be invoiced again. This cannot be undone."
          onClose={close}
          onConfirm={async () => {
            await api.deleteInvoice(invoice.id);
            navigate({ page: 'invoices', notice: `The draft for ${invoice.clientName} was deleted.` });
          }}
        />
      )}
      {dialog?.kind === 'void' && (
        <DangerModal
          label={invoice.clientName}
          heading={`Void ${invoice.number}?`}
          button="Void"
          body="The invoice stays in the list with its number, marked void. The time on it can be invoiced again. This cannot be undone."
          onClose={close}
          onConfirm={async () => saved(await api.voidInvoice(invoice.id), `${title} was voided.`)}
        />
      )}
    </div>
  );
}

function LineModal({ invoice, line, onClose, onSaved }) {
  const { error, busy, field, run } = useForm('invoice-line', true, {
    description: line?.description ?? '',
    quantity: line?.quantityText ?? '1',
    unit: line?.unit ?? 'item',
    unitPrice: line?.unitPriceText ?? ''
  });
  return (
    <Modal
      open
      size="sm"
      modalLabel={invoiceTitle(invoice)}
      modalHeading={line ? 'Edit line' : 'Add a line'}
      primaryButtonText={busy ? 'Saving…' : line ? 'Save changes' : 'Add line'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => run(async (v) => onSaved(line ? await api.updateInvoiceLine(line.id, v) : await api.addInvoiceLine(invoice.id, v)))}
    >
      <Stack gap={6}>
        <FormError error={error} title="Line not saved" />
        <TextInput {...field('description', 'Description')} data-modal-primary-focus />
        <TextInput {...field('quantity', 'Quantity')} />
        <Select {...field('unit', 'Unit')}>
          <SelectItem value="item" text="Items" />
          <SelectItem value="hour" text="Hours" />
        </Select>
        <TextInput {...field('unitPrice', `Price (${invoice.currency})`)} helperText="For one item or hour. Start with a minus sign for a discount." />
      </Stack>
    </Modal>
  );
}

function DetailsModal({ invoice, onClose, onSaved }) {
  const { error, busy, field, run } = useForm('invoice-details', true, { taxRate: invoice.taxRateText, notes: invoice.notes ?? '' });
  return (
    <Modal
      open
      size="sm"
      modalLabel={invoiceTitle(invoice)}
      modalHeading="Tax and notes"
      primaryButtonText={busy ? 'Saving…' : 'Save changes'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => run(async (v) => onSaved(await api.updateInvoice(invoice.id, v)))}
    >
      <Stack gap={6}>
        <FormError error={error} title="Changes not saved" />
        <TextInput {...field('taxRate', 'Tax rate (%)')} helperText="Added to the whole invoice. Use 0 for no tax." data-modal-primary-focus />
        <TextArea {...field('notes', 'Notes')} rows={3} helperText="Printed on the invoice." enableCounter maxCount={1000} />
      </Stack>
    </Modal>
  );
}

function IssueModal({ invoice, onClose, onSaved }) {
  const { suggested } = invoice;
  const { values, setValues, error, busy, field, run } = useForm('invoice-issue', true, {
    number: suggested.number,
    issueDate: suggested.issueDate,
    dueDate: suggested.dueDate
  });
  return (
    <Modal
      open
      size="sm"
      modalLabel={invoice.clientName}
      modalHeading="Issue this invoice?"
      primaryButtonText={busy ? 'Issuing…' : 'Issue invoice'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => run(async (v) => onSaved(await api.issueInvoice(invoice.id, v)))}
    >
      <Stack gap={6}>
        <p className="granite-type-body-01">
          The invoice gets its number and can no longer be changed. Granite doesn’t send it: export it to PDF and send it yourself.
        </p>
        <FormError error={error} title="Invoice not issued" />
        <TextInput {...field('number', 'Invoice number')} data-modal-primary-focus />
        <div>
          <DateField
            id="invoice-issue-date"
            label="Invoice date"
            value={values.issueDate}
            // The due date keeps its distance from the invoice date.
            onChange={(d) =>
              setValues((v) => ({ ...v, issueDate: d ?? today(), dueDate: v.dueDate && addDays(d ?? today(), Math.max(0, daysBetween(v.issueDate, v.dueDate))) }))
            }
          />
          {error?.field === 'issueDate' && <p className="granite-error-text">{error.message}</p>}
        </div>
        <div>
          <DateField id="invoice-due-date" label="Due date" value={values.dueDate} onChange={(d) => setValues((v) => ({ ...v, dueDate: d }))} />
          {error?.field === 'dueDate' && <p className="granite-error-text">{error.message}</p>}
        </div>
      </Stack>
    </Modal>
  );
}

function PaidModal({ invoice, onClose, onSaved }) {
  const { values, setValues, error, busy, run } = useForm('invoice-paid', true, { paidOn: today() });
  return (
    <Modal
      open
      size="sm"
      modalLabel={invoice.clientName}
      modalHeading="Mark as paid"
      primaryButtonText={busy ? 'Saving…' : 'Mark as paid'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy}
      onRequestClose={onClose}
      onRequestSubmit={() => run(async (v) => onSaved(await api.markInvoicePaid(invoice.id, v.paidOn)))}
    >
      <Stack gap={5}>
        <FormError error={error} title="Not saved" />
        <DateField id="invoice-paid-on" label="Paid on" value={values.paidOn} onChange={(d) => setValues({ paidOn: d })} />
        {error?.field === 'paidOn' && <p className="granite-error-text">{error.message}</p>}
      </Stack>
    </Modal>
  );
}

function DangerModal({ label, heading, button, body, onClose, onConfirm }) {
  const { error, busy, run } = useForm('invoice-confirm', true, {});
  return (
    <Modal
      open
      danger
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
