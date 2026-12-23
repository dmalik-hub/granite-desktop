import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ReportPrint, { printRequest } from './reports/ReportPrint.jsx';
import './styles.scss';

const root = createRoot(document.getElementById('root'));
const request = printRequest();

if (request) {
  // The hidden window that makes a report's PDF waits for this promise.
  window.graniteReportReady = new Promise((resolve, reject) => {
    root.render(<ReportPrint request={request} onReady={resolve} onFailed={reject} />);
  });
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
