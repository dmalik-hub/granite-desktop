// Clients > a client > Progress report: pick the period and projects, read the
// report and save it as a PDF to share with the client.
//
// Carbon sources (carbon-website, src/pages): a range date picker for custom
// dates (components/date-picker/usage.mdx), a toggle for a choice that applies
// at once (components/toggle/usage.mdx), inline loading in place of the button
// (components/inline-loading/usage.mdx) and, after saving, a success
// notification (community/patterns/export-pattern).
import { useEffect, useMemo, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  DatePicker,
  DatePickerInput,
  Dropdown,
  InlineLoading,
  InlineNotification,
  MultiSelect,
  SkeletonText,
  Tile,
  Toggle
} from '@carbon/react';
import { Export, Report } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import HelpLink from '../manual/HelpLink.jsx';
import { useAppearance } from '../shell/appearance.jsx';
import { addDays, addMonths, mondayOf, monthStart, toIsoDate, today } from '../work/format.js';
import { asDate } from '../work/DateField.jsx';
import ReportDocument from './ReportDocument.jsx';
import { api } from '../api.js';

const PERIODS = [
  { id: 'this-week', text: 'This week' },
  { id: 'last-week', text: 'Last week' },
  { id: 'this-month', text: 'This month' },
  { id: 'last-month', text: 'Last month' },
  { id: 'this-quarter', text: 'This quarter' },
  { id: 'custom', text: 'Custom dates' }
];

/** First and last day of a period; the current ones end today. */
export function periodDates(id, now = today()) {
  const month = monthStart(now);
  if (id === 'this-week') return { from: mondayOf(now), to: now };
  if (id === 'last-week') return { from: addDays(mondayOf(now), -7), to: addDays(mondayOf(now), -1) };
  if (id === 'last-month') return { from: addMonths(month, -1), to: addDays(month, -1) };
  if (id === 'this-quarter') return { from: addMonths(month, -((Number(now.slice(5, 7)) - 1) % 3)), to: now };
  return { from: month, to: now };
}

export default function ClientReportPage({ route, user, navigate, version, exportFile }) {
  const [periodId, setPeriodId] = useState('this-month');
  const [dates, setDates] = useState(() => periodDates('this-month'));
  const [projectIds, setProjectIds] = useState([]);
  const [includeTime, setIncludeTime] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const { theme } = useAppearance();

  const options = useMemo(() => ({ ...dates, projectIds, includeTime }), [dates, projectIds, includeTime]);
  useEffect(() => {
    let current = true;
    api
      .clientReport(route.id, options)
      .then((r) => {
        if (!current) return;
        setReport(r);
        setError(null);
      })
      .catch((e) => current && setError(e));
    return () => {
      current = false;
    };
  }, [route.id, options, version]);

  if (!report) {
    return error ? (
      <InlineNotification kind="error" title="Could not make this report" subtitle={error.message} hideCloseButton />
    ) : (
      <SkeletonText heading width="40%" />
    );
  }

  const openClient = () => navigate({ page: 'client', id: route.id });
  const hasProjects = report.projectChoices.length > 0;
  const exportPdf = async () => {
    setExporting(true);
    await exportFile(() => api.exportClientReport(route.id, options));
    setExporting(false);
  };

  return (
    <div className="granite-page">
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'clients' })}>Clients</CrumbLink>
        <CrumbLink onClick={openClient}>{report.client.name}</CrumbLink>
        <BreadcrumbItem isCurrentPage>Progress report</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">Progress report</h1>
          <p className="granite-type-body-01 granite-muted">
            A summary to share with your client. It leaves out people, priorities, comments and descriptions.
          </p>
        </div>
        <div className="granite-page__actions">
          <HelpLink topic="clients" section="progress-report" navigate={navigate} />
          {hasProjects &&
            user.permissions.includes('data.export') &&
            (exporting ? (
              <InlineLoading status="active" description="Exporting…" />
            ) : (
              <Button renderIcon={Export} disabled={!!error} onClick={exportPdf}>
                Export to PDF
              </Button>
            ))}
        </div>
      </div>

      {error && <InlineNotification kind="error" title="Could not update the report" subtitle={error.message} lowContrast hideCloseButton />}

      {!hasProjects ? (
        <Tile className="granite-empty">
          <Report size={32} className="granite-empty__icon" aria-hidden="true" />
          <h2 className="granite-type-heading-03">Start by linking work to {report.client.name}</h2>
          <p className="granite-type-body-01">The report covers the spaces and projects linked to this client.</p>
          <Button onClick={openClient}>Go to {report.client.name}</Button>
        </Tile>
      ) : (
        <>
          <div className="granite-filters granite-report__options" role="group" aria-label="Report options">
            <Dropdown
              id="report-period"
              titleText="Period"
              label="Choose a period"
              size="md"
              items={PERIODS}
              itemToString={(i) => i?.text ?? ''}
              selectedItem={PERIODS.find((p) => p.id === periodId)}
              onChange={({ selectedItem }) => {
                setPeriodId(selectedItem.id);
                // Custom dates start from the period shown now.
                if (selectedItem.id !== 'custom') setDates(periodDates(selectedItem.id));
              }}
            />
            {periodId === 'custom' && (
              <DatePicker
                datePickerType="range"
                dateFormat="m/d/Y"
                value={[asDate(dates.from), asDate(dates.to)]}
                onChange={([from, to]) => {
                  if (from && to) setDates({ from: toIsoDate(from), to: toIsoDate(to) });
                }}
              >
                <DatePickerInput id="report-from" labelText="Start date" placeholder="mm/dd/yyyy" size="md" />
                <DatePickerInput id="report-to" labelText="End date" placeholder="mm/dd/yyyy" size="md" />
              </DatePicker>
            )}
            <MultiSelect
              id="report-projects-filter"
              titleText="Projects"
              label="All projects"
              size="md"
              items={report.projectChoices}
              itemToString={(p) => p?.name ?? ''}
              selectedItems={report.projectChoices.filter((p) => projectIds.includes(p.id))}
              onChange={({ selectedItems }) => setProjectIds(selectedItems.map((p) => p.id))}
            />
            <Toggle
              id="report-time"
              labelText="Time tracked"
              labelA="Off"
              labelB="On"
              toggled={includeTime}
              onToggle={setIncludeTime}
            />
          </div>
          <ReportDocument report={report} theme={theme} />
        </>
      )}
    </div>
  );
}
