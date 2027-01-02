import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { allowsDecimalQty, isGramUnit, isWeightUnit } from '../../utils/weightUnits';

/** Shared pieces of the control screens, so every screen looks and works the same. */
export const field = 'w-full h-12 bg-white border border-slate-300 rounded-xl px-3.5 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500';
export const btn = 'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl text-sm font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const primary = `${btn} bg-blue-600 hover:bg-blue-700 text-white`;
export const plain = `${btn} bg-white hover:bg-slate-50 text-slate-700 border border-slate-300`;

export const errorText = (e: any, fallback = 'Something went wrong. Please try again.') =>
  e?.response?.data?.error || (!e?.response && e?.request ? 'No internet connection. Please try again when you are online.' : fallback);

export const when = (v?: string | null) =>
  v ? new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '';
export const clock = (v?: string | null) => (v ? new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: true }) : '');
export const hoursText = (minutes: number) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
export const qtyText = (n: number) => String(Math.round(n * 1000) / 1000);

/** Short weights that are easy to read: 6000 g is "6 Kg", 0.5 Kg is "500 g". */
export const amountText = (n: number, unit?: string) => {
  if (!isWeightUnit(unit)) return `${qtyText(n)} ${unit || ''}`.trim();
  const grams = isGramUnit(unit) ? n : n * 1000;
  return Math.abs(grams) >= 1000 ? `${qtyText(grams / 1000)} Kg` : `${qtyText(grams)} g`;
};

export const ErrorBox: React.FC<{ text?: string | null }> = ({ text }) =>
  text ? (
    <div role="alert" className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-rose-800 text-sm font-medium">
      <AlertCircle className="w-5 h-5 shrink-0" />
      <span>{text}</span>
    </div>
  ) : null;

