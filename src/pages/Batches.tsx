import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChefHat, Plus } from 'lucide-react';
import { ControlService, ManufacturingService } from '../services/api';
import { ProductionRun, Recipe, User } from '../types';
import { ControlMe, StockIssue } from '../types/controls';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { ReceiveModal } from '../components/controls/ReceiveModal';
import { ShiftButton } from '../components/controls/ShiftButton';
import { CountInput, Dialog, Empty, ErrorBox, PageHead, Pill, ReasonPicker, amountText, errorText, field, plain, primary, when } from '../components/controls/ui';

const STATE: Record<string, { tone: 'amber' | 'green' | 'red' | 'grey' | 'blue'; label: string }> = {
  WAITING_MATERIALS: { tone: 'amber', label: 'Count the ingredients' },
  MATERIALS_BLOCKED: { tone: 'red', label: 'On hold: waiting for manager' },
  IN_PROGRESS: { tone: 'blue', label: 'Baking' },
  OUTPUT_BLOCKED: { tone: 'red', label: 'On hold: waiting for manager' },
  COMPLETED: { tone: 'green', label: 'Finished' },
  CANCELLED: { tone: 'grey', label: 'Cancelled' }
};

/** Production in two steps: start a batch from Production Stock, then enter how many were made. */
export const Batches: React.FC<{ isActive?: boolean; user: User; onOpenDeliveries: () => void }> = ({ isActive, user, onOpenDeliveries }) => {
  const [runs, setRuns] = useState<ProductionRun[] | null>(null);
  const [issues, setIssues] = useState<StockIssue[]>([]);
  const [me, setMe] = useState<ControlMe | null>(null);
  const [starting, setStarting] = useState(false);
  const [counting, setCounting] = useState<StockIssue | null>(null);
  const [finishing, setFinishing] = useState<ProductionRun | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [r, i, m] = await Promise.all([ManufacturingService.getProductionRuns(), ControlService.issues('OPEN'), ControlService.me()]);
      setRuns(r); setIssues(i); setMe(m);
    } catch (e) { setError(errorText(e)); }
  };
  useEffect(() => { load(); }, []);
  useLiveRefresh(load, { isActive });
  const act = async (fn: () => Promise<any>, done?: string) => {
    try { setError(null); await fn(); if (done) setMessage(done); load(); } catch (e) { setError(errorText(e)); }
  };

  const boss = user.role === 'ADMIN' || user.role === 'MANAGER';
  const arrived = issues.some(i => i.kind === 'PRODUCTION' && i.status === 'WAITING' && !i.runId);
  const open = (runs || []).filter(r => !['COMPLETED', 'CANCELLED', 'DRAFT'].includes(r.status));
  const finished = (runs || []).filter(r => r.status === 'COMPLETED').slice(0, 10);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-5xl">
      <PageHead title="Production" text="Start a batch. When it is ready, enter how many were made.">
        {user.role === 'PRODUCTION' && me && <ShiftButton shift={me.shift} act={act} />}
        <button type="button" onClick={() => { setStarting(true); setMessage(null); }} className={primary}><Plus className="w-5 h-5" /> Start a batch</button>
      </PageHead>
      {message && <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex gap-2.5 text-sm font-medium text-emerald-900"><CheckCircle2 className="w-5 h-5 shrink-0" />{message}</div>}
      <ErrorBox text={error} />
      {arrived && <button type="button" onClick={onOpenDeliveries} className="w-full text-left p-4 bg-amber-50 border border-amber-200 rounded-2xl text-sm font-bold text-amber-900 cursor-pointer">Ingredients have arrived. Count them first, then you can use them</button>}
      {runs && !open.length && <Empty title="No batch is open" text="Press “Start a batch” to begin." />}
      <ul className="space-y-3">
        {open.map(r => {
          const issue = issues.find(i => i.runId === r.id);
          return (
            <li key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <Pill tone={STATE[r.status]?.tone || 'grey'}>{STATE[r.status]?.label || r.status}</Pill>
                <p className="text-lg font-bold text-slate-900">{r.recipe?.product?.name}: {amountText(r.targetQuantity, r.recipe?.product?.unit)}</p>
                <p className="text-sm text-slate-500">{r.batchNumber} · started {when(r.startDate)}{r.producedBy ? ` · ${r.producedBy}` : ''}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {r.status === 'WAITING_MATERIALS' && issue && <>
                  <button type="button" onClick={() => setCounting(issue)} className={primary}>Count ingredients</button>
                  <button type="button" onClick={() => window.confirm('Cancel this batch? The ingredients go back to main stock.') && act(() => ControlService.cancelIssue(issue.id), `${r.batchNumber} cancelled.`)} className={`${plain} text-rose-700`}>Cancel</button>
                </>}
                {r.status === 'IN_PROGRESS' && boss && <button type="button" onClick={() => window.confirm('Cancel this batch? The ingredients go back to Production Stock.') && act(() => ManufacturingService.cancelProductionRun(r.id), `${r.batchNumber} cancelled.`)} className={`${plain} text-rose-700`}>Cancel</button>}
                {r.status === 'IN_PROGRESS' && <button type="button" onClick={() => setFinishing(r)} className={primary}>Finish batch</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {finished.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">Finished lately</h2>
          <ul className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {finished.map(r => <li key={r.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm"><span className="font-semibold text-slate-900">{r.recipe?.product?.name}</span><span className="text-slate-600 text-right">{amountText(r.actualQuantity, r.recipe?.product?.unit)} · {when(r.completedAt)}</span></li>)}
          </ul>
        </section>
      )}
      {starting && <StartBatch onClose={() => setStarting(false)} onDone={r => { setStarting(false); setMessage(`${r.batchNumber} started. Press “Finish batch” when it is ready.`); load(); }} />}
      {counting && <ReceiveModal issue={counting} onClose={() => setCounting(null)} onDone={m => { setCounting(null); setMessage(m); load(); }} />}
      {finishing && <FinishBatch run={finishing} onClose={() => setFinishing(null)} onDone={m => { setFinishing(null); setMessage(m); load(); }} />}
    </div>
  );
};

const StartBatch: React.FC<{ onClose: () => void; onDone: (r: ProductionRun) => void }> = ({ onClose, onDone }) => {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [id, setId] = useState('');
  const [qty, setQty] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { ManufacturingService.getRecipes().then(setRecipes).catch(e => setError(errorText(e))); }, []);
  const recipe = recipes?.find(r => r.id === id);
  const need = useMemo(() => {
    const m = new Map<string, { name: string; unit: string; need: number; have: number }>();
    for (const i of recipe?.items || []) {
      const row = m.get(i.componentProductId) || { name: i.componentProduct?.name || '', unit: i.componentProduct?.unit || '', need: 0, have: i.componentProduct?.productionStock || 0 };
      row.need += i.quantity * (Number(qty) || 0) / (recipe!.outputYield || 1);
      m.set(i.componentProductId, row);
    }
    return [...m.values()];
  }, [recipe, qty]);
  const short = need.filter(n => n.need > n.have + 0.0005);
  const save = async () => {
    try { setBusy(true); setError(null); onDone(await ManufacturingService.createProductionRun({ recipeId: id, targetQuantity: Number(qty) })); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title="Start a batch" onClose={onClose}
      footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="button" disabled={busy || !recipe || !(Number(qty) > 0) || short.length > 0} onClick={save} className={primary}>{busy ? 'Starting…' : 'Start batch'}</button></>}>
      {recipes && !recipes.length && <p className="text-sm text-slate-600">There are no recipes yet. A manager can add them in Recipes &amp; Costs.</p>}
      <label className="block"><span className="block text-sm font-bold text-slate-700 mb-1.5">What are you making?</span>
        <select value={id} onChange={e => { setId(e.target.value); setQty(String(recipes?.find(r => r.id === e.target.value)?.outputYield || '')); }} className={field}>
          <option value="">Choose…</option>
          {(recipes || []).map(r => <option key={r.id} value={r.id}>{r.product?.name || r.name}</option>)}
        </select>
      </label>
      {recipe && <label className="block"><span className="block text-sm font-bold text-slate-700 mb-1.5">How many? ({recipe.product?.unit})</span>
        <input type="text" inputMode="numeric" value={qty} onChange={e => /^\d*$/.test(e.target.value) && setQty(e.target.value)} className={`${field} h-14 text-xl font-bold`} /></label>}
      {recipe && Number(qty) > 0 && (
        <div><p className="text-sm font-bold text-slate-700 mb-1">Ingredients needed</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {need.map(n => <li key={n.name} className={`py-2 flex justify-between gap-3 ${short.includes(n) ? 'text-rose-700 font-bold' : 'text-slate-700'}`}><span>{n.name}</span><span className="text-right">{amountText(n.need, n.unit)}{short.includes(n) ? ` (only ${amountText(n.have, n.unit)} here)` : ''}</span></li>)}
          </ul></div>
      )}
      <ErrorBox text={short.length ? 'There are not enough ingredients in production. Make less, or ask the owner to send more.' : error} />
    </Dialog>
  );
};

const FinishBatch: React.FC<{ run: ProductionRun; onClose: () => void; onDone: (m: string) => void }> = ({ run, onClose, onDone }) => {
  const [made, setMade] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = run.recipe?.product?.unit || '';
  const diff = made === '' ? 0 : Number(made) - run.targetQuantity;
  const save = async () => {
    try {
      setBusy(true); setError(null);
      const r = await ManufacturingService.completeProductionRun(run.id, { actualQuantity: Number(made), notes: note.trim() || undefined });
      onDone(r.status === 'COMPLETED' ? `${run.batchNumber} finished. ${made} ${unit} ${run.recipe?.product?.isFilling ? 'are now in Production Stock' : 'added to Main Stock'}.` : `${run.batchNumber}: a manager has to approve the quantity. It is added to stock after that.`);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title="Finish batch" text={`${run.recipe?.product?.name} · plan: ${run.targetQuantity} ${unit}`} onClose={onClose}
      footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="button" disabled={busy || made === '' || (diff !== 0 && note.trim().length < 3)} onClick={save} className={primary}>{busy ? 'Saving…' : diff ? 'Send' : 'Finish batch'}</button></>}>
      <div className="flex items-center justify-between gap-3"><span className="text-base font-bold text-slate-900 flex items-center gap-2"><ChefHat className="w-5 h-5 text-blue-600" /> How many good ones were made?</span><CountInput label="Quantity made" value={made} onChange={setMade} autoFocus /></div>
      {diff !== 0 && <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-3"><p className="text-sm font-bold text-amber-900">That is {Math.abs(diff)} {diff < 0 ? 'less' : 'more'} than the plan. What happened?</p>
        <ReasonPicker label="What happened" value={note} onChange={setNote} options={diff < 0 ? ['Some were burnt', 'Broken or bad shape', 'Used for tasting', 'Dough was less'] : ['Made smaller pieces', 'Dough was more']} /></div>}
      <ErrorBox text={error} />
    </Dialog>
  );
};
