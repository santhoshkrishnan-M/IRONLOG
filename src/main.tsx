import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { toast } from '@/stores/ui';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker for offline use. Registered only in production builds.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      const update = registerSW({
        onNeedRefresh() {
          toast.success('A new version of IRONLOG is ready.', { label: 'Reload', run: () => void update(true) });
        },
        onOfflineReady() {
          toast.info('IRONLOG is ready to work offline.');
        },
      });
    })
    .catch(() => {
      /* offline support unavailable */
    });
}
