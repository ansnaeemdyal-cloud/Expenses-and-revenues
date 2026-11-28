// يُشغَّل قبل `npx cap sync android`:
// يكتب dist/app-config.js (رابط Netlify لصفحة انقطاع الاتصال) إن كان APP_URL موجوداً.
import { writeFileSync, rmSync, existsSync } from 'node:fs';

const raw = (process.env.APP_URL ?? '').trim().replace(/^['"]+|['"]+$/g, '');
const file = 'dist/app-config.js';

if (!existsSync('dist')) {
  console.error('dist/ غير موجود — شغّل npm run build أولاً');
  process.exit(1);
}

if (!raw) {
  rmSync(file, { force: true });
  console.log('APP_URL غير موجود: التطبيق سيستخدم الملفات المضمّنة داخل الـ APK');
  process.exit(0);
}

let origin;
try {
  const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  if (u.protocol !== 'https:') throw new Error('not https');
  origin = u.origin;
} catch {
  console.error(`::error::APP_URL غير صالح: "${raw}" — يجب أن يكون مثل https://your-site.netlify.app`);
  process.exit(1);
}

writeFileSync(file, `window.__APP_URL__ = ${JSON.stringify(origin)};\n`);
console.log(`التطبيق سيحمّل الواجهة من: ${origin}`);
