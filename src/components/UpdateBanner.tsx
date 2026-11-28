import { useEffect, useState } from 'react';
import { Download, X, Sparkles } from 'lucide-react';
import { isNative, hasNativePlugin } from '../lib/native/platform';
import { compareVersions } from '../lib/env';

const CHECK_KEY = 'update-check';
const DISMISS_KEY = 'update-dismissed';
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

interface ReleaseInfo {
  tag: string;
  url: string;
}

interface GhRelease {
  tag_name: string;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
  assets: { name: string; browser_download_url: string }[];
}

/** أحدث Release على GitHub مع رابط تنزيل الـ APK (الموقّع أولاً) */
async function fetchLatestRelease(repo: string): Promise<ReleaseInfo | null> {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) return null;
  const r = (await res.json()) as GhRelease;
  if (!r?.tag_name || r.draft || r.prerelease) return null;
  const apks = r.assets.filter((a) => a.name.toLowerCase().endsWith('.apk'));
  const apk = apks.find((a) => a.name.includes('-release-')) ?? apks[0];
  return { tag: r.tag_name, url: apk?.browser_download_url ?? r.html_url };
}

/**
 * تنبيه "يوجد تحديث جديد" داخل تطبيق Android عند صدور Release أحدث من نسخة الـ APK المثبّتة.
 * (الواجهة نفسها تتحدث تلقائياً من Netlify؛ هذا للتحديثات التي تحتاج APK جديداً)
 */
export function UpdateBanner() {
  const [release, setRelease] = useState<ReleaseInfo | null>(null);

  useEffect(() => {
    const repo = __GITHUB_REPO__;
    if (!isNative || !repo || !hasNativePlugin('App')) return;
    let cancelled = false;

    (async () => {
      try {
        const { App } = await import('@capacitor/app');
        const { version } = await App.getInfo();

        // نستخدم نتيجة محفوظة إن كان آخر فحص حديثاً (حد GitHub: 60 طلباً/ساعة)
        let info: ReleaseInfo | null = null;
        const cached = JSON.parse(localStorage.getItem(CHECK_KEY) || 'null') as { at: number; info: ReleaseInfo | null } | null;
        if (cached && Date.now() - cached.at < CHECK_EVERY_MS) info = cached.info;
        else {
          info = await fetchLatestRelease(repo);
          localStorage.setItem(CHECK_KEY, JSON.stringify({ at: Date.now(), info }));
        }

        if (cancelled || !info) return;
        if (compareVersions(info.tag, version) <= 0) return;
        if (localStorage.getItem(DISMISS_KEY) === info.tag) return;
        setRelease(info);
      } catch {
        /* لا إنترنت أو خطأ — نتجاهل بصمت */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!release) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, release.tag);
    } catch {
      /* تجاهل */
    }
    setRelease(null);
  };

  return (
    <div className="fixed inset-x-0 top-0 z-[80] px-3 pt-2 safe-top animate-fade-up" role="alert">
      <div className="glass-strong shine mx-auto flex max-w-xl items-center gap-3 rounded-2xl p-3" style={{ background: 'rgb(var(--bg) / 0.94)' }}>
        <Sparkles className="icon-lg shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="font-extrabold">يوجد تحديث جديد</p>
          <p className="text-xs text-muted">
            الإصدار <span className="num">{release.tag}</span> متاح للتنزيل
          </p>
        </div>
        {/* رابط خارجي: Capacitor يفتحه في متصفح الهاتف لتنزيل الـ APK */}
        <a href={release.url} className="btn-primary !min-h-[2.5rem] !px-3 text-sm" rel="noopener noreferrer">
          <Download className="icon-sm" /> تنزيل
        </a>
        <button className="btn-icon !h-9 !w-9 text-muted hover:bg-fg/10" onClick={dismiss} aria-label="لاحقاً">
          <X className="icon-sm" />
        </button>
      </div>
    </div>
  );
}
