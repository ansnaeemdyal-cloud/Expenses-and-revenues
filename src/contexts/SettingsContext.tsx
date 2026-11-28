import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { FontSize, Theme, UserSettings } from '../types';

const LS_KEY = 'naeem-shops-settings';

export const DEFAULT_SETTINGS: UserSettings = { theme: 'gold', font_size: 'md', idle_minutes: 15 };

export const THEMES: { id: Theme; name: string; swatch: [string, string] }[] = [
  { id: 'gold', name: 'ذهبي على أسود', swatch: ['#0b0b0d', '#d4af37'] },
  { id: 'royal', name: 'بنفسجي ملكي', swatch: ['#1a0b2e', '#a855f7'] },
  { id: 'night', name: 'أزرق ليلي', swatch: ['#071233', '#3b82f6'] },
  { id: 'emerald', name: 'زمردي', swatch: ['#03201a', '#10b981'] },
  { id: 'light', name: 'فاتح', swatch: ['#f3f1ea', '#b8860b'] },
];

export const FONT_SIZES: { id: FontSize; name: string }[] = [
  { id: 'sm', name: 'صغير' },
  { id: 'md', name: 'وسط' },
  { id: 'lg', name: 'كبير' },
];

function readLocal(): UserSettings {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* تجاهل */
  }
  return DEFAULT_SETTINGS;
}

function apply(s: UserSettings) {
  const html = document.documentElement;
  html.dataset.theme = s.theme;
  html.dataset.font = s.font_size;
  const meta = document.querySelector('meta[name="theme-color"]');
  const color = THEMES.find((t) => t.id === s.theme)?.swatch[0] ?? '#0b0b0d';
  meta?.setAttribute('content', color);
}

interface Ctx {
  settings: UserSettings;
  update: (patch: Partial<UserSettings>) => Promise<void>;
  loadForUser: (userId: string) => Promise<void>;
}

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(readLocal);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    apply(settings);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(settings));
    } catch {
      /* تجاهل */
    }
  }, [settings]);

  const loadForUser = useCallback(async (uid: string) => {
    setUserId(uid);
    const { data } = await supabase.from('user_settings').select('theme, font_size, idle_minutes').eq('user_id', uid).maybeSingle();
    if (data) {
      setSettings({ ...DEFAULT_SETTINGS, ...(data as UserSettings) });
    } else {
      // أول دخول: نحفظ الإعدادات المحلية الحالية في القاعدة
      await supabase.from('user_settings').insert({ user_id: uid, ...readLocal() });
    }
  }, []);

  const update = useCallback(
    async (patch: Partial<UserSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      if (userId) {
        const { error } = await supabase.from('user_settings').upsert({ user_id: userId, ...next });
        if (error) throw error;
      }
    },
    [settings, userId],
  );

  const value = useMemo(() => ({ settings, update, loadForUser }), [settings, update, loadForUser]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings outside provider');
  return ctx;
}
