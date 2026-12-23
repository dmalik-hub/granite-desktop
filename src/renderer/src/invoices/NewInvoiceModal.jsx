// "New invoice": which client, and which tracked time to bill at what rate.
import { useEffect, useMemo, useState } from 'react';
import {
  Checkbox,
  ComboBox,
  DatePicker,
  DatePickerInput,
  InlineNotification,
  Modal,
  RadioButton,
  RadioButtonGroup,
  Select,
  SelectItem,
  Stack,
  TextInput
} from '@carbon/react';
import { FormError, useForm } from '../shell/useForm.jsx';
import { PERIODS, periodDates } from '../reports/periods.js';
import { asDate } from '../work/DateField.jsx';
import { matches } from '../work/ClientLinkModal.jsx';
import { formatDuration, toIsoDate } from '../work/format.js';
import { money, quantityText } from './money.jsx';
import { api } from '../api.js';

/** Without `client` ({ id, name }) the dialog asks for one. */
export default function NewInvoiceModal({ client: given, onClose, onCreated }) {
  const [choices, setChoices] = useState(null);
  const [client, setClient] = useState(given ?? null);
  const [currency, setCurrency] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const [dates, setDates] = useState({});
  const { values, setValues, error, busy, field, run } = useForm('new-invoice', true, {
    source: 'time',
    period: 'all',
    groupBy: 'task',
    hourlyRate: '',
    includeNonBillable: false
  });

  useEffect(() => {
    if (!given) api.clientChoices().then(setChoices).catch(setPreviewError);
  }, [given]);
  // The client's own rate and currency.
  useEffect(() => {
    let live = true;
    setCurrency(null);
    if (!client) return undefined;
    api
      .clientBilling(client.id)
      .then((b) => {
        if (!live) return;
        setCurrency(b.currency ?? b.accountCurrency);
        setValues((v) => ({ ...v, hourlyRate: b.hourlyRate ?? '' }));
      })
      .catch((e) => live && setPreviewError(e));
    return () => {
      live = false;
    };
  }, [client, setValues]);

  const options = useMemo(
    () => ({
      fromTime: values.source === 'time',
      ...dates,
      groupBy: values.groupBy,
      hourlyRate: values.hourlyRate,
      includeNonBillable: values.includeNonBillable
    }),
    [values, dates]
  );
  useEffect(() => {
    let live = true;
    if (!client || !options.fromTime) {
      setPreview(null);
      return undefined;
    }
    api
      .previewInvoice(client.id, options)
      .then((p) => {
        if (!live) return;
        setPreview(p);
        setPreviewError(null);
      })
      .catch((e) => live && setPreviewError(e));
    return () => {
      live = false;
    };
  }, [client, options]);

  const fromTime = values.source === 'time';
  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }));
  const nothing = fromTime && preview?.lineCount === 0;

  return (
    <Modal
      open
      size="sm"
      modalLabel={given ? given.name : 'Invoices'}
      modalHeading="New invoice"
      hasScrollingContent
      primaryButtonText={busy ? 'Creating…' : 'Create draft'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={busy || !client || (fromTime && (!preview || nothing))}
      onRequestClose={onClose}
      onRequestSubmit={() => run(async () => onCreated(await api.createInvoice(client.id, options)))}
    >
      <Stack gap={6}>
        <FormError error={error} title="Invoice not created" />
        {previewError && <InlineNotification kind="error" title="Could not load the time" subtitle={previewError.message} lowContrast hideCloseButton />}
        {!given && (
          <ComboBox
            id="new-invoice-client"
            titleText="Client"
            placeholder="Choose a client"
            items={choices ?? []}
            itemToString={(c) => c?.name ?? ''}
            shouldFilterItem={({ item, inputValue }) => matches(item.name, inputValue, client?.name)}
            selectedItem={client}
            onChange={({ selectedItem }) => setClient(selectedItem ?? null)}
            autoAlign
          />
        )}
        <RadioButtonGroup
          legendText="Start with"
          name="new-invoice-source"
          orientation="vertical"
          valueSelected={values.source}
          onChange={(v) => set('source', v)}
        >
          <RadioButton id="new-invoice-time" value="time" labelText="Tracked time" />
          <RadioButton id="new-invoice-empty" value="empty" labelText="An empty invoice, for fixed prices" />
        </RadioButtonGroup>
        {fromTime && (
          <>
            <Select
              id="new-invoice-period"
              labelText="Period"
              value={values.period}
              onChange={(e) => {
                const id = e.target.value;
                set('period', id);
                if (id === 'all') setDates({});
                // Custom dates start from the period shown now, or this month.
                else if (id !== 'custom') setDates(periodDates(id));
                else if (!dates.from) setDates(periodDates('this-month'));
              }}
            >
              <SelectItem value="all" text="All time not invoiced yet" />
              {PERIODS.map((p) => (
                <SelectItem key={p.id} value={p.id} text={p.text} />
              ))}
            </Select>
            {values.period === 'custom' && (
              <DatePicker
                datePickerType="range"
                dateFormat="m/d/Y"
                value={[asDate(dates.from), asDate(dates.to)]}
                onChange={([from, to]) => {
                  if (from && to) setDates({ from: toIsoDate(from), to: toIsoDate(to) });
                }}
              >
                <DatePickerInput id="new-invoice-from" labelText="Start date" placeholder="mm/dd/yyyy" />
                <DatePickerInput id="new-invoice-to" labelText="End date" placeholder="mm/dd/yyyy" />
              </DatePicker>
            )}
            <Select id="new-invoice-group" labelText="One line per" value={values.groupBy} onChange={(e) => set('groupBy', e.target.value)}>
              <SelectItem value="task" text="Task" />
              <SelectItem value="project" text="Project" />
            </Select>
            <TextInput
              {...field('hourlyRate', currency ? `Hourly rate (${currency})` : 'Hourly rate')}
              helperText="Starts from the client’s billing details."
            />
            <Checkbox
              id="new-invoice-other"
              labelText="Include time not marked billable"
              checked={values.includeNonBillable}
              onChange={(_, { checked }) => set('includeNonBillable', checked)}
            />
            {client && preview && <Summary preview={preview} included={values.includeNonBillable} />}
          </>
        )}
      </Stack>
    </Modal>
  );
}

function Summary({ preview: p, included }) {
  const other = p.nonBillableSeconds > 0 && !included ? ` ${formatDuration(p.nonBillableSeconds)} not marked billable is left out.` : '';
  return (
    <p className="granite-type-body-01" role="status">
      {p.lineCount
        ? `${quantityText(p.quantity, 'hour')} on ${p.lineCount} ${p.lineCount === 1 ? 'line' : 'lines'}${p.amount === null ? '' : `: ${money(p.amount, p.currency)} before tax`}.`
        : 'No billable time to invoice in this period.'}
      {other}
    </p>
  );
}
