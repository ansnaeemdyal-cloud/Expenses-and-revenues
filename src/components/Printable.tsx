import type { CSSProperties, ReactNode } from 'react';
import type { OverallReport, ShopReport } from '../types';
import { formatDate, formatDateTime } from '../lib/dates';
import { formatIQD, formatNet, formatNumber, formatQty } from '../lib/format';

/**
 * قوالب PDF: ألوان ثابتة على خلفية بيضاء (للطباعة)، تُرسم في المتصفح ثم تُحوَّل إلى PDF.
 */
const GOLD = '#a67c00';
const GREEN = '#047857';
const RED = '#b91c1c';

const s = {
  page: { width: 794, padding: 36, background: '#fff', color: '#1f1a10', fontFamily: 'Tajawal, sans-serif', direction: 'rtl', fontSize: 14 } as CSSProperties,
  header: { borderBottom: `3px solid ${GOLD}`, paddingBottom: 12, marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' } as CSSProperties,
  title: { fontSize: 24, fontWeight: 800, color: GOLD, margin: 0 } as CSSProperties,
  h2: { fontSize: 17, fontWeight: 800, margin: '20px 0 8px', color: '#3b2f10' } as CSSProperties,
  grid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 } as CSSProperties,
  box: { border: '1px solid #e6dcc0', borderRadius: 10, padding: '10px 12px', background: '#fffbef' } as CSSProperties,
  boxLabel: { fontSize: 12, color: '#7a6a45', marginBottom: 4 } as CSSProperties,
  boxValue: { fontSize: 17, fontWeight: 800, direction: 'ltr', textAlign: 'right' } as CSSProperties,
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 } as CSSProperties,
  th: { background: '#f5ecd2', padding: '7px 8px', textAlign: 'right', borderBottom: '1px solid #d9c99a', fontWeight: 800 } as CSSProperties,
  td: { padding: '6px 8px', borderBottom: '1px solid #eee5cc' } as CSSProperties,
  num: { direction: 'ltr', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as CSSProperties,
  footer: { marginTop: 24, fontSize: 11, color: '#998a66', textAlign: 'center' } as CSSProperties,
};

function Box({ label, value, color }: { label: string; value: ReactNode; color?: string }) {
  return (
    <div style={s.box}>
      <div style={s.boxLabel}>{label}</div>
      <div style={{ ...s.boxValue, color: color ?? '#1f1a10' }}>{value}</div>
    </div>
  );
}

function Header({ title, subtitle, period }: { title: string; subtitle?: string; period: string }) {
  return (
    <div style={s.header}>
      <div>
        <h1 style={s.title}>إجمالي حسابات المطاعم</h1>
        <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{title}</div>
        {subtitle && <div style={{ color: '#7a6a45' }}>{subtitle}</div>}
      </div>
      <div style={{ textAlign: 'left', color: '#7a6a45', fontSize: 13 }}>
        <div>الفترة</div>
        <div style={{ fontWeight: 800, color: '#1f1a10', direction: 'ltr' }}>{period}</div>
      </div>
    </div>
  );
}

function Footer() {
  return <div style={s.footer}>أُنشئ بتاريخ {formatDateTime(new Date().toISOString())} — إجمالي حسابات المطاعم</div>;
}

