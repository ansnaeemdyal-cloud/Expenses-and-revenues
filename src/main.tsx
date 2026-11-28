import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, BrowserRouter } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import '@fontsource/tajawal/400.css';
import '@fontsource/tajawal/500.css';
import '@fontsource/tajawal/700.css';
import '@fontsource/tajawal/800.css';
import './index.css';
import App from './App';
import { SettingsProvider } from './contexts/SettingsContext';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppLockProvider } from './contexts/AppLockContext';

const native = Capacitor.isNativePlatform();
// داخل تطبيق Android نستخدم HashRouter (لا يوجد خادم لإعادة التوجيه)
const Router = native ? HashRouter : BrowserRouter;

// PWA: تسجيل Service Worker على الويب فقط
if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <SettingsProvider>
        <ToastProvider>
          <AuthProvider>
            <AppLockProvider>
              <App />
            </AppLockProvider>
          </AuthProvider>
        </ToastProvider>
      </SettingsProvider>
    </Router>
  </StrictMode>,
);
