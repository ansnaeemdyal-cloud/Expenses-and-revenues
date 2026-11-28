import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

type Kind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: Kind;
  text: string;
}

interface Ctx {
  toast: (text: string, kind?: Kind) => void;
}

const ToastContext = createContext<Ctx | null>(null);
let seq = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);

  const remove = (id: number) => setItems((l) => l.filter((t) => t.id !== id));

  const toast = useCallback((text: string, kind: Kind = 'success') => {
    const id = seq++;
    setItems((l) => [...l.slice(-3), { id, kind, text }]);
    setTimeout(() => remove(id), kind === 'error' ? 6000 : 3200);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4 pb-[env(safe-area-inset-bottom)]">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`glass-strong pointer-events-auto flex w-full max-w-md animate-fade-up items-start gap-3 rounded-2xl px-4 py-3 ${
              t.kind === 'error' ? 'border-loss/50' : t.kind === 'success' ? 'border-profit/40' : ''
            }`}
          >
            {t.kind === 'success' && <CheckCircle2 className="icon mt-0.5 shrink-0 text-profit" />}
            {t.kind === 'error' && <AlertTriangle className="icon mt-0.5 shrink-0 text-loss" />}
            {t.kind === 'info' && <Info className="icon mt-0.5 shrink-0 text-accent" />}
            <p className="flex-1 text-sm leading-relaxed">{t.text}</p>
            <button onClick={() => remove(t.id)} className="text-muted hover:text-fg" aria-label="إغلاق">
              <X className="icon-sm" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast outside provider');
  return ctx.toast;
}
