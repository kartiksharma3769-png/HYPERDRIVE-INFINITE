import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Native Capacitor builds keep their own asset loading; register this only in
// production HTTPS web builds (or localhost for installability testing).
const isCapacitorNative = Boolean(
  (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor?.isNativePlatform?.(),
);
if (import.meta.env.PROD && !isCapacitorNative && 'serviceWorker' in navigator &&
    (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Browser restrictions or private mode must not block game startup.
    });
  });
}
