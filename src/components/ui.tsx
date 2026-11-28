import { forwardRef, useEffect, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X, Inbox } from 'lucide-react';
import { formatAmountInput, formatNet } from '../lib/format';

export function Spinner({ className = '' }: { className?: string }) {
  return <Loader2 className={`icon animate-spin ${className}`} aria-label="جارِ التحميل" />;
}

export function PageLoader({ text = 'جارِ التحميل...' }: { text?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted">
      <Spinner className="icon-lg text-accent" />
      <p>{text}</p>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card border-loss/40 text-center">
      <p className="mb-3 text-loss">{message}</p>
      {onRetry && (
        <button className="btn-ghost" onClick={onRetry}>
          إعادة المحاولة
        </button>
      )}
    </div>
  );
}

export function EmptyState({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 py-10 text-center text-muted">
      <Inbox className="icon-lg opacity-60" />
      <p>{text}</p>
      {action}
    </div>
  );
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
  className?: string;
}

export function Field({ label, error, hint, children, className = '' }: FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children(id)}
      {error ? <p className="field-error">{error}</p> : hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
    </div>
  );
}

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
};

/** حقل مبلغ: لوحة أرقام على الجوال + فواصل آلاف أثناء الكتابة */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  { value, onChange, invalid, className = '', ...rest },
  ref,
) {
  return (
    <div className="relative">
      <input
        ref={ref}
        {...rest}
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        className={`input num pl-14 text-left text-lg font-bold ${invalid ? 'input-error' : ''} ${className}`}
        value={value}
        onChange={(e) => onChange(formatAmountInput(e.target.value))}
      />
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted">د.ع</span>
    </div>
  );
});

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`glass flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-start transition-all disabled:opacity-50 ${
        checked ? 'border-accent/60 shadow-glow' : ''
      }`}
    >
      <span>
        <span className="block font-bold">{label}</span>
        {description && <span className="mt-0.5 block text-sm text-muted">{description}</span>}
      </span>
      <span
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-fg/20'}`}
        aria-hidden
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'right-6' : 'right-1'}`}
        />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className = '',
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
}) {
  return (
    <div className={`seg ${className}`} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          className="seg-item"
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`glass-strong shine relative z-10 flex max-h-[92vh] w-full animate-scale-in flex-col rounded-t-3xl sm:rounded-3xl ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md'
        }`}
        style={{ background: 'rgb(var(--bg) / 0.92)' }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line/10 px-5 py-4">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button className="btn-icon hover:bg-fg/10" onClick={onClose} aria-label="إغلاق">
            <X className="icon" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap gap-2 border-t border-line/10 px-5 py-4 safe-bottom">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmText = 'تأكيد',
  cancelText = 'إلغاء',
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <button className={`${danger ? 'btn-danger' : 'btn-primary'} flex-1`} onClick={onConfirm} disabled={busy}>
            {busy && <Spinner />} {confirmText}
          </button>
          <button className="btn-ghost flex-1" onClick={onCancel} disabled={busy}>
            {cancelText}
          </button>
        </>
      }
    >
      <div className="leading-relaxed">{message}</div>
    </Modal>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone = 'default',
  icon,
  big,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'default' | 'profit' | 'loss' | 'accent';
  icon?: ReactNode;
  big?: boolean;
}) {
  const color =
    tone === 'profit' ? 'text-profit' : tone === 'loss' ? 'text-loss' : tone === 'accent' ? 'text-gradient' : 'text-fg';
  return (
    <div className={`card shine animate-fade-up ${big ? 'col-span-2' : ''}`}>
      <div className="mb-1 flex items-center gap-2 text-sm font-bold text-muted">
        {icon}
        {label}
      </div>
      <div className={`num text-start font-extrabold ${big ? 'text-3xl' : 'text-xl'} ${color}`}>{value}</div>
      {sub && <div className="mt-1 text-sm text-muted">{sub}</div>}
    </div>
  );
}

/** الصافي ربح/خسارة بالأخضر/الأحمر */
export function NetValue({ value, className = '' }: { value: number; className?: string }) {
  return <span className={`num font-extrabold ${value >= 0 ? 'text-profit' : 'text-loss'} ${className}`}>{formatNet(value)}</span>;
}

export function NetLabel({ value }: { value: number }) {
  return <>{value >= 0 ? 'صافي الربح' : 'صافي الخسارة'}</>;
}
