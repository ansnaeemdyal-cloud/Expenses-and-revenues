import { Link } from 'react-router-dom';
import { BarChart3, Users, History, Trash2, Settings, Store, ChevronLeft, ClipboardCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { countPendingRevenues, shopsSummary } from '../lib/api';
import { formatDateLong, todayISO } from '../lib/dates';
import { formatIQD } from '../lib/format';
import { Page } from '../components/Layout';
import { HomeReport } from '../components/HomeReport';
import { NetValue, NetLabel } from '../components/ui';

const ROLE_NAMES = { admin: 'أدمن', owner: 'المالك', supervisor: 'مشرف', shop_user: 'مستخدم محل' } as const;

export default function HomePage() {
  const { profile, isAdmin, canViewTotal, shops, seesAllShops } = useAuth();
  const today = todayISO();
  const { data } = useAsync(() => shopsSummary(today, today), [today]);
  const { data: pending } = useAsync(() => (seesAllShops ? countPendingRevenues() : Promise.resolve(0)), [seesAllShops]);

  const links = [
    canViewTotal && { to: '/overall', label: 'التقرير الإجمالي', icon: BarChart3 },
    seesAllShops && { to: '/approvals', label: 'الاعتماد والترحيل', icon: ClipboardCheck },
    isAdmin && { to: '/users', label: 'المستخدمون', icon: Users },
    isAdmin && { to: '/audit', label: 'سجل التعديلات', icon: History },
    isAdmin && { to: '/trash', label: 'المحذوفات', icon: Trash2 },
    { to: '/settings', label: 'الإعدادات', icon: Settings },
  ].filter(Boolean) as { to: string; label: string; icon: typeof Users }[];

  return (
    <Page title="إجمالي حسابات المطاعم" subtitle={`${profile?.full_name} — ${profile ? ROLE_NAMES[profile.role] : ''}`} back={false}>
      {seesAllShops && (pending ?? 0) > 0 && (
        <Link to="/approvals" className="card shine mb-4 flex items-center gap-3 border-accent/50 !p-4 shadow-glow animate-fade-up">
          <ClipboardCheck className="icon-lg shrink-0 text-accent" />
          <div className="flex-1">
            <div className="font-extrabold">بانتظار الاعتماد: {pending} يوم</div>
            <div className="text-xs text-muted">اضغط للمراجعة والاعتماد أو الترحيل</div>
          </div>
          <ChevronLeft className="icon text-muted" />
        </Link>
      )}

      {/* أول شيء عند فتح التطبيق: التقرير (افتراضياً أسبوع) */}
      <HomeReport />

      <section className="mb-6">
        <h2 className="mb-3 text-sm font-bold text-muted">المحلات — اليوم {formatDateLong(today)}</h2>
        {shops.length === 0 ? (
          <div className="card text-center text-muted">لا توجد محلات مسموحة لحسابك. راجع الأدمن.</div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shops.map((shop, i) => {
              const row = data?.find((r) => r.shop_id === shop.id);
              return (
                <Link
                  key={shop.id}
                  to={`/shop/${shop.id}`}
                  className="card shine group block animate-fade-up transition-all duration-300 hover:-translate-y-0.5 hover:shadow-glow"
                  style={{ animationDelay: `${i * 50}ms` }}
                >
                  <div className="mb-3 flex items-center gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                      <Store className="icon-lg" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-lg font-extrabold">{shop.name}</h3>
                      {shop.share_partner_id && <span className="text-xs text-muted">مصاريف مشتركة متاحة</span>}
                    </div>
                    <ChevronLeft className="icon text-muted transition-transform group-hover:-translate-x-1" />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-sm">
                    <div className="rounded-xl bg-fg/5 p-2">
                      <div className="text-xs text-muted">إيراد اليوم</div>
                      <div className="num font-bold">{formatIQD(row?.revenue ?? 0)}</div>
                    </div>
                    <div className="rounded-xl bg-fg/5 p-2">
                      <div className="text-xs text-muted">مصروف</div>
                      <div className="num font-bold">{formatIQD(row?.expenses ?? 0)}</div>
                    </div>
                    <div className="rounded-xl bg-fg/5 p-2">
                      <div className="text-xs text-muted">
                        <NetLabel value={row?.net ?? 0} />
                      </div>
                      <NetValue value={row?.net ?? 0} className="text-sm" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {links.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className="card flex flex-col items-center gap-2 !p-4 text-center font-bold transition-all hover:shadow-glow">
              <Icon className="icon-lg text-accent" />
              {label}
            </Link>
          ))}
        </div>
      </section>
    </Page>
  );
}
