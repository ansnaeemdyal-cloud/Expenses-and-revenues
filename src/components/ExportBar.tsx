import { useState, type ReactNode } from 'react';
import { FileDown, FileSpreadsheet, Share2 } from 'lucide-react';
import { renderToPdf } from '../lib/export/pdf';
import { saveFile, shareReport } from '../lib/share';
import { useToast } from '../contexts/ToastContext';
import { errorMessage } from '../lib/errors';
import { Spinner } from './ui';

/** أزرار التصدير والمشاركة لأي تقرير */
export function ExportBar({
  baseName,
  printable,
  excel,
  summary,
}: {
  baseName: string;
  printable: () => ReactNode;
  excel: () => Promise<Blob>;
  summary: () => string;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | 'share' | null>(null);
  const safe = baseName.replace(/[\\/:*?"<>|]+/g, '-');

  const run = async (kind: 'pdf' | 'xlsx' | 'share') => {
    setBusy(kind);
    try {
      if (kind === 'pdf') {
        await saveFile(await renderToPdf(printable()), `${safe}.pdf`);
      } else if (kind === 'xlsx') {
        await saveFile(await excel(), `${safe}.xlsx`);
      } else {
        const res = await shareReport({ pdf: () => renderToPdf(printable()), fileName: `${safe}.pdf`, summary: summary() });
        if (res === 'whatsapp-link') toast('تم فتح واتساب بملخص نصي', 'info');
      }
    } catch (e) {
      if ((e as Error)?.message?.toLowerCase().includes('cancel')) return;
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid grid-cols-3 gap-2">
      <button className="btn-ghost !px-2" onClick={() => run('pdf')} disabled={busy !== null}>
        {busy === 'pdf' ? <Spinner /> : <FileDown className="icon text-loss" />} PDF
      </button>
      <button className="btn-ghost !px-2" onClick={() => run('xlsx')} disabled={busy !== null}>
        {busy === 'xlsx' ? <Spinner /> : <FileSpreadsheet className="icon text-profit" />} Excel
      </button>
      <button className="btn-ghost !px-2" onClick={() => run('share')} disabled={busy !== null}>
        {busy === 'share' ? <Spinner /> : <Share2 className="icon text-accent" />} واتساب
      </button>
    </div>
  );
}
