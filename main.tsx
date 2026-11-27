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
  const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';
  navigator.serviceWorker.register(swUrl, { scope: '/', type: 'classic' }).catch(() => {});
}

registerSW({
  immediate: true,
  onRegisterError(error) {
    console.warn('Service worker registration skipped:', error);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
