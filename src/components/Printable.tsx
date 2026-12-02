import type { CSSProperties, ReactNode } from 'react';
import type { OverallReport, ShopReport, SupplierBalance, SupplierStatement } from '../types';
import { statementDescription } from '../lib/export/excel';
import { BALANCE_EXPLANATION, balanceLabel } from './BalanceCard';
import { buildDailyRows } from '../lib/daily';
import type { DailyPoint } from '../types';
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
        <Box label="التطبيقات" value={formatIQD(r.revenue.delivery)} />
        <Box label="المبيعات" value={formatIQD(r.revenue.sales ?? r.revenue.total)} />
        {r.revenue.extra_income > 0 && <Box label="زيادة (وارد)" value={formatIQD(r.revenue.extra_income)} color={GREEN} />}
        {r.revenue.surplus > 0 && <Box label="زيادة في الصندوق" value={formatIQD(r.revenue.surplus)} color={GREEN} />}
        {r.revenue.credit > 0 && <Box label="آجل (قديم)" value={formatIQD(r.revenue.credit)} />}
        {r.expenses.wages > 0 && <Box label="أجور العمال" value={formatIQD(r.expenses.wages)} color={RED} />}
        {r.expenses.day_expenses > 0 && <Box label="مصاريف اليوم" value={formatIQD(r.expenses.day_expenses)} color={RED} />}
        {r.expenses.shortage > 0 && <Box label="نقص في الصندوق" value={formatIQD(r.expenses.shortage)} color={RED} />}
        {r.expenses.deficit > 0 && <Box label="نقص (عجز)" value={formatIQD(r.expenses.deficit)} color={RED} />}
        {(r.apps ?? []).map((a) => (
          <Box key={a.name} label={`تطبيق: ${a.name}`} value={formatIQD(a.amount)} />
        ))}
        <Box label="مصاريف سريعة" value={formatIQD(r.expenses.quick)} />
        <Box label="مشتريات" value={formatIQD(r.expenses.purchase)} />
        <Box label="منها مشتركة" value={formatIQD(r.expenses.shared)} />
        <Box label="مشتريات آجلة في الفترة" value={formatIQD(r.expenses.credit ?? 0)} />
        <Box label="تسديدات للموردين (ليست مصروفاً)" value={formatIQD(r.supplier_payments ?? 0)} />
        <Box label="المتبقي للموردين الآن" value={formatIQD(r.payables ?? 0)} color={r.payables ? RED : undefined} />
      </div>

      {r.balance && (
        <>
          <h2 style={s.h2}>الرصيد</h2>
          {r.balance.before_opening ? (
            <p>الفترة قبل تاريخ الرصيد الافتتاحي، لا يُحسب لها رصيد.</p>
          ) : (
            <table style={s.table}>
              <tbody>
                {[
                  [`الرصيد الافتتاحي ${r.balance.opening_date ? `(${formatDate(r.balance.opening_date)})` : '(من البداية)'} — مدين ${formatNumber(r.balance.opening_debit)} / دائن ${formatNumber(r.balance.opening_credit)}`, r.balance.opening_net],
                  ['الحركة قبل بداية الفترة', r.balance.carried_net],
                  ['صافي الفترة', r.balance.period_net],
                  ['الرصيد الختامي', r.balance.closing ?? 0],
                ].map(([label, v], i) => (
                  <tr key={i}>
                    <td style={{ ...s.td, fontWeight: i === 3 ? 800 : 400 }}>{label}</td>
                    <td style={{ ...s.td, ...s.num, fontWeight: 800, color: (v as number) > 0 ? GREEN : (v as number) < 0 ? RED : undefined }}>
                      {formatNet(v as number)}
                    </td>
                    <td style={{ ...s.td, color: '#7a6a45', fontSize: 12 }}>{balanceLabel(v as number)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p style={{ fontSize: 11, color: '#7a6a45', marginTop: 6, lineHeight: 1.7 }}>{BALANCE_EXPLANATION}</p>
        </>
      )}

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

      <PrintDaily daily={r.daily} title={`الحركة اليومية — ${r.shop.name}`} />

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
        <Box label="التطبيقات" value={formatIQD(r.totals.delivery)} />
        {r.totals.credit > 0 && <Box label="آجل (قديم)" value={formatIQD(r.totals.credit)} />}
        <Box label="مجموع الذمم للموردين" value={formatIQD(r.totals.payables ?? 0)} color={r.totals.payables ? RED : undefined} />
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
            <th style={s.th}>الذمم</th>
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
              <td style={{ ...s.td, ...s.num }}>{formatNumber(sh.payables ?? 0)}</td>
            </tr>
          ))}
          <tr>
            <td style={{ ...s.td, fontWeight: 800 }} colSpan={2}>
              المجموع
            </td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800 }}>{formatNumber(r.totals.revenue)}</td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800 }}>{formatNumber(r.totals.expenses)}</td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800, color: netColor }}>{formatNet(r.totals.net)}</td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800 }}>{formatNumber(r.totals.payables ?? 0)}</td>
          </tr>
        </tbody>
      </table>

      <PrintDaily daily={r.daily} title="الحركة اليومية — مجموع كل المحلات" />
      {(r.daily_by_shop ?? []).map((sh) => (
        <PrintDaily key={sh.shop_id} daily={sh.daily} title={`الحركة اليومية — ${sh.shop_name}`} />
      ))}
      <Footer />
    </div>
  );
}

