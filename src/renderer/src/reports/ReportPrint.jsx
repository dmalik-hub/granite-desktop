// The report alone on the page, in Carbon's White theme, for the hidden window
// that makes the PDF (main/reportPdf.js).
import { useEffect, useState } from 'react';
import { Column, GlobalTheme, Grid } from '@carbon/react';
import ReportDocument, { reportTitle } from './ReportDocument.jsx';
import { api } from '../api.js';

const PREFIX = '#report=';

/** The report asked for in the address, or null in the normal app window. */
export function printRequest() {
  if (!window.location.hash.startsWith(PREFIX)) return null;
  return JSON.parse(decodeURIComponent(window.location.hash.slice(PREFIX.length)));
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export default function ReportPrint({ request, onReady, onFailed }) {
  const [report, setReport] = useState(null);
  useEffect(() => {
    document.documentElement.dataset.carbonTheme = 'white';
    document.documentElement.classList.add('granite-print');
    api.clientReport(request.clientId, request.options).then(setReport).catch(onFailed);
  }, [request, onFailed]);

  useEffect(() => {
    if (!report) return;
    document.title = reportTitle(report);
    // The chart draws itself after its first layout, then fonts must be in.
    nextFrame()
      .then(nextFrame)
      .then(() => document.fonts.ready)
      .then(() => onReady(true), onFailed);
  }, [report, onReady, onFailed]);

  if (!report) return null;
  return (
    <GlobalTheme theme="white">
      <Grid>
        <Column sm={4} md={8} lg={16}>
          <ReportDocument report={report} theme="white" />
        </Column>
      </Grid>
    </GlobalTheme>
  );
}
