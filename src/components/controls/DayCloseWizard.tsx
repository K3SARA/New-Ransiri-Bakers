import React, { useEffect, useState } from 'react';
import { CheckCircle2, Minus, Plus } from 'lucide-react';
import { ControlService } from '../../services/api';
import { useCurrency } from '../../context/CurrencyContext';
import { CloseCheck, ClosePrepare, CloseResult } from '../../types/controls';
import { CountInput, Dialog, ErrorBox, MoneyInput, ReasonPicker, errorText, plain, primary, qtyText } from './ui';

const NOTES = [5000, 2000, 1000, 500, 100, 50, 20];
const num = (v: string) => (v === '' || v === '.' ? null : Number(v));

/** Closing the day in three short steps: count the stock, count the cash, explain any difference. */
export const DayCloseWizard: React.FC<{ lorryId?: string; unsentBills?: number; onClose: () => void; onDone: () => void; onReceive?: () => void }> = ({ lorryId, unsentBills = 0, onClose, onDone, onReceive }) => {
  const { formatMoney } = useCurrency();
  const [info, setInfo] = useState<ClosePrepare | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [byNotes, setByNotes] = useState(false);
  const [notes, setNotes] = useState<Record<number, number>>({});
  const [coins, setCoins] = useState('');
  const [cashText, setCashText] = useState('');
  const [opening, setOpening] = useState('');
  const [check, setCheck] = useState<CloseCheck | null>(null);
  const [firstCount, setFirstCount] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [cashReason, setCashReason] = useState('');
  const [handover, setHandover] = useState('');
  const [result, setResult] = useState<CloseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ControlService.prepareClose(lorryId).then(r => { setInfo(r); setOpening(r.openingCash ? String(r.openingCash) : ''); }).catch(e => setError(errorText(e)));
  }, [lorryId]);

  const notesTotal = NOTES.reduce((a, n) => a + n * (notes[n] || 0), 0) + (num(coins) || 0);
  const cash = byNotes ? notesTotal : num(cashText);
  const left = info ? info.items.filter(i => num(counts[i.productId] ?? '') === null).length : 0;
  const payload = () => ({
    lorryId, countedCash: cash, openingCash: info?.askOpening ? num(opening) ?? 0 : undefined,
    counts: info!.items.map(i => ({ productId: i.productId, quantity: num(counts[i.productId]), reason: reasons[i.productId]?.trim() }))
  });
  const run = async (fn: () => Promise<void>) => {
    try { setBusy(true); setError(null); await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const checkNow = () => run(async () => {
    const c = await ControlService.checkClose(payload());
    setCheck(c);
    // The first count is kept, so a changed count can be seen later
    if (!firstCount && (c.differences.length || c.cash.cashDifference)) {
      setFirstCount([...c.differences.map(d => `${d.name} ${qtyText(d.counted)}`), `cash ${c.cash.countedCash.toFixed(2)}`].join(', '));
    }
    setStep(3);
  });
  const recounted = () => firstCount && check && firstCount !== [...check.differences.map(d => `${d.name} ${qtyText(d.counted)}`), `cash ${check.cash.countedCash.toFixed(2)}`].join(', ');
  const save = () => run(async () => {
    const r = await ControlService.saveClose({ ...payload(), cashReason: cashReason.trim(), cashHandover: num(handover), notes: recounted() ? `First count before recounting: ${firstCount}` : undefined });
    setResult(r);
    setStep(4);
  });
  const diff = check?.cash.cashDifference || 0;
  const hand = num(handover);
  const ready = check && check.differences.every(d => (reasons[d.productId] || '').trim().length >= 3) && (Math.abs(diff) < 0.01 || cashReason.trim().length >= 3) && hand !== null && hand <= (cash || 0) + 0.001;

  const stop = unsentBills > 0 ? `${unsentBills} bill(s) on this device are not sent yet. Connect to the internet and wait until they are sent.`
    : info?.waiting.length ? `A delivery is waiting (${info.waiting.map(w => w.issueNumber).join(', ')}). Count it first, then close the day.` : null;

  if (step === 4 && result) {
    return (
      <Dialog title="The day is closed" footer={<button type="button" onClick={onDone} className={primary}>Done</button>}>
        <div className="text-center space-y-3 py-4">
          <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
          <p className="text-lg font-bold text-slate-900">{result.closeNumber}</p>
          <p className="text-base text-slate-700">Hand over {formatMoney(hand || 0)}. Leave {formatMoney(result.cashLeft)} in the drawer.</p>
          <p className="text-sm text-slate-500">{result.problems ? `${result.problems} difference(s) were sent to the manager.` : 'Everything matches. Well done!'}</p>
        </div>
      </Dialog>
    );
  }
  const title = ['', 'Close the day: count the stock', 'Close the day: count the cash', 'Close the day: check and finish'][step];
  return (
    <Dialog title={title} text={`Step ${step} of 3${info ? ` · ${info.lorryName}` : ''}`} onClose={onClose} wide
      footer={stop ? <>{info?.waiting.length && onReceive ? <button type="button" onClick={onReceive} className={primary}>Count the delivery</button> : <button type="button" onClick={onClose} className={primary}>OK</button>}</>
        : step === 1 ? <button type="button" disabled={!info || left > 0} onClick={() => setStep(2)} className={primary}>{left > 0 ? `${left} left to count` : 'Next: count the cash'}</button>
          : step === 2 ? <><button type="button" onClick={() => setStep(1)} className={plain}>Back</button><button type="button" disabled={busy || cash === null} onClick={checkNow} className={primary}>{busy ? 'Checking…' : 'Check'}</button></>
            : <><button type="button" onClick={() => setStep(1)} className={plain}>Count again</button><button type="button" disabled={busy || !ready} onClick={save} className={primary}>{busy ? 'Saving…' : 'Close the day'}</button></>}>
      <ErrorBox text={stop || error} />
      {!info && !error && <p className="text-center text-slate-500 py-8">Please wait…</p>}

      {!stop && info && step === 1 && (
        <>
          <p className="text-sm text-slate-600">Count what is really on the shelves. Type 0 if there is none.</p>
          {info.blocked.length > 0 && <p className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900">Do not count the goods of {info.blocked.map(b => b.issueNumber).join(', ')}. That delivery is on hold.</p>}
          {!info.items.length && <p className="text-center text-slate-500 py-6">There is no stock to count. Press Next.</p>}
          <ul className="divide-y divide-slate-100">
            {info.items.map(i => (
              <li key={i.productId} className="py-2.5 flex items-center justify-between gap-3">
                <div><p className="text-base font-bold text-slate-900">{i.name}</p><p className="text-sm text-slate-500">{i.unit}</p></div>
                <CountInput label={`Counted ${i.name}`} unit={i.unit} value={counts[i.productId] ?? ''} onChange={v => setCounts(c => ({ ...c, [i.productId]: v }))} />
              </li>
            ))}
          </ul>
        </>
      )}

      {!stop && info && step === 2 && (
        <>
          <p className="text-sm text-slate-600">Count all the cash in the drawer, including the money that was there in the morning. Do not count cheques.</p>
          {info.askOpening && (
            <label className="block"><span className="block text-sm font-bold text-slate-700 mb-1.5">Cash in the drawer this morning</span><MoneyInput label="Opening cash" value={opening} onChange={setOpening} /></label>
          )}
          {!byNotes ? (
            <label className="block"><span className="block text-sm font-bold text-slate-700 mb-1.5">Cash in the drawer now</span><MoneyInput label="Counted cash" value={cashText} onChange={setCashText} /></label>
          ) : (
            <div className="space-y-2">
              {NOTES.map(n => (
                <div key={n} className="flex items-center justify-between gap-3">
                  <span className="w-20 text-base font-bold text-slate-800">{n.toLocaleString()}</span>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label={`One less ${n}`} onClick={() => setNotes(c => ({ ...c, [n]: Math.max(0, (c[n] || 0) - 1) }))} className="w-11 h-11 rounded-xl border border-slate-300 flex items-center justify-center cursor-pointer"><Minus className="w-4 h-4" /></button>
                    <input type="text" inputMode="numeric" aria-label={`Number of ${n} notes`} value={notes[n] || ''} placeholder="0" onChange={e => /^\d{0,5}$/.test(e.target.value) && setNotes(c => ({ ...c, [n]: Number(e.target.value) }))} className="w-16 h-11 text-center border border-slate-300 rounded-xl text-base font-bold" />
                    <button type="button" aria-label={`One more ${n}`} onClick={() => setNotes(c => ({ ...c, [n]: (c[n] || 0) + 1 }))} className="w-11 h-11 rounded-xl border border-slate-300 flex items-center justify-center cursor-pointer"><Plus className="w-4 h-4" /></button>
                  </div>
                  <span className="w-28 text-right text-sm font-semibold text-slate-600">{formatMoney(n * (notes[n] || 0))}</span>
                </div>
              ))}
              <label className="flex items-center justify-between gap-3"><span className="text-base font-bold text-slate-800">Coins (total)</span><span className="w-40"><MoneyInput label="Coins" value={coins} onChange={setCoins} /></span></label>
              <p className="text-right text-xl font-bold text-slate-900">Total: {formatMoney(notesTotal)}</p>
            </div>
          )}
          <button type="button" onClick={() => setByNotes(b => !b)} className="text-sm font-bold text-blue-700 underline cursor-pointer min-h-[40px]">{byNotes ? 'Type the total instead' : 'Help me count with notes and coins'}</button>
        </>
      )}

      {!stop && check && step === 3 && (
        <>
          {check.differences.length === 0 ? <p className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm font-bold text-emerald-900">The stock matches.</p> : (
            <div className="space-y-3">
              <p className="text-base font-bold text-slate-900">These items are different. What happened?</p>
              {check.differences.map(d => (
                <div key={d.productId} className="p-4 border border-rose-200 bg-rose-50/60 rounded-2xl space-y-3">
                  <div><p className="text-base font-bold text-slate-900">{d.name}: {qtyText(Math.abs(d.difference))} {d.unit} {d.difference < 0 ? 'missing' : 'extra'}</p><p className="text-sm text-slate-600">There should be {qtyText(d.expected)}. You counted {qtyText(d.counted)}.</p></div>
                  <ReasonPicker label={`Reason for ${d.name}`} value={reasons[d.productId] || ''} onChange={v => setReasons(r => ({ ...r, [d.productId]: v }))}
                    options={d.difference < 0 ? ['Sold but not billed', 'Sent back to the store', 'Spoiled or broken', 'I don’t know'] : ['Came without a delivery note', 'Billed but not given', 'I don’t know']} />
                </div>
              ))}
            </div>
          )}
          <dl className="border border-slate-200 rounded-2xl p-4 space-y-1.5 text-sm">
            {([['Morning cash', check.cash.openingCash], ['Cash sales', check.cash.cashSales], ['Old debts paid in cash', check.cash.cashCollections], ['Expenses', -check.cash.cashExpenses]] as [string, number][]).filter(r => r[1] !== 0 || r[0] === 'Cash sales').map(([k, v]) => (
              <div key={k} className="flex justify-between text-slate-600"><dt>{k}</dt><dd>{formatMoney(v)}</dd></div>
            ))}
            <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200"><dt>There should be</dt><dd>{formatMoney(check.cash.expectedCash)}</dd></div>
            <div className="flex justify-between font-bold text-slate-900"><dt>You counted</dt><dd>{formatMoney(check.cash.countedCash)}</dd></div>
            <div className={`flex justify-between font-bold ${Math.abs(diff) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}`}><dt>{Math.abs(diff) < 0.01 ? 'The cash matches' : diff < 0 ? 'Missing' : 'Too much'}</dt><dd>{Math.abs(diff) < 0.01 ? '' : formatMoney(Math.abs(diff))}</dd></div>
          </dl>
          {Math.abs(diff) >= 0.01 && (
            <div className="space-y-2"><p className="text-base font-bold text-slate-900">Why is the cash different?</p>
              <ReasonPicker label="Reason for the cash difference" value={cashReason} onChange={setCashReason} options={['Wrong change given', 'Expense not written', 'Sold but not billed', 'I don’t know']} /></div>
          )}
          <label className="block"><span className="block text-sm font-bold text-slate-700 mb-1.5">Cash you hand over now</span><MoneyInput label="Cash handed over" value={handover} onChange={setHandover} /></label>
          {hand !== null && (hand <= (cash || 0) + 0.001
            ? <p className="text-sm text-slate-600">{formatMoney((cash || 0) - hand)} stays in the drawer for tomorrow.</p>
            : <p className="text-sm font-bold text-rose-700">You counted only {formatMoney(cash || 0)}.</p>)}
        </>
      )}
    </Dialog>
  );
};
