// The progress report itself: the same content in the app and in the PDF.
//
// Carbon sources: number tiles (components/tile/usage.mdx), the meter chart
// from Carbon Charts with its own categorical palette, in order
// (data-visualization/chart-types and color-palettes). Carbon's progress bar
// is not used: it is for system processes, not for work people do
// (components/progress-bar/usage.mdx, "When not to use").
import { Column, Grid, Stack, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tile } from '@carbon/react';
import { MeterChart } from '@carbon/charts-react';
import '@carbon/charts-react/styles.css';
import { dayTitle, formatDuration } from '../work/format.js';

const longDate = (iso) => dayTitle(iso, { month: 'short', day: 'numeric', year: 'numeric' });
const percent = (done, total) => (total ? `${Math.round((done / total) * 100)}%` : '–');
export const reportTitle = (report) => `${report.client.name} progress report`;

export default function ReportDocument({ report, theme }) {
  const { totals } = report;
  const withTime = totals.trackedSeconds !== null;
  const tiles = [
    ['Done in this period', totals.doneInPeriod],
    ['In progress', totals.inProgress],
    ['To do', totals.toDo],
    ['Past due', totals.pastDue]
  ];
  return (
    <article className="granite-report" aria-labelledby="report-title">
      <Stack gap={7}>
        <header>
          <p className="granite-type-label-01 granite-muted">{report.businessName}</p>
          <h2 id="report-title" className="granite-report__title">
            {reportTitle(report)}
          </h2>
          <p className="granite-type-body-01">
            {longDate(report.from)} – {longDate(report.to)}
          </p>
          <p className="granite-type-helper-text-01 granite-muted">
            Prepared {longDate(report.preparedOn)}. Open work and totals are as of this date.
          </p>
        </header>

        <Grid withRowGap className="granite-report__tiles">
          {tiles.map(([label, value]) => (
            <Column key={label} as={Tile} sm={2} md={2} lg={4}>
              <div className="granite-type-label-01">{label}</div>
              <div className="granite-tile-value">{value}</div>
            </Column>
          ))}
        </Grid>

        <section aria-labelledby="report-progress">
          <h3 id="report-progress" className="granite-section__title">
            Overall progress
          </h3>
          {totals.total > 0 ? (
            <>
              <p className="granite-type-body-01 granite-report__summary">
                {totals.done} of {totals.total} tasks done ({percent(totals.done, totals.total)})
              </p>
              <MeterChart
                data={[
                  { group: 'Done', value: totals.done },
                  { group: 'In progress', value: totals.inProgress },
                  { group: 'To do', value: totals.toDo }
                ]}
                options={{
                  theme,
                  toolbar: { enabled: false },
                  animations: false,
                  height: '6rem',
                  accessibility: { svgAriaLabel: 'Tasks done, in progress and to do' },
                  meter: { proportional: { total: totals.total, unit: 'tasks' } }
                }}
              />
            </>
          ) : (
            <p className="granite-type-body-01 granite-muted">No tasks yet.</p>
          )}
        </section>

        <section aria-labelledby="report-projects">
          <h3 id="report-projects" className="granite-section__title">
            Projects
          </h3>
          {withTime && (
            <p className="granite-type-body-01 granite-report__summary">Time tracked in this period: {formatDuration(totals.trackedSeconds)}</p>
          )}
          <Table size="md" aria-labelledby="report-projects">
            <TableHead>
              <TableRow>
                <TableHeader>Project</TableHeader>
                <TableHeader>Done</TableHeader>
                <TableHeader>In progress</TableHeader>
                <TableHeader>To do</TableHeader>
                <TableHeader>Complete</TableHeader>
                {withTime && <TableHeader>Time tracked</TableHeader>}
              </TableRow>
            </TableHead>
            <TableBody>
              {report.projects.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.name}</TableCell>
                  <TableCell>{p.done}</TableCell>
                  <TableCell>{p.inProgress}</TableCell>
                  <TableCell>{p.toDo}</TableCell>
                  <TableCell>{percent(p.done, p.total)}</TableCell>
                  {withTime && <TableCell>{formatDuration(p.trackedSeconds)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>

        {report.projects.map((p) => (
          <ProjectTasks key={p.id} project={p} />
        ))}
      </Stack>
    </article>
  );
}

function ProjectTasks({ project }) {
  const id = `report-project-${project.id}`;
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="granite-section__title">
        {project.name}
      </h3>
      {project.tasks.length ? (
        <Table size="md" aria-labelledby={id} className="granite-report__tasks">
          <TableHead>
            <TableRow>
              <TableHeader>Task</TableHeader>
              <TableHeader>Status</TableHeader>
              <TableHeader>Due date</TableHeader>
              <TableHeader>Done on</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {project.tasks.map((t) => (
              <TableRow key={t.id}>
                <TableCell>
                  {t.title}
                  {t.parentTitle && <div className="granite-type-helper-text-01 granite-muted">Part of {t.parentTitle}</div>}
                </TableCell>
                <TableCell>{t.status}</TableCell>
                <TableCell className="granite-report__date">
                  {t.dueDate ? longDate(t.dueDate) : '–'}
                  {t.pastDue && <div className="granite-error-text">Past due</div>}
                </TableCell>
                <TableCell className="granite-report__date">{t.completedOn ? longDate(t.completedOn) : '–'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="granite-type-body-01 granite-muted">No open tasks, and none were done in this period.</p>
      )}
    </section>
  );
}
