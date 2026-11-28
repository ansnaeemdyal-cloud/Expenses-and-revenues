import type { CapacitorConfig } from '@capacitor/cli';

/**
 * APP_URL (اختياري): رابط النسخة المنشورة على Netlify، مثل https://naeem-shops.netlify.app
 * - إن وُجد: التطبيق يحمّل الواجهة من Netlify، فيصل أي تحديث فوراً بدون APK جديد،
 *   وتظهر صفحة offline.html عند انقطاع الإنترنت.
 * - إن لم يوجد: يستخدم الملفات المضمّنة داخل الـ APK.
 * يُقرأ عند تشغيل `npx cap sync` (في GitHub Actions من السر APP_URL).
 */
function appUrl(): string | undefined {
  const raw = (process.env.APP_URL ?? '').trim().replace(/^['"]+|['"]+$/g, '');
  if (!raw) return undefined;
  const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  if (u.protocol !== 'https:') throw new Error(`APP_URL يجب أن يبدأ بـ https:// (القيمة: ${raw})`);
  return u.origin;
}

const url = appUrl();

const config: CapacitorConfig = {
  appId: 'com.naeem.shopsfinance',
  appName: 'حسابات المطاعم',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  server: url
    ? {
        url,
        androidScheme: 'https',
        cleartext: false,
        errorPath: 'offline.html',
      }
    : {
        androidScheme: 'https',
      },
};

export default config;
