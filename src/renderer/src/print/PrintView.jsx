// One document alone on the page, in Carbon's White theme, for the hidden
// window that makes PDFs (main/printPdf.js).
import { useEffect, useState } from 'react';
import { Column, GlobalTheme, Grid } from '@carbon/react';
import ReportDocument, { reportTitle } from '../reports/ReportDocument.jsx';
import InvoiceDocument, { invoiceTitle } from '../invoices/InvoiceDocument.jsx';
import { api } from '../api.js';

const PREFIX = '#print=';

const KINDS = {
  report: {
    load: (r) => api.clientReport(r.clientId, r.options),
    title: reportTitle,
    render: (report) => <ReportDocument report={report} theme="white" />
  },
  invoice: {
    load: (r) => api.invoice(r.id),
    title: (invoice) => `${invoiceTitle(invoice)} for ${invoice.parties.to.name}`,
    render: (invoice) => <InvoiceDocument invoice={invoice} />
  }
};

/** The document asked for in the address, or null in the normal app window. */
export function printRequest() {
  if (!window.location.hash.startsWith(PREFIX)) return null;
  return JSON.parse(decodeURIComponent(window.location.hash.slice(PREFIX.length)));
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export default function PrintView({ request, onReady, onFailed }) {
  const [data, setData] = useState(null);
  const kind = KINDS[request.kind];
  useEffect(() => {
    document.documentElement.dataset.carbonTheme = 'white';
    document.documentElement.classList.add('granite-print');
    kind.load(request).then(setData).catch(onFailed);
  }, [kind, request, onFailed]);

  useEffect(() => {
    if (!data) return;
    document.title = kind.title(data);
    // A chart draws itself after its first layout, then fonts must be in.
    nextFrame()
      .then(nextFrame)
      .then(() => document.fonts.ready)
      .then(() => onReady(true), onFailed);
  }, [kind, data, onReady, onFailed]);

  if (!data) return null;
  return (
    <GlobalTheme theme="white">
      <Grid>
        <Column sm={4} md={8} lg={16}>
          {kind.render(data)}
        </Column>
      </Grid>
    </GlobalTheme>
  );
}
