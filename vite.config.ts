import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { checkSupabaseConfig } from './src/lib/env';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** owner/repo لفحص التحديثات: من GitHub Actions (GITHUB_REPOSITORY) أو Netlify (REPOSITORY_URL) أو VITE_GITHUB_REPO */
function githubRepo(): string {
  const direct = process.env.VITE_GITHUB_REPO || process.env.GITHUB_REPOSITORY;
  if (direct && /^[\w.-]+\/[\w.-]+$/.test(direct)) return direct;
  const m = (process.env.REPOSITORY_URL || '').match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : '';
}

/**
 * يمنع نشر بناء بإعدادات Supabase خاطئة (قيمة توضيحية مثل PROJECT_REF، رابط بمسار، مفتاح سرّي...).
 * يعمل فقط على Netlify و GitHub Actions، ويُبقي النسخة المنشورة السابقة بدل نشر نسخة لا تستطيع الدخول.
 */
function supabaseConfigGuard(): Plugin {
  return {
    name: 'supabase-config-guard',
    apply: 'build',
    configResolved(config) {
      if (!process.env.NETLIFY && !process.env.CI) return;
      const r = checkSupabaseConfig(config.env.VITE_SUPABASE_URL, config.env.VITE_SUPABASE_ANON_KEY);
      if (r.ok) {
        console.log(`✓ Supabase: ${r.host} (key ${r.keyPrefix}…, ${r.keyType})`);
        return;
      }
      const where = process.env.NETLIFY ? 'Netlify > Site configuration > Environment variables' : 'GitHub > Settings > Secrets and variables > Actions';
      throw new Error(`\n\n✗ إعدادات Supabase غير صحيحة (عدّلها في ${where} ثم أعد النشر):\n  - ${r.problems.join('\n  - ')}\n`);
    },
  };
}

export default defineConfig({
  // مسار مطلق: يعمل مع الروابط العميقة على Netlify، وCapacitor يخدم الملفات من الجذر أيضاً
  base: '/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __GITHUB_REPO__: JSON.stringify(githubRepo()),
  },
  plugins: [
    supabaseConfigGuard(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // التسجيل يدوي في main.tsx (ويتعطل داخل تطبيق Android)
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'إجمالي حسابات المطاعم',
        short_name: 'حسابات المطاعم',
        description: 'تسجيل إيرادات ومصاريف المحلات وحساب الربح والخسارة',
        lang: 'ar',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b0b0d',
        theme_color: '#0b0b0d',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'],
        navigateFallback: '/index.html',
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // لا نخزّن طلبات Supabase أبداً (بيانات حساسة وحيّة)
        runtimeCaching: [],
      },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          charts: ['recharts'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
} as never);
