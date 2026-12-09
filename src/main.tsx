import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Work offline after the first visit (only in the built app, not while developing)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
    navigator.serviceWorker.ready.then(reg => {
      const files = performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(location.origin));
      reg.active?.postMessage({ cache: [location.href.split('#')[0], ...files] });
    });
  });
}
