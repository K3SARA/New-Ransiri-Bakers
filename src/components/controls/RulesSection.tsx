import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, X } from 'lucide-react';
import { ControlService } from '../../services/api';
import { ControlRules } from '../../types/controls';
import { ErrorBox, errorText, field, plain } from './ui';

/** The owner's rules. Every change is saved at once. */
export const RulesSection: React.FC = () => {
  const [rules, setRules] = useState<ControlRules | null>(null);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { ControlService.rules().then(setRules).catch(e => setError(errorText(e))); }, []);
  const save = async (change: Partial<ControlRules>) => {
    try { setRules(await ControlService.saveRules(change)); setError(null); setSaved(true); setTimeout(() => setSaved(false), 2000); } catch (e) { setError(errorText(e)); }
  };
  const toggle = (k: 'consumableBlocks' | 'deductionsAllowed', title: string, text: string) => (
    <div className="flex items-start justify-between gap-4 py-4">
      <div><p className="text-sm font-bold text-slate-900">{title}</p><p className="text-sm text-slate-500 mt-0.5">{text}</p></div>
      <button type="button" role="switch" aria-checked={!!rules?.[k]} aria-label={title} disabled={!rules} onClick={() => save({ [k]: !rules![k] })}
        className={`relative w-14 h-8 rounded-full shrink-0 transition cursor-pointer ${rules?.[k] ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-all ${rules?.[k] ? 'left-7' : 'left-1'}`} /></button>
    </div>
  );
  const number = (k: 'outputTolerance' | 'normalHours', title: string, text: string, unit: string) => (
    <div className="flex items-start justify-between gap-4 py-4">
      <div><p className="text-sm font-bold text-slate-900">{title}</p><p className="text-sm text-slate-500 mt-0.5">{text}</p></div>
      <label className="flex items-center gap-2 text-sm text-slate-500 shrink-0"><input key={String(rules?.[k])} type="number" min="0" step="any" aria-label={title} defaultValue={rules?.[k] ?? 0} disabled={!rules}
        onBlur={e => Number(e.target.value) !== rules?.[k] && save({ [k]: Number(e.target.value) || 0 })} className={`${field} w-24 text-center`} />{unit}</label>
    </div>
  );
  const add = () => { if (rules && name.trim()) { save({ sections: [...rules.sections, name.trim()] }); setName(''); } };
  return (
    <div className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-7 shadow-2xs">
      <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
        <div><h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-blue-600" /> Rules</h2><p className="text-sm text-slate-500 mt-0.5">How strict the app is. Changes are saved at once.</p></div>
        {saved && <span className="text-sm font-bold text-emerald-700" role="status">Saved</span>}
      </div>
      <div className="mt-3"><ErrorBox text={error} /></div>
      <div className="divide-y divide-slate-100">
        <div className="py-4 space-y-3">
          <div><p className="text-sm font-bold text-slate-900">Sections</p><p className="text-sm text-slate-500 mt-0.5">Items are grouped by these, and supplies are given to them.</p></div>
          <div className="flex flex-wrap gap-2">
            {(rules?.sections || []).map(s => <span key={s} className="inline-flex items-center gap-1.5 pl-4 pr-2 min-h-[40px] rounded-full bg-slate-100 text-sm font-bold text-slate-800">{s}<button type="button" aria-label={`Remove ${s}`} disabled={rules!.sections.length < 2} onClick={() => window.confirm(`Remove the section “${s}”?`) && save({ sections: rules!.sections.filter(x => x !== s) })} className="p-1 rounded-full text-slate-400 hover:text-rose-700 cursor-pointer"><X className="w-4 h-4" /></button></span>)}
          </div>
          <div className="flex gap-2 max-w-sm"><input type="text" value={name} maxLength={40} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())} placeholder="New section" aria-label="New section" className={field} /><button type="button" onClick={add} disabled={!name.trim()} className={plain}><Plus className="w-4 h-4" /> Add</button></div>
        </div>
        {toggle('consumableBlocks', 'Hold supplies when the count is wrong', 'On: cleaning supplies wait for a manager, like other goods. Off: the difference is only reported.')}
        {number('outputTolerance', 'Allowed difference in a batch', 'A finished batch may differ from the plan by this much without approval.', '%')}
        {toggle('deductionsAllowed', 'Allow salary deductions', 'A deduction still has to be approved before it is on a payslip. Please check what the labour law allows first.')}
        {number('normalHours', 'Normal working day', 'Longer shifts count as overtime. 0 = overtime is entered by hand.', 'hours')}
      </div>
    </div>
  );
};
