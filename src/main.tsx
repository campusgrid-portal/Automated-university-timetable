import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __cgDeferredPrompt?: Event | null;
  }
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const baseUrl = import.meta.env.BASE_URL || '/Automated-university-timetable/';
  const swUrl = import.meta.env.DEV ? `${baseUrl}dev-sw.js?dev-sw` : `${baseUrl}sw.js`;
  navigator.serviceWorker.register(swUrl, { scope: baseUrl, type: 'classic' }).catch(() => {});
}

registerSW({
  immediate: true,
  onRegisterError(error) {
    console.warn('Service worker registration skipped:', error);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
