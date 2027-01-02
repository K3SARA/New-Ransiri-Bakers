import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ClipboardCheck, Send, Undo2 } from 'lucide-react';
import { ControlService } from '../services/api';
import { useCurrency } from '../context/CurrencyContext';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { User } from '../types';
import { ProductionItem, ProductionStockData } from '../types/controls';
import { AmountInput, Dialog, Empty, ErrorBox, PageHead, ReasonPicker, amountText, errorText, field, plain, primary, when } from '../components/controls/ui';

/** Ingredients in the production area. Batches can use only these. */
export const ProductionStock: React.FC<{ isActive?: boolean; user: User; onOpenDeliveries: () => void; onOpenProblems?: () => void }> = ({ isActive, user, onOpenDeliveries, onOpenProblems }) => {
  const { formatMoney } = useCurrency();
  const [data, setData] = useState<ProductionStockData | null>(null);
  const [open, setOpen] = useState<'SEND' | 'BACK' | 'COUNT' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const boss = user.role === 'ADMIN' || user.role === 'MANAGER';
  const producer = user.role === 'PRODUCTION';
  const load = () => ControlService.production().then(d => { setData(d); setError(null); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  useLiveRefresh(load, { isActive });

  const here = (data?.items || []).filter(i => i.inProduction > 0);
  const show = (what: 'SEND' | 'BACK' | 'COUNT') => { setMessage(null); setOpen(what); };
  const done = (m: string) => { setOpen(null); setMessage(m); load(); };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-5xl">
      <PageHead title="Production Stock" text={producer ? 'The ingredients you can use now.' : 'Ingredients sent to production. Batches can use only these.'}>
        {(boss || producer) && here.length > 0 && <>
          <button type="button" onClick={() => show('BACK')} className={plain}><Undo2 className="w-4 h-4" /> Send back</button>
          <button type="button" onClick={() => show('COUNT')} className={producer ? primary : plain}><ClipboardCheck className="w-4 h-4" /> Count now</button>
        </>}
        {!producer && <button type="button" onClick={() => show('SEND')} className={primary}><Send className="w-4 h-4" /> Send ingredients</button>}
      </PageHead>
      {message && <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex gap-2.5 text-sm font-medium text-emerald-900"><CheckCircle2 className="w-5 h-5 shrink-0" />{message}</div>}
      <ErrorBox text={error} />
      {!!data?.waiting && (
        <button type="button" onClick={onOpenDeliveries} className="w-full text-left p-4 bg-amber-50 border border-amber-200 rounded-2xl text-sm font-bold text-amber-900 flex items-center justify-between gap-3 cursor-pointer">
          <span>{producer ? 'Ingredients have arrived. Count them first, then you can use them.' : `${data.waiting === 1 ? '1 delivery is' : `${data.waiting} deliveries are`} waiting to be counted by production.`}</span><ArrowRight className="w-5 h-5 shrink-0" />
        </button>
      )}
      {(!!data?.blocked || data?.countOnHold) && (
        boss && onOpenProblems
          ? <button type="button" onClick={onOpenProblems} className="w-full text-left p-4 bg-rose-50 border border-rose-200 rounded-2xl text-sm font-bold text-rose-900 cursor-pointer">A count did not match. Decide it in Needs Attention</button>
          : <p className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-sm font-bold text-rose-900">A count did not match. A manager will decide.</p>
      )}
      {data && !here.length && <Empty title="There are no ingredients in production" text={producer ? 'Ask the owner to send some.' : 'Press “Send ingredients” to send some from Main Stock.'} />}
      {here.length > 0 && (
        <ul className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {here.map(i => (
            <li key={i.id} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
              <span className="text-base font-bold text-slate-900">{i.name}</span>
              <span className="text-right"><span className="block text-base font-bold text-slate-900">{amountText(i.inProduction, i.unit)}</span>{i.value !== undefined && <span className="block text-sm text-slate-500">{formatMoney(i.value)}</span>}</span>
            </li>
          ))}
        </ul>
      )}
      {data?.lastCount && <p className="text-sm text-slate-500">Last counted by {data.lastCount.by}, {when(data.lastCount.at)}.</p>}
      {open === 'SEND' && <MoveModal mode="SEND" items={data?.items || []} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'BACK' && <MoveModal mode="BACK" items={here} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'COUNT' && <CountModal items={here} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  );
};

/** Main Stock to production, or unused ingredients back again. */
const MoveModal: React.FC<{ mode: 'SEND' | 'BACK'; items: ProductionItem[]; onClose: () => void; onDone: (m: string) => void }> = ({ mode, items, onClose, onDone }) => {
  const send = mode === 'SEND';
  const [list] = useState(items); // keeps its order while the page behind refreshes
  const [qty, setQty] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const have = (i: ProductionItem) => Math.max(0, (send ? i.inMain : i.inProduction) || 0);
  const chosen = useMemo(() => Object.entries(qty).map(([id, q]) => [id, Number(q)] as const).filter(([, q]) => q > 0), [qty]);
  const tooMany = list.filter(i => Number(qty[i.id] || 0) > have(i) + 0.0005);
  const save = async () => {
    try {
      setBusy(true); setError(null);
      const payload = { notes: notes.trim() || undefined, items: chosen.map(([productId, quantity]) => ({ productId, quantity })) };
      const i = send ? await ControlService.sendToProduction(payload) : await ControlService.sendBackFromProduction(payload);
      onDone(send ? `${i.issueNumber} sent. Production has to count it before using it.` : `${i.issueNumber} sent back. It is added to Main Stock after it is counted there.`);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title={send ? 'Send ingredients to production' : 'Send back to Main Stock'} text={send ? 'Type how much to send from Main Stock.' : 'Type how much is not needed in production.'} onClose={onClose} wide
      footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="button" disabled={busy || !chosen.length || tooMany.length > 0} onClick={save} className={primary}>{busy ? 'Sending…' : chosen.length ? `Send ${chosen.length} item${chosen.length > 1 ? 's' : ''}` : 'Send'}</button></>}>
      {list.length > 8 && <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search" aria-label="Search" className={field} />}
      {!list.length && <p className="text-sm text-slate-600">There are no ingredients yet. In Main Stock, add an item and choose “Ingredient”.</p>}
      <ul className="divide-y divide-slate-100">
        {list.filter(i => i.name.toLowerCase().includes(search.trim().toLowerCase())).map(i => (
          <li key={i.id} className="py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-bold text-slate-900">{i.name}</p>
              {send && <p className="text-sm text-slate-500">Main Stock: {amountText(i.inMain || 0, i.unit)}</p>}
              <p className="text-sm text-slate-500">In production: {amountText(i.inProduction, i.unit)}</p>
              {tooMany.includes(i) && <p className="text-sm font-bold text-rose-700">There is not that much</p>}
            </div>
            <AmountInput unit={i.unit} label={`Quantity of ${i.name}`} placeholder="0" disabled={have(i) <= 0} value={qty[i.id] ?? ''} onChange={v => setQty(q => ({ ...q, [i.id]: v }))} />
          </li>
        ))}
      </ul>
      <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Note (optional)" aria-label="Note" className={field} />
      <ErrorBox text={error} />
    </Dialog>
  );
};

/** Count what is left. The system's number appears only when the count is different. */
const CountModal: React.FC<{ items: ProductionItem[]; onClose: () => void; onDone: (m: string) => void }> = ({ items, onClose, onDone }) => {
  const [list, setList] = useState(items);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filled = (id: string) => counts[id] !== undefined && counts[id] !== '' && counts[id] !== '.';
  const left = list.filter(i => !filled(i.id)).length;
  const wrong = (rows: ProductionItem[]) => rows.filter(i => filled(i.id) && Math.abs(Number(counts[i.id]) - i.inProduction) > 0.0005);
  const off = checked ? wrong(list) : [];
  const save = async () => {
    try {
      setBusy(true); setError(null);
      if (!checked) {
        // Compare with the stock of this moment: a batch may have started while counting
        const now = (await ControlService.production()).items.filter(i => i.inProduction > 0 || list.some(l => l.id === i.id));
        setList(now);
        if (now.some(i => !filled(i.id))) { setError('More ingredients have arrived. Please count them too.'); return; }
        if (wrong(now).length) { setChecked(true); return; }
      }
      const r = await ControlService.countProduction({ counts: list.map(i => ({ productId: i.id, quantity: Number(counts[i.id]) })), note: note.trim() || undefined });
      onDone(r.matched ? 'Counted. Everything matches.' : 'Saved. The count does not match, so a manager will decide.');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title="Count production" text="Count what is left of each ingredient and type the number." onClose={onClose} wide
      footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="button" disabled={busy || left > 0 || (off.length > 0 && note.trim().length < 3)} onClick={save} className={primary}>{busy ? 'Saving…' : left ? `${left} left to count` : off.length ? 'Send to manager' : 'Save count'}</button></>}>
      <ul className="divide-y divide-slate-100">
        {list.map(i => {
          const diff = Number(counts[i.id]) - i.inProduction;
          return (
            <li key={i.id} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0"><p className="text-base font-bold text-slate-900">{i.name}</p>
                {off.includes(i) && <p className="text-sm font-bold text-rose-700">Should be {amountText(i.inProduction, i.unit)}: {amountText(Math.round(Math.abs(diff) * 1000) / 1000, i.unit)} {diff < 0 ? 'missing' : 'too much'}</p>}</div>
              <AmountInput unit={i.unit} label={`Counted ${i.name}`} value={counts[i.id] ?? ''} onChange={v => setCounts(c => ({ ...c, [i.id]: v }))} />
            </li>
          );
        })}
      </ul>
      {off.length > 0 && <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-3"><p className="text-sm font-bold text-rose-900">The count does not match. Please count again. If it is still different, say what happened.</p>
        <ReasonPicker label="What happened" value={note} onChange={setNote} options={['Used more than the recipe', 'Spilled or spoiled', 'Used less than the recipe', 'I don’t know']} /></div>}
      <ErrorBox text={error} />
    </Dialog>
  );
};