/** جدول يومي للطباعة: اليوم، الإيرادات، المصاريف، الصافي، ثم الناتج */
function PrintDaily({ daily, title }: { daily: DailyPoint[]; title: string }) {
  if (!daily.length) return null;
  const { rows, totals, hiddenEmpty } = buildDailyRows(daily);
  const muted = { color: '#a89a78' };
  return (
    <div style={{ breakInside: 'avoid' }}>
      <h2 style={s.h2}>{title}</h2>
      <table style={s.table}>
        <thead>
          <tr>
            <th style={s.th}>اليوم</th>
            <th style={s.th}>التاريخ</th>
            <th style={s.th}>الإيرادات</th>
            <th style={s.th}>المصاريف</th>
            <th style={s.th}>الصافي</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.d} style={d.empty ? muted : undefined}>
              <td style={{ ...s.td, fontWeight: 700 }}>{d.dayName}</td>
              <td style={{ ...s.td, ...s.num }}>{formatDate(d.d)}</td>
              <td style={{ ...s.td, ...s.num }}>{d.empty ? '—' : formatNumber(d.revenue)}</td>
              <td style={{ ...s.td, ...s.num }}>{d.empty ? '—' : formatNumber(d.expenses)}</td>
              <td style={{ ...s.td, ...s.num, fontWeight: 700, color: d.empty ? undefined : d.net >= 0 ? GREEN : RED }}>
                {d.empty ? '—' : formatNet(d.net)}
              </td>
            </tr>
          ))}
          <tr style={{ background: '#f5ecd2' }}>
            <td style={{ ...s.td, fontWeight: 800 }} colSpan={2}>
              الناتج
            </td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800 }}>{formatNumber(totals.revenue)}</td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800 }}>{formatNumber(totals.expenses)}</td>
            <td style={{ ...s.td, ...s.num, fontWeight: 800, color: totals.net >= 0 ? GREEN : RED }}>{formatNet(totals.net)}</td>
          </tr>
        </tbody>
      </table>
      {hiddenEmpty > 0 && <p style={{ fontSize: 11, color: '#7a6a45' }}>أُخفيت {hiddenEmpty} يوماً بلا حركة.</p>}
    </div>
  );
}

export function PrintableSuppliers({ shopName, rows }: { shopName: string; rows: SupplierBalance[] }) {
  const total = rows.reduce((a, r) => a + r.balance, 0);
  return (
    <div style={s.page}>
      <Header title="الموردون والذمم" subtitle={shopName} period={formatDate(new Date().toISOString().slice(0, 10))} />
      <div style={{ ...s.box, marginBottom: 12, borderColor: RED, background: '#fef2f2' }}>
        <div style={s.boxLabel}>مجموع المتبقي للموردين</div>
        <div style={{ ...s.boxValue, fontSize: 24, color: RED }}>{formatIQD(total)}</div>
      </div>
      <table style={s.table}>
        <thead>
          <tr>
            <th style={s.th}>المورد</th>
            <th style={s.th}>المشتريات الآجلة</th>
            <th style={s.th}>التسديدات</th>
            <th style={s.th}>المتبقي</th>
            <th style={s.th}>آخر حركة</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.supplier_id}>
              <td style={{ ...s.td, fontWeight: 700 }}>{r.name}</td>
              <td style={{ ...s.td, ...s.num }}>{formatNumber(r.purchases)}</td>
              <td style={{ ...s.td, ...s.num }}>{formatNumber(r.payments)}</td>
              <td style={{ ...s.td, ...s.num, fontWeight: 800, color: r.balance > 0 ? RED : undefined }}>{formatNumber(r.balance)}</td>
              <td style={{ ...s.td, ...s.num }}>{r.last_date ? formatDate(r.last_date) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Footer />
    </div>
  );
}

export function PrintableStatement({ st }: { st: SupplierStatement }) {
  let running = 0;
  return (
    <div style={s.page}>
      <Header title={`كشف حساب: ${st.supplier.name}`} subtitle={st.supplier.shop_name} period={formatDate(new Date().toISOString().slice(0, 10))} />
      <div style={s.grid}>
        <Box label="المشتريات الآجلة (مدين)" value={formatIQD(st.purchases)} />
        <Box label="التسديدات (دائن)" value={formatIQD(st.payments)} color={GREEN} />
        <Box label="المتبقي في الذمة" value={formatIQD(st.balance)} color={st.balance > 0 ? RED : undefined} />
      </div>
      <h2 style={s.h2}>الحركات</h2>
      <table style={s.table}>
        <thead>
          <tr>
            <th style={s.th}>التاريخ</th>
            <th style={s.th}>البيان</th>
            <th style={s.th}>مدين</th>
            <th style={s.th}>دائن</th>
            <th style={s.th}>الرصيد</th>
          </tr>
        </thead>
        <tbody>
          {st.rows.map((r) => {
            running += r.debit - r.credit;
            return (
              <tr key={r.type + r.id}>
                <td style={{ ...s.td, ...s.num }}>{formatDate(r.d)}</td>
                <td style={s.td}>
                  {statementDescription(r)}
                  {r.note && <div style={{ fontSize: 11, color: '#7a6a45' }}>{r.note}</div>}
                </td>
                <td style={{ ...s.td, ...s.num }}>{r.debit ? formatNumber(r.debit) : ''}</td>
                <td style={{ ...s.td, ...s.num, color: GREEN }}>{r.credit ? formatNumber(r.credit) : ''}</td>
                <td style={{ ...s.td, ...s.num, fontWeight: 700 }}>{formatNumber(running)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Footer />
    </div>
  );
}
