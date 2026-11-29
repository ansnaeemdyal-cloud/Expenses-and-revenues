import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { phoneToLoginEmail, supabase } from '../lib/supabase';
import { errorMessage, rawErrorText } from '../lib/errors';
import { useSettings } from './SettingsContext';
import { touchLastActive } from '../hooks/useIdleLogout';
import { disableBiometric } from '../lib/native/biometric';
import type { Profile, Shop, ShopAccess } from '../types';

interface AuthState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  shops: Shop[];
  access: ShopAccess[];
  /** رسالة تظهر في شاشة الدخول (مثل: خروج تلقائي بسبب الخمول) */
  notice: string | null;
}

interface Ctx extends AuthState {
  signIn: (phone: string, password: string) => Promise<void>;
  signOut: (notice?: string) => Promise<void>;
  refresh: () => Promise<void>;
  /** أدمن: إدارة المستخدمين، سجل التعديلات، المحذوفات، تحديث التطبيق، الرصيد الافتتاحي */
  isAdmin: boolean;
  /** أدمن أو مالك: يرى ويعدّل كل المحلات */
  seesAllShops: boolean;
  canViewTotal: boolean;
  canEditShop: (shopId: number) => boolean;
  shopById: (shopId: number) => Shop | undefined;
  clearNotice: () => void;
  /** الجلسة استُرجعت عند فتح التطبيق (وليست دخولاً جديداً) — تُستخدم لقفل البصمة */
  restoredSession: boolean;
}

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { loadForUser } = useSettings();
  const [state, setState] = useState<AuthState>({
    loading: true,
    session: null,
    profile: null,
    shops: [],
    access: [],
    notice: null,
  });
  const loadedFor = useRef<string | null>(null);
  const [restoredSession, setRestoredSession] = useState(false);

  const loadUser = useCallback(
    async (session: Session | null) => {
      if (!session) {
        loadedFor.current = null;
        setState((s) => ({ ...s, loading: false, session: null, profile: null, shops: [], access: [] }));
        return;
      }
      const uid = session.user.id;
      const [p, a, sh] = await Promise.all([
        supabase.from('profiles').select('id, username, phone, full_name, role, can_view_total, active').eq('id', uid).maybeSingle(),
        supabase.from('user_shops').select('shop_id, can_edit').eq('user_id', uid),
        supabase.from('shops').select('id, name, sort_order, share_partner_id, active, opening_debit, opening_credit, opening_date').eq('active', true).order('sort_order'),
      ]);
      const profile = p.data as Profile | null;
      if (!profile || !profile.active) {
        await supabase.auth.signOut();
        loadedFor.current = null;
        setState({
          loading: false,
          session: null,
          profile: null,
          shops: [],
          access: [],
          notice: profile ? 'هذا الحساب معطّل، راجع المالك' : 'الحساب غير مُعدّ بعد، راجع المالك',
        });
        return;
      }
      loadedFor.current = uid;
      await loadForUser(uid).catch(() => undefined);
      setState((s) => ({
        ...s,
        loading: false,
        session,
        profile,
        access: (a.data ?? []) as ShopAccess[],
        shops: (sh.data ?? []) as Shop[],
      }));
    },
    [loadForUser],
  );

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setRestoredSession(Boolean(data.session));
      loadUser(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        loadUser(null);
      } else if (event === 'SIGNED_IN' && session && loadedFor.current !== session.user.id) {
        loadUser(session);
      } else if (event === 'TOKEN_REFRESHED' && session) {
        setState((s) => ({ ...s, session }));
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [loadUser]);

  const signIn = useCallback(async (phone: string, password: string) => {
    const email = phoneToLoginEmail(phone); // يرمي رسالة عربية إن كان الرقم غير صحيح
    touchLastActive();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      // رسالة عربية للمستخدم + النص الأصلي للتشخيص
      throw Object.assign(new Error(errorMessage(error)), { raw: rawErrorText(error) });
    }
    setRestoredSession(false);
    setState((s) => ({ ...s, notice: null }));
  }, []);

  const signOut = useCallback(async (notice?: string) => {
    // تسجيل الخروج يُلغي تفعيل البصمة
    await disableBiometric().catch(() => undefined);
    await supabase.auth.signOut().catch(() => undefined);
    setRestoredSession(false);
    loadedFor.current = null;
    setState({ loading: false, session: null, profile: null, shops: [], access: [], notice: notice ?? null });
  }, []);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await loadUser(data.session);
  }, [loadUser]);

  const value = useMemo<Ctx>(() => {
    const isAdmin = state.profile?.role === 'admin';
    const seesAllShops = isAdmin || state.profile?.role === 'owner';
    return {
      ...state,
      signIn,
      signOut,
      refresh,
      isAdmin,
      seesAllShops,
      canViewTotal: seesAllShops || (state.profile?.role === 'supervisor' && state.profile.can_view_total),
      canEditShop: (id) => seesAllShops || state.access.some((a) => a.shop_id === id && a.can_edit),
      shopById: (id) => state.shops.find((s) => s.id === id),
      clearNotice: () => setState((s) => ({ ...s, notice: null })),
      restoredSession,
    };
  }, [state, signIn, signOut, refresh, restoredSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside provider');
  return ctx;
}
