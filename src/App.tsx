import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { useAuth } from './contexts/AuthContext';
import { useSettings } from './contexts/SettingsContext';
import { useAppLock } from './contexts/AppLockContext';
import { AppUpdateGate } from './components/AppUpdateGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImpersonationBar } from './components/ImpersonationBar';
import { WebUpdateGate } from './components/WebUpdateGate';
import { useIdleLogout, clearLastActive } from './hooks/useIdleLogout';
import { RequireAuth, RequireAdmin, RequireReviewer, RequireShop, RequireTotal } from './components/Guards';
import { PageLoader } from './components/ui';
import { isConfigured, supabaseConfig } from './lib/supabase';
import { isNative } from './lib/native/platform';
import LoginPage from './pages/LoginPage';
import HomePage from './pages/HomePage';

const ShopPage = lazy(() => import('./pages/ShopPage'));
const RevenueFormPage = lazy(() => import('./pages/RevenueFormPage'));
const ImportExcelPage = lazy(() => import('./pages/ImportExcelPage'));
const ExpenseFormPage = lazy(() => import('./pages/ExpenseFormPage'));
const SupplierStatementPage = lazy(() => import('./pages/SupplierStatementPage'));
const ApprovalsPage = lazy(() => import('./pages/ApprovalsPage'));
const OverallReportPage = lazy(() => import('./pages/OverallReportPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const AuditLogPage = lazy(() => import('./pages/AuditLogPage'));
const TrashPage = lazy(() => import('./pages/TrashPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

function NotConfigured() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="card max-w-md text-center">
        <h1 className="mb-2 text-xl font-extrabold">الإعداد غير مكتمل</h1>
        <p className="text-muted">
          إعدادات <code dir="ltr">VITE_SUPABASE_URL</code> و <code dir="ltr">VITE_SUPABASE_ANON_KEY</code> غير صحيحة. صحّحها في Netlify (أو GitHub Secrets للـ APK) ثم أعد النشر.
        </p>
        <ul className="mt-3 list-disc space-y-1 ps-5 text-start text-sm text-loss">
          {supabaseConfig.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted" dir="ltr">
          host: {supabaseConfig.host ?? '—'} · key: {supabaseConfig.keyPrefix || '—'}…
        </p>
      </div>
    </div>
  );
}

/** زر الرجوع في أجهزة Android */
function useAndroidBackButton() {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    import('@capacitor/app').then(({ App }) => {
      App.addListener('backButton', () => {
        if (location.pathname === '/' || location.pathname === '/login') App.exitApp();
        else navigate(-1);
      }).then((h) => (remove = () => h.remove()));
    });
    return () => remove?.();
  }, [navigate, location.pathname]);
}

export default function App() {
  const { session, profile, signOut } = useAuth();
  const { settings } = useSettings();
  const location = useLocation();
  const { biometricEnabled, lockNow } = useAppLock();
  useAndroidBackButton();

  // الخروج التلقائي عند الخمول في الموقع فقط؛ تطبيق الجوال يبقى مسجّلاً
  // (وحمايته بالبصمة اختيارية من الإعدادات)
  useIdleLogout(!isNative && Boolean(session && profile), settings.idle_minutes, () => {
    clearLastActive();
    // مع البصمة: نقفل التطبيق بدل تسجيل الخروج (فتحه بالبصمة لاحقاً)
    if (biometricEnabled) lockNow();
    else signOut(`تم تسجيل الخروج تلقائياً بعد ${settings.idle_minutes} دقيقة من عدم الاستخدام`);
  });

  if (!isConfigured) return <NotConfigured />;

  return (
    <Suspense fallback={<PageLoader />}>
      <AppUpdateGate />
      <WebUpdateGate />
      <ImpersonationBar />
      <ErrorBoundary resetKey={location.pathname}>
      {/* تغيّر الهوية (الدخول كمستخدم / الرجوع) يعيد بناء الشاشات فلا تبقى بيانات الحساب السابق */}
      <Routes key={profile?.id ?? 'guest'}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<RequireAuth><HomePage /></RequireAuth>} />
        <Route path="/shop/:shopId" element={<RequireAuth><RequireShop><ShopPage /></RequireShop></RequireAuth>} />
        <Route path="/shop/:shopId/revenue/new" element={<RequireAuth><RequireShop edit><RevenueFormPage /></RequireShop></RequireAuth>} />
        <Route path="/shop/:shopId/revenue/:id" element={<RequireAuth><RequireShop edit><RevenueFormPage /></RequireShop></RequireAuth>} />
        <Route path="/shop/:shopId/import" element={<RequireAuth><RequireShop edit><ImportExcelPage /></RequireShop></RequireAuth>} />
        <Route path="/shop/:shopId/expense/new" element={<RequireAuth><RequireShop edit><ExpenseFormPage /></RequireShop></RequireAuth>} />
        <Route path="/shop/:shopId/expense/:id" element={<RequireAuth><RequireShop edit><ExpenseFormPage /></RequireShop></RequireAuth>} />
        <Route path="/shop/:shopId/suppliers/:supplierId" element={<RequireAuth><RequireShop><SupplierStatementPage /></RequireShop></RequireAuth>} />
        <Route path="/approvals" element={<RequireAuth><RequireReviewer><ApprovalsPage /></RequireReviewer></RequireAuth>} />
        <Route path="/overall" element={<RequireAuth><RequireTotal><OverallReportPage /></RequireTotal></RequireAuth>} />
        <Route path="/users" element={<RequireAuth><RequireAdmin><UsersPage /></RequireAdmin></RequireAuth>} />
        <Route path="/audit" element={<RequireAuth><RequireAdmin><AuditLogPage /></RequireAdmin></RequireAuth>} />
        <Route path="/trash" element={<RequireAuth><RequireAdmin><TrashPage /></RequireAdmin></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </ErrorBoundary>
    </Suspense>
  );
}
