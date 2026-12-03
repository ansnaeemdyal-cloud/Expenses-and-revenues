import type { ReactNode } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { PageLoader } from './ui';
import { Page } from './Layout';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, session, profile } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!session || !profile) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function Denied() {
  return (
    <Page title="غير مسموح">
      <div className="card text-center">
        <p className="text-lg">ليست لديك صلاحية لفتح هذه الصفحة.</p>
      </div>
    </Page>
  );
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  return isAdmin ? <>{children}</> : <Denied />;
}

/** المالك أو الأدمن (الاعتماد والترحيل) */
export function RequireReviewer({ children }: { children: ReactNode }) {
  const { seesAllShops } = useAuth();
  return seesAllShops ? <>{children}</> : <Denied />;
}

export function RequireTotal({ children }: { children: ReactNode }) {
  const { canViewTotal } = useAuth();
  return canViewTotal ? <>{children}</> : <Denied />;
}

/** يتحقق أن المحل في الرابط مسموح للمستخدم (والقاعدة تتحقق أيضاً عبر RLS) */
export function RequireShop({ children, edit }: { children: ReactNode; edit?: boolean }) {
  const { shopId } = useParams();
  const { shopById, canEditShop } = useAuth();
  const id = Number(shopId);
  if (!shopById(id)) return <Denied />;
  if (edit && !canEditShop(id)) return <Denied />;
  return <>{children}</>;
}
