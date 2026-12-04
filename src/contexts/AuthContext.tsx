import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { phoneToLoginEmail, supabase } from '../lib/supabase';
import { errorMessage, rawErrorText } from '../lib/errors';
import { useSettings } from './SettingsContext';
import { touchLastActive } from '../hooks/useIdleLogout';
import { disableBiometric } from '../lib/native/biometric';
import type { Profile, Shop, ShopAccess } from '../types';
import { getImpersonation, setImpersonation, type Impersonation } from '../lib/impersonation';
import { startImpersonationRpc, stopImpersonationRpc, touchImpersonationRpc } from '../lib/api';

interface AuthState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  shops: Shop[];
  access: ShopAccess[];
  /** رسالة تظهر في شاشة الدخول (مثل: خروج تلقائي بسبب الخمول) */
  notice: string | null;
  /** حساب الأدمن الحقيقي (يختلف عن profile أثناء "الدخول كمستخدم") */
  realProfile: Profile | null;
  /** جلسة "الدخول كمستخدم" النشطة */
  impersonation: Impersonation | null;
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
  /** أدمن: الدخول كمستخدم (تحكّم كامل بصلاحيات ذلك المستخدم فقط) */
  startImpersonation: (targetId: string) => Promise<void>;
  /** إنهاء الدخول كمستخدم والرجوع لحساب الأدمن */
  stopImpersonation: (reason?: 'manual' | 'idle') => Promise<void>;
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
    realProfile: null,
    impersonation: null,
  });
  const loadedFor = useRef<string | null>(null);
  const [restoredSession, setRestoredSession] = useState(false);

  const loadUser = useCallback(
    async (session: Session | null): Promise<void> => {
      if (!session) {
        loadedFor.current = null;
        setState((s) => ({ ...s, loading: false, session: null, profile: null, shops: [], access: [], realProfile: null, impersonation: null }));
        return;
      }
      const uid = session.user.id;

      // جلسة "دخول كمستخدم" محفوظة: لنفس الأدمن فقط، وما زالت صالحة في القاعدة
      let imp = getImpersonation();
      if (imp && imp.adminId !== uid) {
        setImpersonation(null);
        imp = null;
      }
      if (imp) {
        const ok = await touchImpersonationRpc(imp.sessionId).catch(() => false);
        if (!ok) {
          await stopImpersonationRpc(imp.sessionId, 'idle').catch(() => undefined);
          setImpersonation(null);
          imp = null;
        }
      }

      const cols = 'id, username, phone, full_name, role, can_view_total, active';
      const targetId = imp?.targetId ?? uid;
      const [p, a, sh, tp] = await Promise.all([
        supabase.from('profiles').select(cols).eq('id', uid).maybeSingle(),
        supabase.from('user_shops').select('shop_id, can_edit').eq('user_id', targetId),
        supabase.from('shops').select('id, name, sort_order, share_partner_id, active, opening_debit, opening_credit, opening_date').eq('active', true).order('sort_order'),
        imp ? supabase.from('profiles').select(cols).eq('id', targetId).maybeSingle() : Promise.resolve(null),
      ]);
      const profile = p.data as Profile | null;
      const target = (tp?.data ?? null) as Profile | null;
      if (imp && (profile?.role !== 'admin' || !profile.active || !target || !target.active || target.role === 'admin')) {
        // لم تعد صالحة (تعطّل المستخدم، أو تغيّر الدور...) => رجوع للحساب الحقيقي
        await stopImpersonationRpc(imp.sessionId, 'manual').catch(() => undefined);
        setImpersonation(null);
        return loadUserRef.current(session);
      }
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
          realProfile: null,
          impersonation: null,
        });
        return;
      }
      loadedFor.current = uid;
      await loadForUser(uid).catch(() => undefined);
      setState((s) => ({
        ...s,
        loading: false,
        session,
        profile: imp ? target : profile,
        realProfile: profile,
        impersonation: imp,
        access: (a.data ?? []) as ShopAccess[],
        shops: (sh.data ?? []) as Shop[],
      }));
    },
    [loadForUser],
  );
  const loadUserRef = useRef<(s: Session | null) => Promise<void>>(loadUser);
  loadUserRef.current = loadUser;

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
    // تسجيل الخروج ينهي "الدخول كمستخدم" ويُسجَّل
    const imp = getImpersonation();
    if (imp) {
      await stopImpersonationRpc(imp.sessionId, 'logout').catch(() => undefined);
      setImpersonation(null);
    }
    // تسجيل الخروج يُلغي تفعيل البصمة
    await disableBiometric().catch(() => undefined);
    await supabase.auth.signOut().catch(() => undefined);
    setRestoredSession(false);
    loadedFor.current = null;
    setState({ loading: false, session: null, profile: null, shops: [], access: [], notice: notice ?? null, realProfile: null, impersonation: null });
  }, []);

  const startImpersonation = useCallback(
    async (targetId: string) => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error('انتهت الجلسة، سجّل الدخول من جديد');
      const r = await startImpersonationRpc(targetId);
      setImpersonation({
        sessionId: r.session_id,
        adminId: data.session.user.id,
        targetId: r.target_id,
        targetName: r.target_name,
        targetRole: r.target_role,
        startedAt: r.started_at,
      });
      await loadUser(data.session);
    },
    [loadUser],
  );

  const stopImpersonation = useCallback(
    async (reason: 'manual' | 'idle' = 'manual') => {
      const imp = getImpersonation();
      if (imp) {
        await stopImpersonationRpc(imp.sessionId, reason).catch(() => undefined);
        setImpersonation(null);
      }
      const { data } = await supabase.auth.getSession();
      await loadUser(data.session);
    },
    [loadUser],
  );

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
      startImpersonation,
      stopImpersonation,
    };
  }, [state, signIn, signOut, refresh, restoredSession, startImpersonation, stopImpersonation]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside provider');
  return ctx;
}
