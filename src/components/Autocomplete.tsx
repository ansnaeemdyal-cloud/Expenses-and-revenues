import { useId, useMemo, useRef, useState } from 'react';

/**
 * حقل نص مع اقتراحات (إكمال تلقائي) — يعمل جيداً على الجوال، بدون datalist.
 */
export function Autocomplete({
  value,
  onChange,
  onPick,
  suggestions,
  placeholder,
  invalid,
  id,
  maxLength = 150,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick?: (v: string) => void;
  suggestions: string[];
  placeholder?: string;
  invalid?: boolean;
  id?: string;
  maxLength?: number;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const blurTimer = useRef<number | null>(null);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    const uniq = [...new Set(suggestions.filter(Boolean))];
    const list = q ? uniq.filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q) : uniq;
    // الأقرب: ما يبدأ بالنص أولاً
    return list.sort((a, b) => Number(!a.toLowerCase().startsWith(q)) - Number(!b.toLowerCase().startsWith(q))).slice(0, 8);
  }, [value, suggestions]);

  const pick = (s: string) => {
    onChange(s);
    onPick?.(s);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="relative">
      <input
        id={id}
        className={`input ${invalid ? 'input-error' : ''}`}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && filtered.length > 0}
        aria-controls={listId}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(e) => {
          if (!open || filtered.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, filtered.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault();
            pick(filtered[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open && filtered.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="glass-strong absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-2xl p-1 animate-scale-in"
          style={{ background: 'rgb(var(--bg) / 0.95)' }}
        >
          {filtered.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                className={`w-full rounded-xl px-3 py-2.5 text-start transition-colors hover:bg-accent/15 ${
                  i === active ? 'bg-accent/20' : ''
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
