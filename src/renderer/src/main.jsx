import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import PrintView, { printRequest } from './print/PrintView.jsx';
import './styles.scss';

const root = createRoot(document.getElementById('root'));
const request = printRequest();

if (request) {
  // The hidden window that makes a PDF waits for this promise.
  window.granitePrintReady = new Promise((resolve, reject) => {
    root.render(<PrintView request={request} onReady={resolve} onFailed={reject} />);
  });
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
