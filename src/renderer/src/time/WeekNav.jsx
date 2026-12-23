import { Breadcrumb, BreadcrumbItem, Button, IconButton } from '@carbon/react';
import { ChevronLeft, ChevronRight } from '@carbon/icons-react';
import { CrumbLink } from '../pages/PlaceholderPage.jsx';
import HelpLink from '../manual/HelpLink.jsx';
import { addDays, mondayOf, today, weekTitle } from '../work/format.js';

/** Moves a week back or forward, up to this week. */
export default function WeekNav({ weekStart, onChange }) {
  const thisWeek = mondayOf(today());
  return (
    <div className="granite-week-nav">
      <IconButton kind="ghost" label="Previous week" onClick={() => onChange(addDays(weekStart, -7))}>
        <ChevronLeft />
      </IconButton>
      <IconButton kind="ghost" label="Next week" disabled={weekStart >= thisWeek} onClick={() => onChange(addDays(weekStart, 7))}>
        <ChevronRight />
      </IconButton>
      <h2 className="granite-type-heading-03" aria-live="polite">{weekTitle(weekStart)}</h2>
      {weekStart !== thisWeek && (
        <Button kind="ghost" size="md" onClick={() => onChange(thisWeek)}>
          This week
        </Button>
      )}
    </div>
  );
}

/** Breadcrumb, title, description and actions of a Timesheets page. */
export function TimePageHead({ title, description, help, navigate, children }) {
  return (
    <>
      <Breadcrumb noTrailingSlash aria-label="Location">
        <CrumbLink onClick={() => navigate({ page: 'home' })}>Home</CrumbLink>
        {title !== 'Timesheets' && <CrumbLink onClick={() => navigate({ page: 'timesheets' })}>Timesheets</CrumbLink>}
        <BreadcrumbItem isCurrentPage>{title}</BreadcrumbItem>
      </Breadcrumb>
      <div className="granite-page__header">
        <div>
          <h1 className="granite-page__title">{title}</h1>
          <p className="granite-type-body-01 granite-muted">{description}</p>
        </div>
        <div className="granite-page__actions">
          {children}
          <HelpLink topic="time" section={help} navigate={navigate} />
        </div>
      </div>
    </>
  );
}
