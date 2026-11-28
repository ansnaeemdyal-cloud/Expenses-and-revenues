import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * يحوّل مكوّن React إلى PDF.
 * نرسم المكوّن بالمتصفح نفسه (الذي يدعم العربية وتشكيل الحروف وRTL بشكل كامل)
 * ثم نلتقطه بـ html2canvas ونضعه في صفحات A4 عبر jsPDF — فيظهر النص العربي صحيحاً 100%.
 */
export async function renderToPdf(node: ReactNode): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);

  const host = document.createElement('div');
  host.setAttribute('dir', 'rtl');
  host.style.cssText = 'position:fixed;top:0;left:-10000px;width:794px;z-index:-1;pointer-events:none;';
  document.body.appendChild(host);
  const root = createRoot(host);

  try {
    root.render(node);
    // انتظار الرسم وتحميل الخطوط
    await new Promise((r) => setTimeout(r, 80));
    if (document.fonts?.ready) await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const target = host.firstElementChild as HTMLElement;
    const canvas = await html2canvas(target, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      windowWidth: 794,
    });

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 20;
    const contentW = pageW - margin * 2;
    const contentH = pageH - margin * 2;
    const scale = contentW / canvas.width;
    const sliceHeightPx = Math.floor(contentH / scale);

    // تقطيع الصورة الطويلة إلى صفحات
    let offset = 0;
    let page = 0;
    while (offset < canvas.height) {
      const h = Math.min(sliceHeightPx, canvas.height - offset);
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = h;
      const ctx = slice.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, offset, canvas.width, h, 0, 0, canvas.width, h);
      if (page > 0) pdf.addPage();
      pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, contentW, h * scale);
      offset += h;
      page++;
    }
    return pdf.output('blob');
  } finally {
    root.unmount();
    host.remove();
  }
}