export const Pill: React.FC<{ tone: 'amber' | 'green' | 'red' | 'grey' | 'blue'; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${{
    amber: 'bg-amber-100 text-amber-800', green: 'bg-emerald-100 text-emerald-800', red: 'bg-rose-100 text-rose-800', grey: 'bg-slate-100 text-slate-600', blue: 'bg-blue-100 text-blue-800'
  }[tone]}`}>{children}</span>
);

export const Empty: React.FC<{ title: string; text?: string }> = ({ title, text }) => (
  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
    <p className="text-base font-bold text-slate-800">{title}</p>
    {text && <p className="text-sm text-slate-500 mt-1">{text}</p>}
  </div>
);

export const PageHead: React.FC<{ title: string; text: string; children?: React.ReactNode }> = ({ title, text, children }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
      <p className="text-sm text-slate-500 mt-0.5">{text}</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>
);

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="flex gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-fit overflow-x-auto" role="tablist">
      {items.map(t => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={`flex-1 sm:flex-none min-h-[40px] px-4 rounded-lg text-sm font-bold whitespace-nowrap transition cursor-pointer ${value === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
          {t.label}{t.count ? <span className="ml-2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-xs">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export const Dialog: React.FC<{ title: string; text?: string; onClose?: () => void; footer?: React.ReactNode; wide?: boolean; children: React.ReactNode }> = ({ title, text, onClose, footer, wide, children }) => (
  <div className="fixed inset-0 z-[70] bg-slate-900/60 flex items-end sm:items-center justify-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-label={title}>
    <div className={`bg-white rounded-t-3xl sm:rounded-3xl w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'} max-h-[94vh] flex flex-col shadow-2xl`}>
      <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          {text && <p className="text-sm text-slate-500 mt-0.5">{text}</p>}
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto p-5 space-y-4">{children}</div>
      {footer && <div className="flex items-center justify-end gap-2 p-4 border-t border-slate-100">{footer}</div>}
    </div>
  </div>
);

/** A count box. Empty means "not counted yet", which is different from 0. */
export const CountInput: React.FC<{ value: string; onChange: (v: string) => void; unit?: string; label: string; decimal?: boolean; autoFocus?: boolean }> = ({ value, onChange, unit, label, decimal, autoFocus }) => (
  <input
    type="text" inputMode={decimal || allowsDecimalQty(unit) ? 'decimal' : 'numeric'} autoComplete="off" aria-label={label} value={value} placeholder="Count" autoFocus={autoFocus}
    onChange={e => {
      const t = e.target.value.replace(',', '.').trim();
      if ((decimal || allowsDecimalQty(unit) ? /^\d*\.?\d{0,3}$/ : /^\d*$/).test(t)) onChange(t);
    }}
    className="w-28 h-12 text-center bg-white border border-slate-300 rounded-xl text-lg font-bold text-slate-900 placeholder:text-sm placeholder:font-medium placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
  />
);

/**
 * Count box for ingredients. Weights can be typed in Kg or g, whatever the item is stored in,
 * so nobody sends 5 g of sugar when they mean 5 Kg. The value is always in the item's own unit.
 */
export const AmountInput: React.FC<{ value: string; onChange: (v: string) => void; unit: string; label: string; placeholder?: string; disabled?: boolean }> = ({ value, onChange, unit, label, placeholder = 'Count', disabled }) => {
  const weight = isWeightUnit(unit);
  const [inKg, setInKg] = useState(true);
  const factor = !weight ? 1 : isGramUnit(unit) ? (inKg ? 1000 : 1) : inKg ? 1 : 0.001;
  const toBase = (t: string) => (t === '' || t === '.' ? '' : String(Math.round(Number(t) * factor * 1000) / 1000));
  const [text, setText] = useState(value === '' ? '' : qtyText(Number(value) / factor));
  useEffect(() => { if (toBase(text) !== value) setText(value === '' ? '' : qtyText(Number(value) / factor)); }, [value]);
  return (
    <span className="flex items-center gap-2 shrink-0">
      <input type="text" inputMode="decimal" autoComplete="off" aria-label={label} value={text} placeholder={placeholder} disabled={disabled}
        onChange={e => { const t = e.target.value.replace(',', '.').trim(); if (/^\d*\.?\d{0,3}$/.test(t)) { setText(t); onChange(toBase(t)); } }}
        className="w-24 h-12 text-center bg-white border border-slate-300 rounded-xl text-lg font-bold text-slate-900 placeholder:text-sm placeholder:font-medium placeholder:text-slate-400 disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
      {weight ? (
        <select aria-label={`${label}: Kg or g`} value={inKg ? 'kg' : 'g'} disabled={disabled}
          onChange={e => { const kg = e.target.value === 'kg'; setInKg(kg); const f = isGramUnit(unit) ? (kg ? 1000 : 1) : kg ? 1 : 0.001; onChange(text === '' || text === '.' ? '' : String(Math.round(Number(text) * f * 1000) / 1000)); }}
          className="h-12 w-[62px] px-1.5 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-700 cursor-pointer">
          <option value="kg">Kg</option><option value="g">g</option>
        </select>
      ) : <span className="w-[62px] text-sm font-semibold text-slate-600 break-words">{unit}</span>}
    </span>
  );
};

export const MoneyInput: React.FC<{ value: string; onChange: (v: string) => void; label: string; placeholder?: string }> = ({ value, onChange, label, placeholder = '0.00' }) => (
  <input type="text" inputMode="decimal" autoComplete="off" aria-label={label} value={value} placeholder={placeholder}
    onChange={e => { const t = e.target.value.replace(/,/g, '').trim(); if (/^\d*\.?\d{0,2}$/.test(t)) onChange(t); }}
    className={`${field} h-14 text-xl font-bold`} />
);

/** Ready-made answers, so most people never have to type. */
export const ReasonPicker: React.FC<{ value: string; onChange: (v: string) => void; options: string[]; label: string }> = ({ value, onChange, options, label }) => (
  <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {options.map(o => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)}
          className={`min-h-[40px] px-3.5 rounded-full text-sm font-semibold border transition cursor-pointer ${value === o ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'}`}>
          {o}
        </button>
      ))}
    </div>
    <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder="Or write it here" aria-label={label} className={field} />
  </div>
);
