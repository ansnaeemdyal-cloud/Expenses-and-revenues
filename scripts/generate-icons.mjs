// يولّد أيقونات PNG للـ PWA من public/favicon.svg باستخدام Playwright (Chromium)
// التشغيل: npm run icons
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Playwright غير مضاف كاعتماد للمشروع؛ ثبّته عند الحاجة: npm i -D playwright
const { chromium } = require('playwright');
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const svg = readFileSync(resolve('public/favicon.svg'), 'utf8');
const targets = [
  ['public/pwa-192.png', 192],
  ['public/pwa-512.png', 512],
  ['public/apple-touch-icon.png', 180],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log('✓', file);
}
await browser.close();
