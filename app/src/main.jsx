import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { api } from './api.js';
import './styles.css';

window.addEventListener('error', (e) => api.logError?.('window', e.error?.stack || e.message));
window.addEventListener('unhandledrejection', (e) => api.logError?.('promise', e.reason?.stack || String(e.reason)));

createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>);

// Development only: `?axe` runs an accessibility scan; results land on window.__axe.
if (import.meta.env.DEV && location.search.includes('axe')) {
  window.__runAxe = async () => {
    const axe = (await import('axe-core')).default;
    const r = await axe.run(document, { resultTypes: ['violations'] });
    window.__axe = r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(' ')) }));
    return window.__axe;
  };
}
