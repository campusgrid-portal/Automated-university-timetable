import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    deferredPrompt?: Event | null;
    __cgDeferredPrompt?: Event | null;
  }
}

createRoot(document.getElementById('root')!).render(<App />);
