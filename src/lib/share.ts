import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function writeNativeFile(blob: Blob, fileName: string) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const data = await blobToBase64(blob);
  const res = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache, recursive: true });
  return res.uri;
}

/** تنزيل ملف (على Android يُفتح نافذة المشاركة/الحفظ) */
export async function saveFile(blob: Blob, fileName: string): Promise<void> {
  if (isNative) {
    const uri = await writeNativeFile(blob, fileName);
    const { Share } = await import('@capacitor/share');
    await Share.share({ title: fileName, files: [uri], dialogTitle: 'حفظ / مشاركة الملف' });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export type ShareResult = 'native' | 'web-share' | 'whatsapp-link' | 'cancelled';

/**
 * مشاركة تقرير على واتساب:
 *  1) Android (Capacitor Share) => ملف PDF
 *  2) الويب (Web Share API مع ملفات) => ملف PDF
 *  3) وإلا => رابط wa.me بملخص نصي
 */
export async function shareReport(opts: { pdf: () => Promise<Blob>; fileName: string; summary: string }): Promise<ShareResult> {
  if (isNative) {
    const blob = await opts.pdf();
    const uri = await writeNativeFile(blob, opts.fileName);
    const { Share } = await import('@capacitor/share');
    await Share.share({ title: opts.fileName, text: opts.summary, files: [uri], dialogTitle: 'مشاركة التقرير' });
    return 'native';
  }

  if (typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator) {
    try {
      const blob = await opts.pdf();
      const file = new File([blob], opts.fileName, { type: 'application/pdf' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: opts.fileName, text: opts.summary });
        return 'web-share';
      }
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
      // نكمل إلى رابط واتساب
    }
  }

  const url = `https://wa.me/?text=${encodeURIComponent(opts.summary)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  return 'whatsapp-link';
}
