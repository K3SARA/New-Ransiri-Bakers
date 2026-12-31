import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, AlertCircle, ChevronRight, Loader2, Printer, Store, ClipboardCheck } from 'lucide-react';
import { ReportService } from '../services/api';
import { LoadingDetailReport, SettlementSummary } from '../types';
import { useCurrency } from '../context/CurrencyContext';
import { formatQty } from '../utils/weightUnits';
import { printReport, PrintTable } from '../utils/reportPrint';

/**
 * Settlement Log: every lorry settlement, listed by the day it was settled, in plain words.
 * A card per settlement answers "was the cash right, was the stock right"; opening it shows the whole trip.
 */

const fmtDay = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '-';
const fmtTime = (d?: string | null) => (d ? new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const fmtDayTime = (d?: string | null) => (d ? `${fmtDay(d)}, ${fmtTime(d)}` : '-');
const q = (n: number) => formatQty(Math.round((n || 0) * 1000) / 1000);
const isZeroMoney = (n: number) => Math.abs(n || 0) < 0.01;

type Tone = 'good' | 'bad' | 'warn' | 'plain';
const toneCls: Record<Tone, string> = {
  good: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  bad: 'bg-rose-50 text-rose-700 ring-rose-200',
  warn: 'bg-amber-50 text-amber-800 ring-amber-200',
  plain: 'bg-slate-100 text-slate-700 ring-slate-200'
};

const Pill: React.FC<{ tone: Tone; children: React.ReactNode; big?: boolean }> = ({ tone, children, big }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-full ring-1 font-semibold whitespace-nowrap ${big ? 'px-3.5 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'} ${toneCls[tone]}`}>
    {tone === 'good' ? <CheckCircle2 className={big ? 'w-4 h-4' : 'w-3.5 h-3.5'} /> : tone === 'bad' ? <AlertCircle className={big ? 'w-4 h-4' : 'w-3.5 h-3.5'} /> : null}
    {children}
  </span>
);

const TypeBadge: React.FC<{ s: SettlementSummary }> = ({ s }) =>
  s.type === 'CASH_ONLY' ? <Pill tone="warn">Cash only · stock stayed at outlet</Pill> : <Pill tone="plain">Full settlement</Pill>;

export const SettlementLog: React.FC<{ from?: string; to?: string; periodLabel: string }> = ({ from, to, periodLabel }) => {
  const { formatMoney } = useCurrency();
  const [list, setList] = useState<SettlementSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lorryFilter, setLorryFilter] = useState('ALL');
  const [openId, setOpenId] = useState<string | null>(null);
  // Reads in a sentence: 'today', 'this week', or the dates of a custom range
  const when = /custom/i.test(periodLabel) ? `from ${fmtDay(from)} to ${fmtDay(to)}` : periodLabel.toLowerCase();

  const cashResult = (diff: number, big?: boolean) =>
    isZeroMoney(diff) ? <Pill tone="good" big={big}>Cash correct</Pill>
      : diff < 0 ? <Pill tone="bad" big={big}>Cash short {formatMoney(-diff)}</Pill>
      : <Pill tone="warn" big={big}>Cash extra {formatMoney(diff)}</Pill>;
  const stockResult = (s: SettlementSummary['stock'], big?: boolean) =>
    s.short > 0 ? <Pill tone="bad" big={big}>{q(s.short)} units missing</Pill>
      : s.extra > 0 ? <Pill tone="warn" big={big}>{q(s.extra)} units extra</Pill>
      : <Pill tone="good" big={big}>Stock correct</Pill>;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    ReportService.getSettlements(from, to)
      .then((rows) => { if (alive) setList(rows); })
      .catch(() => { if (alive) setError('Could not load the settlements. Check the connection and try again.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [from, to]);

  const lorries = useMemo(() => {
    const m = new Map<string, string>();
    list.forEach((s) => m.set(s.lorry.id, s.lorry.vehicleNumber));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [list]);
  const shown = lorryFilter === 'ALL' ? list : list.filter((s) => s.lorry.id === lorryFilter);
  const problems = shown.filter((s) => !isZeroMoney(s.money.difference) || s.stock.short > 0 || s.stock.extra > 0).length;

  if (openId) {
    return <SettlementDetail id={openId} onBack={() => setOpenId(null)} cashResult={cashResult} stockResult={stockResult} />;
  }

  const printList = () => {
    printReport({
      title: 'Settlement Log',
      subtitle: `Settled ${when}${lorryFilter !== 'ALL' ? ` • Outlet ${lorries.find((l) => l[0] === lorryFilter)?.[1]}` : ''}`,
      orientation: 'landscape',
      summary: [
        { label: 'Settlements', value: shown.length },
        { label: 'Total sales', value: formatMoney(shown.reduce((a, s) => a + s.money.sales, 0)) },
        { label: 'Cash handed over', value: formatMoney(shown.reduce((a, s) => a + s.money.handedOver, 0)) },
        { label: 'Need checking', value: problems }
      ],
      tables: [{
        columns: [
          { label: 'Settled' }, { label: 'Outlet' }, { label: 'Outlet Manager' }, { label: 'Type' },
          { label: 'Sales', align: 'right' }, { label: 'Cash to hand over', align: 'right' }, { label: 'Handed over', align: 'right' },
          { label: 'Cash result' }, { label: 'Stock result' }
        ],
        rows: shown.map((s) => [
          fmtDayTime(s.settledAt), s.lorry.vehicleNumber, [s.lorry.driverName, ...s.reps].filter(Boolean).join(' / '),
          s.type === 'CASH_ONLY' ? 'Cash only' : 'Full',
          formatMoney(s.money.sales), formatMoney(s.money.expectedCash), formatMoney(s.money.handedOver),
          isZeroMoney(s.money.difference) ? 'Correct' : s.money.difference < 0 ? `Short ${formatMoney(-s.money.difference)}` : `Extra ${formatMoney(s.money.difference)}`,
          s.stock.short > 0 ? `${q(s.stock.short)} missing` : s.stock.extra > 0 ? `${q(s.stock.extra)} extra` : 'Correct'
        ]),
        emptyText: 'No settlements in this period'
      }],
      jobName: `Settlement Log - ${periodLabel}`
    });
  };

  return (
    <div className="space-y-5">
      {/* Title */}
      <div className="bg-white rounded-3xl border border-slate-200/70 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Settlement Log</h2>
            <p className="text-sm text-slate-500 mt-0.5">Outlets settled {when}. Tap a settlement to see everything about that day.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {lorries.length > 1 && (
            <select
              value={lorryFilter}
              onChange={(e) => setLorryFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All outlets</option>
              {lorries.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
          <button
            onClick={printList}
            disabled={!shown.length}
            className="h-10 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200/70 p-12 flex items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading settlements...
        </div>
      ) : error ? (
        <div className="bg-white rounded-3xl border border-rose-200 p-8 text-center text-rose-700 font-medium">{error}</div>
      ) : (
        <>
          {/* Totals */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Tile label="Settlements" value={String(shown.length)} />
            <Tile label="Total sales" value={formatMoney(shown.reduce((a, s) => a + s.money.sales, 0))} />
            <Tile label="Cash handed over" value={formatMoney(shown.reduce((a, s) => a + s.money.handedOver, 0))} />
            <Tile
              label="Need checking"
              value={!shown.length ? '-' : problems ? String(problems) : 'None'}
              tone={!shown.length ? undefined : problems ? 'bad' : 'good'}
              hint={!shown.length ? undefined : problems ? 'Cash or stock did not match' : 'Cash and stock all matched'}
            />
          </div>

          {shown.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200/70 p-12 text-center">
              <Store className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="mt-3 text-base font-semibold text-slate-800">No outlets were settled {when}.</p>
              <p className="mt-1 text-sm text-slate-500">Settlements are listed by the day they were settled. Try another period.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {shown.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setOpenId(s.id)}
                  className="w-full text-left bg-white rounded-3xl border border-slate-200/70 p-5 sm:p-6 hover:border-blue-300 hover:shadow-md transition group"
                >
                  {/* Who and when */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-lg font-bold text-slate-900">{s.lorry.vehicleNumber}</span>
                        <TypeBadge s={s} />
                      </div>
                      <p className="text-sm text-slate-500 mt-1">
                        {[s.lorry.driverName && `Manager ${s.lorry.driverName}`, s.reps.length && `Cashier ${s.reps.join(', ')}`]
                          .filter(Boolean).join('  ·  ')}
                      </p>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <p className="text-sm font-semibold text-slate-800">Settled {fmtDayTime(s.settledAt)}</p>
                      <p className="text-xs text-slate-400 mt-0.5">Loaded {fmtDayTime(s.loadedAt)}</p>
                    </div>
                  </div>

                  {/* Money */}
                  <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-4">
                    <Figure label="Sales" value={formatMoney(s.money.sales)} />
                    <Figure label="Cash to hand over" value={formatMoney(s.money.expectedCash)} />
                    <Figure label="Cash handed over" value={formatMoney(s.money.handedOver)} strong />
                    <div>
                      <p className="text-xs font-medium text-slate-500">Result</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">{cashResult(s.money.difference)}</div>
                    </div>
                  </div>

                  {/* Stock */}
                  <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-sm text-slate-600">
                      <span className="font-medium text-slate-800">Stock:</span>{' '}
                      {q(s.stock.loaded + s.stock.carriedIn + s.stock.transferIn - s.stock.transferOut)} taken out · {q(s.stock.sold)} sold
                      {s.stock.free > 0 && <> · {q(s.stock.free)} given free</>}
                      {s.stock.returned > 0 && <> · {q(s.stock.returned)} came back</>}
                      {s.stock.stayedOnLorry > 0 && <> · {q(s.stock.stayedOnLorry)} stayed at outlet</>}
                    </p>
                    <div className="flex items-center gap-3">
                      {s.type === 'FULL' && stockResult(s.stock)}
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 group-hover:gap-2 transition-all">
                        Details <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const Tile: React.FC<{ label: string; value: string; tone?: 'good' | 'bad'; hint?: string }> = ({ label, value, tone, hint }) => (
  <div className="bg-white rounded-2xl border border-slate-200/70 p-4 sm:p-5">
    <p className="text-xs font-medium text-slate-500">{label}</p>
    <p className={`mt-1 text-xl sm:text-2xl font-bold tracking-tight ${tone === 'bad' ? 'text-rose-600' : tone === 'good' ? 'text-emerald-600' : 'text-slate-900'}`}>{value}</p>
    {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
  </div>
);

const Figure: React.FC<{ label: string; value: string; strong?: boolean }> = ({ label, value, strong }) => (
  <div>
    <p className="text-xs font-medium text-slate-500">{label}</p>
    <p className={`mt-1 text-base sm:text-lg tracking-tight ${strong ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>{value}</p>
  </div>
);

const Section: React.FC<{ title: string; note?: string; children: React.ReactNode; right?: React.ReactNode }> = ({ title, note, children, right }) => (
  <section className="bg-white rounded-3xl border border-slate-200/70 p-5 sm:p-7">
    <div className="flex items-start justify-between gap-3 mb-4">
      <div>
        <h3 className="text-base font-bold text-slate-900">{title}</h3>
        {note && <p className="text-sm text-slate-500 mt-0.5">{note}</p>}
      </div>
      {right}
    </div>
    {children}
  </section>
);

const th = 'py-2.5 px-3 text-xs font-medium text-slate-500 whitespace-nowrap';
// No colour here: the table body sets the default, so a cell's own colour (red for missing) always shows
const td = 'py-3 px-3 text-sm whitespace-nowrap';

const SettlementDetail: React.FC<{
  id: string;
  onBack: () => void;
  cashResult: (diff: number, big?: boolean) => React.ReactNode;
  stockResult: (s: SettlementSummary['stock'], big?: boolean) => React.ReactNode;
}> = ({ id, onBack, cashResult, stockResult }) => {
  const { formatMoney } = useCurrency();
  const [d, setD] = useState<LoadingDetailReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    window.scrollTo?.({ top: 0 });
    ReportService.getLoadingDetail(id).then(setD).catch(() => setError('Could not load this settlement. Try again.'));
  }, [id]);

  const back = (
    <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900">
      <ArrowLeft className="w-4 h-4" /> All settlements
    </button>
  );

  if (error) return <div className="space-y-4">{back}<div className="bg-white rounded-3xl border border-rose-200 p-8 text-center text-rose-700">{error}</div></div>;
  if (!d || !d.settlement) {
    return (
      <div className="space-y-4">
        {back}
        <div className="bg-white rounded-3xl border border-slate-200/70 p-12 flex items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading...
        </div>
      </div>
    );
  }

  const s = d.settlement;
  const takenOut = (i: LoadingDetailReport['items'][number]) =>
    (i.loadedQty || 0) + (i.loadedFreeQty || 0) + (i.carriedInQty || 0) + (i.transferInQty || 0) - (i.transferOutQty || 0);
  const showStayed = d.items.some((i) => (i.carriedOutQty || 0) > 0);
  const showReturned = d.items.some((i) => (i.returnedQty || 0) > 0);
  const showFree = d.items.some((i) => (i.freeQty || 0) > 0);
  const items = d.items.filter((i) => takenOut(i) > 0 || i.soldQty > 0);
  const missingText = (n: number) => (Math.abs(n) < 0.0005 ? '-' : n > 0 ? `${q(n)} missing` : `${q(-n)} extra`);

  const cashRows: Array<[string, number, string]> = [
    ['Cash paid on the bills', s.money.cashOnBills, '+'],
    ['Cash collected for old bills', s.money.cashDues, '+'],
    ['Outlet expenses', s.money.expenses, '−']
  ];

  const print = () => {
    const tables: PrintTable[] = [
      {
        title: 'Cash',
        columns: [{ label: '' }, { label: 'Amount', align: 'right' }],
        rows: [
          ...cashRows.map(([l, v, sign]) => [`${sign} ${l}`, formatMoney(v)]),
          ['= Outlet should hand over', formatMoney(s.money.expectedCash)],
          ['Outlet handed over', formatMoney(s.money.handedOver)],
          ['Result', isZeroMoney(s.money.difference) ? 'Correct' : s.money.difference < 0 ? `Short ${formatMoney(-s.money.difference)}` : `Extra ${formatMoney(s.money.difference)}`]
        ]
      },
      {
        title: 'Stock',
        columns: [
          { label: 'Product' }, { label: 'Taken out', align: 'right' }, { label: 'Sold', align: 'right' },
          ...(showFree ? [{ label: 'Given free', align: 'right' as const }] : []),
          ...(showReturned ? [{ label: 'Came back', align: 'right' as const }] : []),
          ...(showStayed ? [{ label: 'Stayed at outlet', align: 'right' as const }] : []),
          { label: 'Missing / extra', align: 'right' }
        ],
        rows: items.map((i) => [
          `${i.productName}${i.unit ? ` (${i.unit})` : ''}`, q(takenOut(i)), q(i.soldQty),
          ...(showFree ? [q(i.freeQty)] : []), ...(showReturned ? [q(i.returnedQty)] : []), ...(showStayed ? [q(i.carriedOutQty || 0)] : []),
          missingText(i.discrepancyQty)
        ])
      },
      {
        title: `Bills (${d.bills.length})`,
        columns: [{ label: 'Time' }, { label: 'Bill' }, { label: 'Customer' }, { label: 'Total', align: 'right' }, { label: 'Paid', align: 'right' }, { label: 'Credit', align: 'right' }],
        rows: d.bills.map((b) => [fmtDayTime(b.createdAt), b.billNumber, b.customerName, formatMoney(b.netTotal), formatMoney(b.cash), formatMoney(b.credit)]),
        footer: ['', '', 'Total', formatMoney(d.totals.totalSales), formatMoney(d.totals.cashSales), formatMoney(d.totals.creditSales)],
        emptyText: 'No bills on this day'
      }
    ];
    if (d.collections.length) tables.push({
      title: 'Payments collected for old bills',
      columns: [{ label: 'Time' }, { label: 'Customer' }, { label: 'Method' }, { label: 'Amount', align: 'right' }],
      rows: d.collections.map((c) => [fmtDayTime(c.createdAt), c.customerName, c.paymentMethod, formatMoney(c.amount)])
    });
    if (d.returns.length) tables.push({
      title: 'Returns from shops',
      columns: [{ label: 'Product' }, { label: 'Qty', align: 'right' }, { label: 'Condition' }, { label: 'Customer' }, { label: 'Value', align: 'right' }],
      rows: d.returns.map((r) => [r.productName, q(r.quantity), r.returnType === 'DAMAGE' ? 'Damaged' : 'Good', r.customerName, formatMoney(r.total)])
    });
    if (d.expenses.length) tables.push({
      title: 'Outlet expenses',
      columns: [{ label: 'What' }, { label: 'Type' }, { label: 'Amount', align: 'right' }],
      rows: d.expenses.map((e) => [e.title, e.category.replace(/_/g, ' ').toLowerCase(), formatMoney(e.amount)])
    });
    printReport({
      title: `Settlement - ${s.lorry.vehicleNumber}`,
      subtitle: `Gate pass ${s.loadingNumber} • Loaded ${fmtDayTime(s.loadedAt)} • Settled ${fmtDayTime(s.settledAt)} • ${s.type === 'CASH_ONLY' ? 'Cash only (stock stayed at outlet)' : 'Full settlement'}`,
      summary: [
        { label: 'Manager', value: s.lorry.driverName || '-' },
        { label: 'Cashier', value: s.reps.join(', ') || '-' },
        { label: 'Sales', value: formatMoney(s.money.sales) },
        { label: 'Cash handed over', value: formatMoney(s.money.handedOver) }
      ],
      tables,
      jobName: `Settlement ${s.lorry.vehicleNumber} ${s.loadingNumber}`
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        {back}
        <button onClick={print} className="h-10 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800">
          <Printer className="w-4 h-4" /> Print
        </button>
      </div>

      {/* Headline */}
      <div className="bg-white rounded-3xl border border-slate-200/70 p-5 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-2xl font-bold text-slate-900">{s.lorry.vehicleNumber}</h2>
              <TypeBadge s={s} />
            </div>
            <p className="text-sm text-slate-500 mt-1">Settled {fmtDayTime(s.settledAt)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {cashResult(s.money.difference, true)}
            {s.type === 'FULL' && stockResult(s.stock, true)}
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
          <Info label="Manager" value={s.lorry.driverName || '-'} />
          <Info label="Cashier" value={s.reps.join(', ') || '-'} />
          <Info label="Gate pass" value={s.loadingNumber} />
          <Info label="Loaded" value={fmtDayTime(s.loadedAt)} />
          <Info label="Settled" value={fmtDayTime(s.settledAt)} />
          <Info label="Bills" value={String(s.money.bills)} />
          {s.type === 'CASH_ONLY' && <Info label="Stock moved to" value={s.carriedTo ? `Gate pass ${s.carriedTo}` : '-'} />}
        </dl>
        {s.notes && (
          <div className="mt-5 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700 whitespace-pre-wrap">
            <span className="font-semibold">Note: </span>{s.notes}
          </div>
        )}
      </div>

      {/* Cash */}
      <Section title="Cash" note="What the outlet should have handed over, and what it did.">
        <div className="max-w-xl">
          {cashRows.map(([label, value, sign]) => (
            <div key={label} className="flex items-center justify-between py-2.5 border-b border-slate-100 text-sm">
              <span className="text-slate-600"><span className="inline-block w-4 text-slate-400">{sign}</span>{label}</span>
              <span className="font-medium text-slate-800 tabular-nums">{formatMoney(value)}</span>
            </div>
          ))}
          <div className="flex items-center justify-between py-3 border-b-2 border-slate-200 text-base">
            <span className="font-semibold text-slate-900"><span className="inline-block w-4 text-slate-400">=</span>Outlet should hand over</span>
            <span className="font-bold text-slate-900 tabular-nums">{formatMoney(s.money.expectedCash)}</span>
          </div>
          <div className="flex items-center justify-between py-3 text-base">
            <span className="font-semibold text-slate-900"><span className="inline-block w-4" />Outlet handed over</span>
            <span className="font-bold text-slate-900 tabular-nums">{formatMoney(s.money.handedOver)}</span>
          </div>
          <div className="pt-1">{cashResult(s.money.difference, true)}</div>
        </div>
        <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-3">
          <MiniStat label="Total sales" value={formatMoney(s.money.sales)} />
          <MiniStat label="Given on credit" value={formatMoney(s.money.credit)} />
          <MiniStat label="Paid by cheque" value={formatMoney(s.money.chequeOnBills)} />
          <MiniStat label="Returns taken off bills" value={formatMoney(d.bills.reduce((a, b) => a + (b.returnAmount || 0), 0))} />
        </div>
      </Section>

      {/* Stock */}
      <Section
        title="Stock"
        note={s.type === 'CASH_ONLY'
          ? 'Cash-only settlement: nothing was counted; what was left stayed at the outlet for the next day.'
          : 'What the outlet had and how it was used. "Came back" went back to the warehouse.'}
      >
        <div className="flex flex-wrap gap-2 mb-4">
          <Pill tone="plain">{q(s.stock.loaded + s.stock.carriedIn + s.stock.transferIn - s.stock.transferOut)} taken out</Pill>
          <Pill tone="plain">{q(s.stock.sold)} sold</Pill>
          {s.stock.free > 0 && <Pill tone="plain">{q(s.stock.free)} given free</Pill>}
          {s.stock.returned > 0 && <Pill tone="plain">{q(s.stock.returned)} came back</Pill>}
          {s.stock.stayedOnLorry > 0 && <Pill tone="warn">{q(s.stock.stayedOnLorry)} stayed at outlet</Pill>}
          {s.type === 'FULL' && stockResult(s.stock)}
        </div>
        <div className="overflow-x-auto -mx-5 sm:mx-0">
          <table className="w-full min-w-[560px]">
            <thead>
              <tr className="border-b border-slate-200 text-left">
                <th className={th}>Product</th>
                <th className={`${th} text-right`}>Taken out</th>
                <th className={`${th} text-right`}>Sold</th>
                {showFree && <th className={`${th} text-right`}>Given free</th>}
                {showReturned && <th className={`${th} text-right`}>Came back</th>}
                {showStayed && <th className={`${th} text-right`}>Stayed at outlet</th>}
                <th className={`${th} text-right`}>Missing / extra</th>
              </tr>
            </thead>
            <tbody className="text-slate-700">
              {items.map((i, idx) => (
                <tr key={idx} className="border-b border-slate-100 last:border-0">
                  <td className={`${td} font-medium text-slate-900`}>
                    {i.productName}
                    {(i.carriedInQty || 0) > 0 && <span className="block text-xs font-normal text-amber-700">incl. {q(i.carriedInQty || 0)} from the last day</span>}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{q(takenOut(i))} <span className="text-slate-400">{i.unit}</span></td>
                  <td className={`${td} text-right tabular-nums`}>{q(i.soldQty)}</td>
                  {showFree && <td className={`${td} text-right tabular-nums`}>{i.freeQty ? q(i.freeQty) : '-'}</td>}
                  {showReturned && <td className={`${td} text-right tabular-nums`}>{i.returnedQty ? q(i.returnedQty) : '-'}</td>}
                  {showStayed && <td className={`${td} text-right tabular-nums`}>{i.carriedOutQty ? q(i.carriedOutQty) : '-'}</td>}
                  <td className={`${td} text-right tabular-nums font-semibold ${i.discrepancyQty > 0.0005 ? 'text-rose-600' : i.discrepancyQty < -0.0005 ? 'text-amber-700' : 'text-slate-300'}`}>
                    {missingText(i.discrepancyQty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Bills */}
      <Section title={`Bills (${d.bills.length})`} note="Every bill made on this day.">
        {d.bills.length === 0 ? (
          <p className="text-sm text-slate-500">No bills on this day.</p>
        ) : (
          <div className="overflow-x-auto -mx-5 sm:mx-0">
            <table className="w-full min-w-[620px]">
              <thead>
                <tr className="border-b border-slate-200 text-left">
                  <th className={th}>Time</th>
                  <th className={th}>Bill</th>
                  <th className={th}>Customer</th>
                  <th className={`${th} text-right`}>Total</th>
                  <th className={`${th} text-right`}>Paid</th>
                  <th className={`${th} text-right`}>On credit</th>
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {d.bills.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className={`${td} text-slate-500`}>{fmtTime(b.createdAt)}<span className="block text-xs text-slate-400">{fmtDay(b.createdAt)}</span></td>
                    <td className={`${td} font-mono text-xs`}>{b.billNumber}</td>
                    <td className={td}>{b.customerName}</td>
                    <td className={`${td} text-right tabular-nums font-medium text-slate-900`}>{formatMoney(b.netTotal)}</td>
                    <td className={`${td} text-right tabular-nums`}>{formatMoney(b.cash)}</td>
                    <td className={`${td} text-right tabular-nums ${b.credit > 0 ? 'text-amber-700' : ''}`}>{b.credit > 0 ? formatMoney(b.credit) : '-'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-sm font-bold text-slate-900">
                  <td className="py-3 px-3" colSpan={3}>Total</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatMoney(d.totals.totalSales)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatMoney(d.totals.cashSales)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatMoney(d.totals.creditSales)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Section>

      {d.collections.length > 0 && (
        <Section title="Payments collected for old bills" note="Money customers paid for earlier bills during this day.">
          <ListRows rows={d.collections.map((c) => ({
            key: c.id,
            left: c.customerName,
            sub: `${fmtDayTime(c.createdAt)} · ${c.paymentMethod === 'CASH' ? 'Cash' : c.paymentMethod === 'CHEQUE' ? `Cheque${c.chequeNumber ? ` ${c.chequeNumber}` : ''}` : 'Bank transfer'}`,
            right: formatMoney(c.amount)
          }))} />
        </Section>
      )}

      {d.returns.length > 0 && (
        <Section title="Returns from shops" note="Good returns go back to sellable stock; damaged ones go to damage stock.">
          <ListRows rows={d.returns.map((r) => ({
            key: r.id,
            left: `${r.productName} × ${q(r.quantity)}`,
            sub: `${r.customerName}${r.billNumber ? ` · bill ${r.billNumber}` : ''}`,
            tag: r.returnType === 'DAMAGE' ? <Pill tone="bad">Damaged</Pill> : <Pill tone="good">Good</Pill>,
            right: formatMoney(r.total)
          }))} />
        </Section>
      )}

      {d.expenses.length > 0 && (
        <Section title="Outlet expenses" note="Taken off the cash the outlet hands over.">
          <ListRows rows={d.expenses.map((e) => ({
            key: e.id,
            left: e.title,
            sub: e.category.replace(/_/g, ' ').toLowerCase(),
            right: formatMoney(e.amount)
          }))} />
        </Section>
      )}
    </div>
  );
};

const Info: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <dt className="text-xs font-medium text-slate-500">{label}</dt>
    <dd className="mt-0.5 text-sm font-semibold text-slate-900 break-words">{value}</dd>
  </div>
);

const MiniStat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-2xl bg-slate-50 px-4 py-3">
    <p className="text-xs text-slate-500">{label}</p>
    <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">{value}</p>
  </div>
);

const ListRows: React.FC<{ rows: Array<{ key: string; left: string; sub?: string; tag?: React.ReactNode; right: string }> }> = ({ rows }) => (
  <div className="divide-y divide-slate-100">
    {rows.map((r) => (
      <div key={r.key} className="flex items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">{r.left}</p>
          {r.sub && <p className="text-xs text-slate-500 mt-0.5 truncate">{r.sub}</p>}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {r.tag}
          <span className="text-sm font-semibold text-slate-900 tabular-nums">{r.right}</span>
        </div>
      </div>
    ))}
  </div>
);