export function PrintableShopReport({ r }: { r: ShopReport }) {
  const netColor = r.net >= 0 ? GREEN : RED;
  const activeDays = r.daily.filter((d) => d.revenue || d.expenses);
  return (
    <div style={s.page}>
      <Header title={`تقرير ${r.shop.name}`} period={`${formatDate(r.from)} — ${formatDate(r.to)}`} />

      <div style={{ ...s.box, background: r.net >= 0 ? '#ecfdf5' : '#fef2f2', borderColor: netColor, marginBottom: 12 }}>
        <div style={s.boxLabel}>{r.net >= 0 ? 'صافي الربح' : 'صافي الخسارة'}</div>
        <div style={{ ...s.boxValue, fontSize: 26, color: netColor }}>{formatNet(r.net)}</div>
      </div>

      <div style={s.grid}>
        <Box label="إجمالي الإيرادات" value={formatIQD(r.revenue.total)} color={GOLD} />
        <Box label="إجمالي المصاريف" value={formatIQD(r.expenses.total)} color={RED} />
        <Box label="أيام مسجلة" value={formatNumber(r.revenue.days)} />
        <Box label="نقد" value={formatIQD(r.revenue.cash)} />
        <Box label="توصيل" value={formatIQD(r.revenue.delivery)} />
        <Box label="آجل" value={formatIQD(r.revenue.credit)} />
        <Box label="مصاريف سريعة" value={formatIQD(r.expenses.quick)} />
        <Box label="مشتريات" value={formatIQD(r.expenses.purchase)} />
        <Box label="منها مشتركة" value={formatIQD(r.expenses.shared)} />
      </div>

      {r.top_expenses.length > 0 && (
        <>
          <h2 style={s.h2}>أعلى بنود الصرف</h2>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>البند</th>
                <th style={s.th}>النوع</th>
                <th style={s.th}>العدد</th>
                <th style={s.th}>المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {r.top_expenses.map((e, i) => (
                <tr key={i}>
                  <td style={s.td}>{e.name}</td>
                  <td style={s.td}>{e.kind === 'quick' ? 'سريع' : 'مشتريات'}</td>
                  <td style={{ ...s.td, ...s.num }}>{e.count}</td>
                  <td style={{ ...s.td, ...s.num }}>{formatIQD(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {activeDays.length > 0 && (
        <>
          <h2 style={s.h2}>الحركة اليومية</h2>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>التاريخ</th>
                <th style={s.th}>الإيرادات</th>
                <th style={s.th}>المصاريف</th>
                <th style={s.th}>الصافي</th>
              </tr>
            </thead>
            <tbody>
              {activeDays.map((d) => (
                <tr key={d.d}>
                  <td style={{ ...s.td, ...s.num }}>{formatDate(d.d)}</td>
                  <td style={{ ...s.td, ...s.num }}>{formatNumber(d.revenue)}</td>
                  <td style={{ ...s.td, ...s.num }}>{formatNumber(d.expenses)}</td>
                  <td style={{ ...s.td, ...s.num, color: d.net >= 0 ? GREEN : RED, fontWeight: 700 }}>{formatNet(d.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {r.categories.length > 0 && (
        <>
          <h2 style={s.h2}>المبيعات حسب القسم</h2>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>القسم</th>
                <th style={s.th}>الكمية</th>
                <th style={s.th}>المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {r.categories.map((c) => (
                <tr key={c.category}>
                  <td style={s.td}>{c.category}</td>
                  <td style={{ ...s.td, ...s.num }}>{formatQty(c.qty)}</td>
                  <td style={{ ...s.td, ...s.num }}>{formatIQD(c.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {r.items.length > 0 && (
        <>
          <h2 style={s.h2}>أكثر المواد مبيعاً</h2>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>المادة</th>
                <th style={s.th}>القسم</th>
                <th style={s.th}>الكمية</th>
                <th style={s.th}>المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {r.items.slice(0, 40).map((i, k) => (
                <tr key={k}>
                  <td style={s.td}>{i.item}</td>
                  <td style={s.td}>{i.category}</td>
                  <td style={{ ...s.td, ...s.num }}>{formatQty(i.qty)}</td>
                  <td style={{ ...s.td, ...s.num }}>{formatIQD(i.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <Footer />
    </div>
  );
}

export function PrintableOverallReport({ r }: { r: OverallReport }) {
  const netColor = r.totals.net >= 0 ? GREEN : RED;
  return (
    <div style={s.page}>
      <Header title="التقرير الإجمالي لكل المحلات" period={`${formatDate(r.from)} — ${formatDate(r.to)}`} />

      <div style={{ ...s.box, background: r.totals.net >= 0 ? '#ecfdf5' : '#fef2f2', borderColor: netColor, marginBottom: 12 }}>
        <div style={s.boxLabel}>{r.totals.net >= 0 ? 'الخلاصة النهائية: ربح' : 'الخلاصة النهائية: خسارة'}</div>
        <div style={{ ...s.boxValue, fontSize: 28, color: netColor }}>{formatNet(r.totals.net)}</div>
      </div>
      <div style={s.grid}>
        <Box label="مجموع الإيرادات" value={formatIQD(r.totals.revenue)} color={GOLD} />
        <Box label="مجموع المصاريف" value={formatIQD(r.totals.expenses)} color={RED} />
        <Box label="عدد المحلات" value={formatNumber(r.totals.shops)} />
        <Box label="نقد" value={formatIQD(r.totals.cash)} />
        <Box label="توصيل" value={formatIQD(r.totals.delivery)} />
        <Box label="آجل" value={formatIQD(r.totals.credit)} />
      </div>

      <h2 style={s.h2}>مقارنة المحلات (من الأكثر ربحاً إلى الأكثر خسارة)</h2>
      <table style={s.table}>
        <thead>
          <tr>
            <th style={s.th}>#</th>
            <th style={s.th}>المحل</th>
            <th style={s.th}>الإيرادات</th>
            <th style={s.th}>المصاريف</th>
            <th style={s.th}>الصافي</th>
          </tr>
        </thead>
        <tbody>
          {r.shops.map((sh, i) => (
            <tr key={sh.shop_id}>
              <td style={{ ...s.td, ...s.num }}>{i + 1}</td>
              <td style={{ ...s.td, fontWeight: 700 }}>{sh.shop_name}</td>
              <td style={{ ...s.td, ...s.num }}>{formatNumber(sh.revenue)}</td>
              <td style={{ ...s.td, ...s.num }}>{formatNumber(sh.expenses)}</td>
              <td style={{ ...s.td, ...s.num, color: sh.net >= 0 ? GREEN : RED, fontWeight: 800 }}>{formatNet(sh.net)}</td>
            </tr>
          ))}
          <tr>
            <td style={{ ...s.td, fontWeight: 800 }} colSpan={2}>
              المجموع
            </td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800 }}>{formatNumber(r.totals.revenue)}</td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800 }}>{formatNumber(r.totals.expenses)}</td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800, color: netColor }}>{formatNet(r.totals.net)}</td>
          </tr>
        </tbody>
      </table>
      <Footer />
    </div>
  );
}
