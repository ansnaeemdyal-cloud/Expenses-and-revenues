import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  differenceInCalendarDays,
} from 'date-fns';
import { ar } from 'date-fns/locale';

export type PeriodKind = 'day' | 'week' | 'month' | 'custom';

export interface Period {
  kind: PeriodKind;
  from: string; // yyyy-MM-dd
  to: string;
}

// الأسبوع من السبت إلى الجمعة
const WEEK = { weekStartsOn: 6 as const };

export function toISODate(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function makePeriod(kind: PeriodKind, anchor: Date = new Date()): Period {
  switch (kind) {
    case 'day':
      return { kind, from: toISODate(anchor), to: toISODate(anchor) };
    case 'week':
      return { kind, from: toISODate(startOfWeek(anchor, WEEK)), to: toISODate(endOfWeek(anchor, WEEK)) };
    case 'month':
      return { kind, from: toISODate(startOfMonth(anchor)), to: toISODate(endOfMonth(anchor)) };
    case 'custom':
      return { kind, from: toISODate(startOfMonth(anchor)), to: toISODate(anchor) };
  }
}

/** التنقل للفترة السابقة/التالية */
export function shiftPeriod(p: Period, dir: 1 | -1): Period {
  const from = parseISO(p.from);
  switch (p.kind) {
    case 'day':
      return makePeriod('day', addDays(from, dir));
    case 'week':
      return makePeriod('week', addWeeks(from, dir));
    case 'month':
      return makePeriod('month', addMonths(from, dir));
    case 'custom': {
      const len = differenceInCalendarDays(parseISO(p.to), from) + 1;
      return {
        kind: 'custom',
        from: toISODate(addDays(from, dir * len)),
        to: toISODate(addDays(parseISO(p.to), dir * len)),
      };
    }
  }
}

export function formatDate(iso: string): string {
  return format(parseISO(iso), 'yyyy/MM/dd');
}

export function formatDateLong(iso: string): string {
  return format(parseISO(iso), 'EEEE d MMMM yyyy', { locale: ar });
}

export function formatDayShort(iso: string): string {
  return format(parseISO(iso), 'd/M');
}

export function formatDateTime(iso: string): string {
  return format(new Date(iso), 'yyyy/MM/dd HH:mm');
}

export function periodLabel(p: Period): string {
  const from = parseISO(p.from);
  switch (p.kind) {
    case 'day':
      return formatDateLong(p.from);
    case 'week':
      return `أسبوع ${format(from, 'd MMM', { locale: ar })} — ${format(parseISO(p.to), 'd MMM yyyy', { locale: ar })}`;
    case 'month':
      return format(from, 'MMMM yyyy', { locale: ar });
    case 'custom':
      return `${formatDate(p.from)} — ${formatDate(p.to)}`;
  }
}

export const PERIOD_KIND_LABELS: Record<PeriodKind, string> = {
  day: 'يومي',
  week: 'أسبوعي',
  month: 'شهري',
  custom: 'من — إلى',
};

/** "السبت" */
export function formatDayName(iso: string): string {
  return format(parseISO(iso), 'EEEE', { locale: ar });
}
