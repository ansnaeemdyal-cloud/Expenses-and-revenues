import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, LogOut, Settings } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

/**
 * هيكل كل صفحة: شريط علوي زجاجي فيه زر عودة واضح + العنوان + الإعدادات/الخروج
 */
export function Page({
  title,
  subtitle,
  back = true,
  backTo,
  actions,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: boolean;
  backTo?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();

  const goBack = () => {
    if (backTo) navigate(backTo);
    else if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky z-40 safe-top" style={{ top: 'var(--imp-offset, 0px)' }}>
        <div className="glass mx-auto mt-2 flex max-w-5xl items-center gap-2 rounded-3xl px-2 py-2 sm:mx-4 lg:mx-auto">
          {back ? (
            <button onClick={goBack} className="btn-ghost !min-h-[2.6rem] !px-3" aria-label="رجوع">
              <ArrowRight className="icon" />
              <span className="hidden sm:inline">رجوع</span>
            </button>
          ) : (
            <img src="/favicon.svg" alt="" className="h-10 w-10 rounded-xl" />
          )}
          <div className="min-w-0 flex-1 px-1">
            <h1 className="truncate text-lg font-extrabold leading-tight">{title}</h1>
            {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
          </div>
          {actions}
          {profile && (
            <>
              <Link to="/settings" className="btn-icon hover:bg-fg/10" aria-label="الإعدادات" title="الإعدادات">
                <Settings className="icon" />
              </Link>
              <button
                onClick={() => signOut()}
                className="btn-icon text-loss hover:bg-loss/10"
                aria-label="تسجيل الخروج"
                title="تسجيل الخروج"
              >
                <LogOut className="icon" />
              </button>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto mt-4 max-w-5xl px-3 sm:px-4">{children}</main>
    </div>
  );
}
