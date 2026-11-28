import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Line,
  ComposedChart,
} from 'recharts';
import { useSettings } from '../contexts/SettingsContext';
import { formatDayShort } from '../lib/dates';
import { formatIQD, formatNumber } from '../lib/format';
import type { DailyPoint } from '../types';

function cssRgb(name: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `rgb(${v.split(/\s+/).join(',')})` : '#999';
}

export function useThemeColors() {
  const { settings } = useSettings();
  return useMemo(
    () => ({
      accent: cssRgb('--accent'),
      accent2: cssRgb('--accent2'),
      profit: cssRgb('--profit'),
      loss: cssRgb('--loss'),
      fg: cssRgb('--fg'),
      muted: cssRgb('--muted'),
      bg: cssRgb('--bg'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.theme],
  );
}

const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1)}M`;
  if (a >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
};

function useTooltipStyle() {
  const c = useThemeColors();
  return {
    contentStyle: {
      background: c.bg.replace('rgb', 'rgba').replace(')', ',0.95)'),
      border: `1px solid ${c.accent}`,
      borderRadius: 14,
      color: c.fg,
      fontFamily: 'Tajawal, sans-serif',
    },
    labelStyle: { color: c.muted },
  };
}

/** رسم يومي: أعمدة الإيرادات والمصاريف + خط الصافي */
export function DailyChart({ data }: { data: DailyPoint[] }) {
  const c = useThemeColors();
  const tip = useTooltipStyle();
  if (!data.length) return null;
  return (
    <div className="h-72 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={c.muted} strokeOpacity={0.2} vertical={false} />
          <XAxis dataKey="d" tickFormatter={formatDayShort} tick={{ fill: c.muted, fontSize: 11 }} minTickGap={12} />
          <YAxis tickFormatter={compact} tick={{ fill: c.muted, fontSize: 11 }} width={44} />
          <Tooltip
            {...tip}
            labelFormatter={(l) => String(l)}
            formatter={(v: number, name: string) => [formatIQD(v), name]}
          />
          <Legend wrapperStyle={{ fontFamily: 'Tajawal', fontSize: 13 }} />
          <Bar dataKey="revenue" name="الإيرادات" fill={c.accent} radius={[6, 6, 0, 0]} maxBarSize={28} />
          <Bar dataKey="expenses" name="المصاريف" fill={c.loss} fillOpacity={0.75} radius={[6, 6, 0, 0]} maxBarSize={28} />
          <Line type="monotone" dataKey="net" name="الصافي" stroke={c.profit} strokeWidth={2.5} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** دائرة توزيع (أقسام المبيعات أو أنواع المصاريف) */
export function DonutChart({ data }: { data: { name: string; value: number }[] }) {
  const c = useThemeColors();
  const tip = useTooltipStyle();
  const palette = [c.accent, c.accent2, c.profit, '#60a5fa', '#f472b6', '#facc15', '#a78bfa', '#fb923c', '#2dd4bf', c.muted];
  const top = data.filter((d) => d.value > 0).slice(0, 9);
  const rest = data.slice(9).reduce((s, d) => s + d.value, 0);
  const rows = rest > 0 ? [...top, { name: 'أخرى', value: rest }] : top;
  if (!rows.length) return null;
  return (
    <div className="h-72 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={rows} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="none">
            {rows.map((_, i) => (
              <Cell key={i} fill={palette[i % palette.length]} />
            ))}
          </Pie>
          <Tooltip {...tip} formatter={(v: number, n: string) => [formatIQD(v), n]} />
          <Legend wrapperStyle={{ fontFamily: 'Tajawal', fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

/** مقارنة المحلات: إيرادات / مصاريف / صافي */
export function ShopsCompareChart({ data }: { data: { name: string; revenue: number; expenses: number; net: number }[] }) {
  const c = useThemeColors();
  const tip = useTooltipStyle();
  if (!data.length) return null;
  return (
    <div className="h-80 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={c.muted} strokeOpacity={0.2} vertical={false} />
          <XAxis dataKey="name" tick={{ fill: c.muted, fontSize: 11 }} interval={0} />
          <YAxis tickFormatter={compact} tick={{ fill: c.muted, fontSize: 11 }} width={44} />
          <Tooltip {...tip} formatter={(v: number, n: string) => [formatIQD(v), n]} />
          <Legend wrapperStyle={{ fontFamily: 'Tajawal', fontSize: 13 }} />
          <Bar dataKey="revenue" name="الإيرادات" fill={c.accent} radius={[6, 6, 0, 0]} />
          <Bar dataKey="expenses" name="المصاريف" fill={c.loss} fillOpacity={0.75} radius={[6, 6, 0, 0]} />
          <Bar dataKey="net" name="الصافي" fill={c.profit} radius={[6, 6, 0, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.net >= 0 ? c.profit : c.loss} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** شريط أفقي بسيط للنسب (أعلى بنود الصرف مثلاً) */
export function BarList({ rows }: { rows: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r, i) => (
        <li key={i}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-bold">
              {r.label}
              {r.sub && <span className="ms-2 text-xs font-normal text-muted">{r.sub}</span>}
            </span>
            <span className="num shrink-0 text-muted">{formatNumber(r.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-fg/10">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${(r.value / max) * 100}%`,
                background: 'linear-gradient(90deg, rgb(var(--accent)), rgb(var(--accent2)))',
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
