import React, { useMemo, useState } from 'react';
import { AlertCircle, RotateCcw, X } from 'lucide-react';
import { Lorry } from '../types';
import { LorryService } from '../services/api';
import { QtyInput } from './QtyInput';

const roundQ = (n: number) => Math.round(n * 1000) / 1000;

interface Props {
  outlet: Lorry;
  onClose: () => void;
  onDone: (result: { returnedUnits: number; condition: 'GOOD' | 'SPOILED'; vehicleNumber: string }) => void;
}

/** Take stock out of an outlet: good items go back to the warehouse, spoiled items go to damaged stock. */
export const OutletReturnModal: React.FC<Props> = ({ outlet, onClose, onDone }) => {
  const [condition, setCondition] = useState<'GOOD' | 'SPOILED'>('SPOILED');
  const [qty, setQty] = useState<Record<string, { reg: number; free: number }>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(
    () => (outlet.lorryStocks || [])
      .filter(s => (s.quantity || 0) > 0 || (s.freeQuantity || 0) > 0)
      .sort((a, b) => a.product.name.localeCompare(b.product.name)),
    [outlet]
  );
  const set = (id: string, key: 'reg' | 'free', v: number) =>
    setQty(prev => ({ ...prev, [id]: { ...(prev[id] || { reg: 0, free: 0 }), [key]: v } }));
  const chosen = rows.map(s => ({ s, q: qty[s.productId] || { reg: 0, free: 0 } })).filter(x => x.q.reg > 0 || x.q.free > 0);
  const total = roundQ(chosen.reduce((sum, x) => sum + x.q.reg + x.q.free, 0));
  const spoiled = condition === 'SPOILED';

  const submit = async () => {
    setError(null);
    try {
      setSaving(true);
      onDone(await LorryService.returnStock(outlet.id, {
        condition,
        items: chosen.map(x => ({ productId: x.s.productId, quantity: x.q.reg, freeQuantity: x.q.free })),
        notes: reason.trim() || undefined
      }));
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Could not save the return.');
    } finally {
      setSaving(false);
    }
  };

  const input = 'h-10 bg-white border border-slate-200 rounded-xl px-3 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500';
  const choice = (value: 'GOOD' | 'SPOILED', title: string, detail: string) => (
    <button
      type="button"
      aria-pressed={condition === value}
      onClick={() => setCondition(value)}
      className={`text-left p-3 rounded-xl border transition cursor-pointer ${condition === value ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500' : 'border-slate-200 hover:border-slate-300'}`}
    >
      <span className="block text-sm font-bold text-slate-900">{title}</span>
      <span className="block text-xs text-slate-500 mt-0.5">{detail}</span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">Return or spoiled stock: {outlet.vehicleNumber}</h3>
            <p className="text-xs text-slate-500 mt-0.5">Enter what is leaving the outlet. Everything else stays there for sale.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {choice('SPOILED', 'Spoiled', 'Can’t be sold. Goes to damaged stock.')}
            {choice('GOOD', 'Good condition', 'Goes back to the warehouse to sell again.')}
          </div>

          {rows.length === 0 && <p className="text-center py-8 text-sm text-slate-500">This outlet has no stock.</p>}
          <div className="divide-y divide-slate-100">
            {rows.map(s => {
              const q = qty[s.productId] || { reg: 0, free: 0 };
              return (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">{s.product.name}</div>
                    <div className="text-xs text-slate-500">
                      At outlet: {s.quantity}{(s.freeQuantity || 0) > 0 ? ` + ${s.freeQuantity} free` : ''} {s.product.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <QtyInput unit={s.product.unit} value={q.reg} placeholder="0" disabled={(s.quantity || 0) <= 0} aria-label={`Quantity: ${s.product.name}`}
                      onValueChange={v => set(s.productId, 'reg', Math.min(v, s.quantity || 0))} className={`${input} w-24`} />
                    {(s.freeQuantity || 0) > 0 && (
                      <label className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        Free
                        <QtyInput unit={s.product.unit} value={q.free} placeholder="0" aria-label={`Free quantity: ${s.product.name}`}
                          onValueChange={v => set(s.productId, 'free', Math.min(v, s.freeQuantity || 0))} className={`${input} w-20`} />
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <label className="block">
            <span className="block text-xs font-bold text-slate-600 mb-1.5">Reason (optional)</span>
            <input type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Stale bread"
              className="w-full h-10 bg-white border border-slate-200 rounded-xl px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
          </label>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-rose-800 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 p-4 sm:p-5 border-t border-slate-100">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer">Cancel</button>
          <button type="button" onClick={submit} disabled={saving || total <= 0}
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">
            <RotateCcw className="w-4 h-4" />
            {saving ? 'Saving...' : total <= 0 ? 'Enter a quantity' : spoiled ? `Record ${total} as spoiled` : `Return ${total} to warehouse`}
          </button>
        </div>
      </div>
    </div>
  );
};
