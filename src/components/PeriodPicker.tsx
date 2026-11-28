import { ChevronRight, ChevronLeft, CalendarDays } from 'lucide-react';
import { makePeriod, PERIOD_KIND_LABELS, periodLabel, shiftPeriod, type Period, type PeriodKind } from '../lib/dates';
import { Segmented } from './ui';

export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const kinds: PeriodKind[] = ['day', 'week', 'month', 'custom'];
  return (
    <div className="card space-y-3 !p-3">
      <Segmented
        value={value.kind}
        onChange={(k) => onChange(makePeriod(k))}
        options={kinds.map((k) => ({ value: k, label: PERIOD_KIND_LABELS[k] }))}
      />
      {value.kind === 'custom' ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="field-label">من</span>
            <input
              type="date"
              className="input"
              value={value.from}
              max={value.to}
              onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="field-label">إلى</span>
            <input
              type="date"
              className="input"
              value={value.to}
              min={value.from}
              onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
            />
          </label>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button className="btn-icon glass" onClick={() => onChange(shiftPeriod(value, -1))} aria-label="السابق">
            <ChevronRight className="icon" />
          </button>
          <div className="flex flex-1 items-center justify-center gap-2 text-center font-bold">
            <CalendarDays className="icon-sm text-accent" />
            <span>{periodLabel(value)}</span>
          </div>
          <button className="btn-icon glass" onClick={() => onChange(shiftPeriod(value, 1))} aria-label="التالي">
            <ChevronLeft className="icon" />
          </button>
        </div>
      )}
    </div>
  );
}
