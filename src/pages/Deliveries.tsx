import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, PackagePlus, Printer } from 'lucide-react';
import { ControlService, ProductService } from '../services/api';
import { Product, User } from '../types';
import { ControlMe, StockIssue } from '../types/controls';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { ShiftButton } from '../components/controls/ShiftButton';
import { ReceiveModal, issueFrom, printIssue } from '../components/controls/ReceiveModal';
import { QtyInput } from '../components/QtyInput';
import { Dialog, Empty, ErrorBox, PageHead, Pill, Tabs, amountText, errorText, field, plain, primary, qtyText, when } from '../components/controls/ui';

const KIND = { OUTLET: 'To outlet', TRANSFER: 'Between outlets', PRODUCTION: 'Ingredients', RETURN: 'Unused ingredients', SECTION: 'Supplies', COUNT: 'Count' };
const STATUS = { WAITING: ['amber', 'Waiting to be counted'], BLOCKED: ['red', 'On hold: waiting for manager'], RECEIVED: ['green', 'Received'], CANCELLED: ['grey', 'Cancelled'] } as const;

/** Every handover of goods: who sent it, who has to count it, and what was counted. */
export const Deliveries: React.FC<{ isActive?: boolean; user: User; onOpenProblems?: () => void }> = ({ isActive, user, onOpenProblems }) => {
  const [tab, setTab] = useState<'OPEN' | 'DONE'>('OPEN');
  const [list, setList] = useState<StockIssue[] | null>(null);
  const [counting, setCounting] = useState<StockIssue | null>(null);
  const [supplies, setSupplies] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const boss = user.role === 'ADMIN' || user.role === 'MANAGER';

  const [me, setMe] = useState<ControlMe | null>(null);
  const load = async () => {
    try { setList(await ControlService.issues(tab)); if (user.role === 'STORE') setMe(await ControlService.me()); } catch (e) { setError(errorText(e)); }
  };
  useEffect(() => { setList(null); load(); }, [tab]);
  useLiveRefresh(load, { isActive });

  const mayCount = (i: StockIssue) => boss || (user.role === 'PRODUCTION' ? i.kind === 'PRODUCTION' || i.kind === 'SECTION' : i.kind === 'SECTION' || i.kind === 'RETURN');
  const act = async (fn: () => Promise<any>, done: string) => {
    try { setError(null); await fn(); setMessage(done); load(); } catch (e) { setError(errorText(e)); }
  };
  const cancel = async (i: StockIssue) => {
    if (!window.confirm(`Cancel ${i.issueNumber}? The goods go back to ${issueFrom(i).toLowerCase()}.`)) return;
    try { await ControlService.cancelIssue(i.id); setMessage(`${i.issueNumber} cancelled. The goods are back in ${issueFrom(i).toLowerCase()}.`); setError(null); load(); } catch (e) { setError(errorText(e)); }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-5xl">
      <PageHead title="Deliveries" text="Goods are added to stock only after the person receiving them has counted them.">
        {me && <ShiftButton shift={me.shift} act={act} />}
        {user.role !== 'PRODUCTION' && <button type="button" onClick={() => { setSupplies(true); setMessage(null); }} className={primary}><PackagePlus className="w-5 h-5" /> Give supplies to a section</button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ id: 'OPEN', label: 'Waiting' }, { id: 'DONE', label: 'Finished' }]} />
      {message && <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex gap-2.5 text-sm font-medium text-emerald-900"><CheckCircle2 className="w-5 h-5 shrink-0" />{message}</div>}
      <ErrorBox text={error} />
      {list && list.length === 0 && <Empty title={tab === 'OPEN' ? 'Nothing is waiting' : 'No deliveries yet'} text={tab === 'OPEN' ? 'All deliveries have been counted.' : undefined} />}
      <ul className="space-y-3">
        {(list || []).map(i => (
          <li key={i.id} className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3 ${i.status === 'BLOCKED' ? 'border-rose-300' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">{issueFrom(i)} <ArrowRight className="w-4 h-4 text-slate-400" /> {i.destName}</p>
              <Pill tone={STATUS[i.status][0]}>{STATUS[i.status][1]}</Pill>
            </div>
            <p className="text-sm text-slate-500">{i.issueNumber} · {KIND[i.kind]} · sent by {i.issuedByName || 'office'}, {when(i.issuedAt)}{i.receivedAt && i.status !== 'WAITING' ? ` · counted by ${i.receivedByName}, ${when(i.receivedAt)}` : ''}</p>
            <p className="text-sm text-slate-800">
              {i.items.map(x => {
                const sent = x.issuedQty + x.issuedFreeQty, got = x.receivedQty == null ? null : x.receivedQty + (x.receivedFreeQty || 0);
                const off = got !== null && Math.abs(got - sent) > 0.0005;
                return <span key={x.id} className={`inline-block mr-4 ${off ? 'font-bold text-rose-700' : ''}`}>{x.productName}: {amountText(sent, x.unit)}{off ? ` (counted ${amountText(got!, x.unit)})` : ''}</span>;
              })}
            </p>
            {i.receivedNote && <p className="text-sm text-slate-600">Note: {i.receivedNote}</p>}
            <div className="flex flex-wrap gap-2">
              {i.status === 'WAITING' && mayCount(i) && <button type="button" onClick={() => { setCounting(i); setMessage(null); }} className={primary}>Count and receive</button>}
              {i.status === 'BLOCKED' && boss && onOpenProblems && <button type="button" onClick={onOpenProblems} className={primary}>Decide now</button>}
              <button type="button" onClick={() => printIssue(i)} className={plain}><Printer className="w-4 h-4" /> Print</button>
              {i.status === 'WAITING' && (boss || i.issuedById === user.id) && <button type="button" onClick={() => cancel(i)} className={`${plain} text-rose-700`}>Cancel</button>}
            </div>
            {i.status === 'WAITING' && !mayCount(i) && <p className="text-sm text-slate-500">{i.kind === 'PRODUCTION' ? 'Production counts this one.' : i.kind === 'RETURN' ? 'This is counted at Main Stock.' : `The cashier at ${i.destName} counts this one.`}</p>}
          </li>
        ))}
      </ul>
      {counting && <ReceiveModal issue={counting} onClose={() => setCounting(null)} onDone={m => { setCounting(null); setMessage(m); load(); }} />}
      {supplies && <SuppliesModal onClose={() => setSupplies(false)} onDone={m => { setSupplies(false); setMessage(m); setTab('OPEN'); load(); }} />}
    </div>
  );
};

