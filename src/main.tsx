import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Native Capacitor builds keep their own asset loading; register this only in
// production HTTPS web builds (or localhost for installability testing).
if (import.meta.env.PROD && 'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Browser restrictions or private mode must not block game startup.
    });
  });
}
