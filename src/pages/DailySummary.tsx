import React, { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { ControlService } from '../services/api';
import { useCurrency } from '../context/CurrencyContext';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { DailySummaryData, DayClose } from '../types/controls';
import { localYmd } from '../utils/localDate';
import { printReport } from '../utils/reportPrint';
import { Empty, ErrorBox, PageHead, Pill, clock, errorText, field, hoursText, plain, qtyText } from '../components/controls/ui';

const STOCK_HEAD = ['Item', 'Morning', 'Added', 'Sold', 'Sent out / returned', 'Should be', 'Counted', 'Difference'];
const added = (i: DayClose['items'][0]) => i.addedQty + i.transferInQty;
const signed = (n: number) => (Math.abs(n) < 0.0005 ? '0' : `${n > 0 ? '+' : ''}${qtyText(n)}`);
const stockRow = (i: DayClose['items'][0]) => [
  i.productName, qtyText(i.openingQty), qtyText(added(i)), `${qtyText(i.soldQty)}${i.freeQty ? ` + ${qtyText(i.freeQty)} free` : ''}`,
  qtyText(i.transferOutQty + i.returnedQty), qtyText(i.expectedQty), qtyText(i.countedQty), signed(i.difference)
];

/** One page per day: what was sold, what was counted, who worked and what is still open. */
export const DailySummary: React.FC<{ isActive?: boolean; onOpenProblems: () => void }> = ({ isActive, onOpenProblems }) => {
  const { formatMoney } = useCurrency();
  const [date, setDate] = useState(() => localYmd());
  const [data, setData] = useState<DailySummaryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => ControlService.daily(date).then(d => { setData(d); setError(null); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, [date]);
  useLiveRefresh(load, { isActive });

  const cashRows = (c: DayClose): [string, string][] => [
    ['Bills', `${c.bills}`], ['Total sales', formatMoney(c.totalSales)], ['On credit', formatMoney(c.creditSales)], ['By cheque', formatMoney(c.chequeSales)],
    ['Morning cash', formatMoney(c.openingCash)], ['Cash sales', formatMoney(c.cashSales)], ['Old debts paid in cash', formatMoney(c.cashCollections)], ['Expenses', formatMoney(-c.cashExpenses)],
    ['Cash there should be', formatMoney(c.expectedCash)], ['Cash counted', formatMoney(c.countedCash)], ['Cash difference', formatMoney(c.cashDifference)], ['Handed over', formatMoney(c.cashHandover)], ['Left in the drawer', formatMoney(c.cashLeft)]
  ];
  const print = () => data && printReport({
    title: 'Daily Summary', subtitle: `Date: ${new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { dateStyle: 'full' })}`, jobName: `daily-summary-${date}`, orientation: 'landscape',
    summary: [
      { label: 'Total sales', value: formatMoney(data.closes.reduce((a, c) => a + c.totalSales, 0)) }, { label: 'Cash handed over', value: formatMoney(data.closes.reduce((a, c) => a + c.cashHandover, 0)) },
      { label: 'Cash difference', value: formatMoney(data.closes.reduce((a, c) => a + c.cashDifference, 0)) }, { label: 'Problems', value: String(data.problems.length) }
    ],
    tables: [
      ...data.closes.flatMap(c => [
        { title: `${c.lorryName}: cash (${c.closeNumber}, closed by ${c.closedByName} at ${clock(c.closedAt)})`, columns: [{ label: 'Cash and sales' }, { label: 'Amount', align: 'right' as const }], rows: cashRows(c) },
        { title: `${c.lorryName}: stock`, columns: STOCK_HEAD.map((label, i) => ({ label, align: i ? 'right' as const : 'left' as const })), rows: c.items.map(stockRow) }
      ]),
      { title: 'Problems', columns: [{ label: 'Place' }, { label: 'Problem' }, { label: 'Reason given' }, { label: 'State' }], rows: data.problems.map(p => [p.place, p.kind === 'STOCK' ? `${p.productName}: ${signed(p.quantity)} ${p.unit || ''}` : p.kind === 'CASH' ? `Cash ${formatMoney(p.amount)}` : p.title, p.staffReason, p.status === 'OPEN' ? 'Open' : `Decided: ${p.managerNote || ''}`]), emptyText: 'No problems.' },
      { title: 'Who worked', columns: [{ label: 'Name' }, { label: 'Place' }, { label: 'Start' }, { label: 'End' }, { label: 'Hours', align: 'right' as const }], rows: data.shifts.map(s => [s.userName, s.lorryName || 'Factory', clock(s.startedAt), s.endedAt ? clock(s.endedAt) : 'Still working', s.endedAt ? hoursText(s.minutes) : '']), emptyText: 'No shifts.' }
    ]
  });
  const open = data?.problems.filter(p => p.status === 'OPEN').length || 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-6xl">
      <PageHead title="Daily Summary" text="Sales, cash, stock counts and working hours of one day.">
        <input type="date" aria-label="Date" value={date} max={localYmd()} onChange={e => e.target.value && setDate(e.target.value)} className={`${field} w-44`} />
        <button type="button" onClick={print} disabled={!data} className={plain}><Printer className="w-4 h-4" /> Print</button>
      </PageHead>
      <ErrorBox text={error} />
      {open > 0 && <button type="button" onClick={onOpenProblems} className="w-full text-left p-4 bg-rose-50 border border-rose-200 rounded-2xl text-sm font-bold text-rose-900 cursor-pointer">{open} problem(s) of this day still need a decision. Open the list</button>}
      {data?.notClosed.map(n => <p key={n.lorryId} className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-sm text-amber-900"><b>{n.lorryName}</b> is not closed yet. So far: {n.bills} bill(s), {formatMoney(n.totalSales)}.</p>)}
      {data && !data.closes.length && !data.notClosed.length && <Empty title="No outlet was closed on this day" text="The summary appears after a cashier closes the day." />}
      {data?.closes.map(c => (
        <section key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="text-lg font-bold text-slate-900">{c.lorryName}</h2><p className="text-sm text-slate-500">{c.closeNumber} · closed by {c.closedByName} at {clock(c.closedAt)}</p></div>
            <Pill tone={Math.abs(c.cashDifference) < 0.01 && c.items.every(i => Math.abs(i.difference) < 0.0005) ? 'green' : 'red'}>{Math.abs(c.cashDifference) < 0.01 && c.items.every(i => Math.abs(i.difference) < 0.0005) ? 'Everything matched' : 'Did not match'}</Pill>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-3">
            {cashRows(c).map(([k, v]) => <div key={k}><dt className="text-sm text-slate-500">{k}</dt><dd className={`text-base font-bold ${k === 'Cash difference' && Math.abs(c.cashDifference) >= 0.01 ? 'text-rose-700' : 'text-slate-900'}`}>{v}</dd></div>)}
          </dl>
          {c.items.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead><tr className="text-slate-500 border-b border-slate-200">{STOCK_HEAD.map((h, i) => <th key={h} className={`py-2 px-2 font-semibold ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {c.items.map(i => <tr key={i.id}>{stockRow(i).map((v, k) => <td key={k} className={`py-2 px-2 ${k ? 'text-right tabular-nums' : 'font-semibold text-slate-900'} ${k === 7 && Math.abs(i.difference) > 0.0005 ? 'font-bold text-rose-700' : 'text-slate-700'}`}>{v}</td>)}</tr>)}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      {data && data.shifts.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900 mb-2">Who worked</h2>
          <ul className="divide-y divide-slate-100">{data.shifts.map(s => <li key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-sm"><span><b className="text-slate-900">{s.userName}</b> <span className="text-slate-500">· {s.lorryName || 'Factory'}</span></span><span className="text-slate-700 text-right">{clock(s.startedAt)} – {s.endedAt ? `${clock(s.endedAt)} (${hoursText(s.minutes)})` : 'still working'}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
};