/** Cleaning supplies and other cost-only items go to a section, not to an outlet. */
const SuppliesModal: React.FC<{ onClose: () => void; onDone: (m: string) => void }> = ({ onClose, onDone }) => {
  const [sections, setSections] = useState<string[]>([]);
  const [section, setSection] = useState('');
  const [products, setProducts] = useState<Product[] | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([ControlService.rules(), ProductService.getAll()])
      .then(([r, p]) => { setSections(r.sections); setProducts(p.filter(x => x.isConsumable)); })
      .catch(e => setError(errorText(e)));
  }, []);
  const chosen = useMemo(() => Object.entries(qty).filter(([, q]) => q > 0), [qty]);
  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      const i = await ControlService.issueToSection({ section, notes: notes.trim() || undefined, items: chosen.map(([productId, quantity]) => ({ productId, quantity })) });
      onDone(`${i.issueNumber} is ready. Now ${section} has to count it.`);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title="Give supplies to a section" text="For items you use up and never sell, such as cleaning liquid." onClose={onClose}
      footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="button" disabled={busy || !section || !chosen.length} onClick={save} className={primary}>{busy ? 'Saving…' : 'Give supplies'}</button></>}>
      <div>
        <p className="text-sm font-bold text-slate-700 mb-2">1. Which section?</p>
        <div className="flex flex-wrap gap-2">
          {sections.map(s => <button key={s} type="button" aria-pressed={section === s} onClick={() => setSection(s)} className={`min-h-[44px] px-4 rounded-xl border text-sm font-bold cursor-pointer ${section === s ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700'}`}>{s}</button>)}
        </div>
      </div>
      <div>
        <p className="text-sm font-bold text-slate-700 mb-1">2. How many?</p>
        {products && !products.length && <p className="text-sm text-slate-500 py-3">There are no supplies yet. In Main Stock, add an item and choose “Used up, never sold”.</p>}
        <ul className="divide-y divide-slate-100">
          {(products || []).map(p => (
            <li key={p.id} className="py-2.5 flex items-center justify-between gap-3">
              <div><p className="font-bold text-slate-900">{p.name}</p><p className="text-sm text-slate-500">In stock: {qtyText(p.currentStock)} {p.unit}</p></div>
              <QtyInput unit={p.unit} value={qty[p.id] || 0} placeholder="0" aria-label={`Quantity of ${p.name}`} onValueChange={v => setQty(q => ({ ...q, [p.id]: Math.min(v, Math.max(0, p.currentStock)) }))} className="w-24 h-12 text-center border border-slate-300 rounded-xl text-lg font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
            </li>
          ))}
        </ul>
      </div>
      <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Note (optional)" aria-label="Note" className={field} />
      <ErrorBox text={error} />
    </Dialog>
  );
};
