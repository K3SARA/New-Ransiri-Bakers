import React, { useEffect, useState } from 'react';
import { CheckCircle2, UserMinus } from 'lucide-react';
import { ControlService, HrService } from '../services/api';
import { useCurrency } from '../context/CurrencyContext';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { Employee, User } from '../types';
import { ControlRules, Problem, StaffAction } from '../types/controls';
import { Dialog, Empty, ErrorBox, MoneyInput, PageHead, Pill, Tabs, amountText, errorText, field, plain, primary, qtyText, when } from '../components/controls/ui';

interface Choice { id: string; label: string; text: string }
const RESULT: Record<string, string> = {
  RECOUNT: 'Counted again', BACK: 'Put back in stock', LOST: 'Written off as lost', APPROVE: 'Approved', SALE: 'Recorded as a sale', WRONG_COUNT: 'Counted wrong',
  FROM_MAIN: 'Came from main stock', FOUND: 'Added to the outlet', PAID: 'Money paid back', NOTE: 'Accepted with a note', EXPLAINED: 'Explained by a late bill', ACCEPT: 'Count accepted'
};

function choicesFor(p: Problem): Choice[] {
  if (p.kind === 'DELIVERY') {
    const from = p.issue?.kind === 'TRANSFER' ? p.issue.sourceName : p.issue?.kind === 'RETURN' ? 'production' : 'main stock';
    const short = (p.issue?.items || []).some(i => (i.receivedQty || 0) + (i.receivedFreeQty || 0) < i.issuedQty + i.issuedFreeQty - 0.0005);
    return [
      ...(p.issue?.status === 'BLOCKED' ? [{ id: 'RECOUNT', label: 'Count again', text: 'The receiver counts the delivery once more.' }] : []),
      { id: 'BACK', label: short ? `The missing goods are still in ${from}` : 'The count is right', text: short ? `The counted goods are accepted. The missing ones go back to ${from} in the system.` : `The extra goods are taken off ${from} and accepted.` },
      ...(short ? [{ id: 'LOST', label: 'The missing goods are lost or broken', text: 'The counted goods are accepted. The missing ones are written off as a loss.' }] : [])
    ];
  }
  if (p.kind === 'OUTPUT') return [
    { id: 'APPROVE', label: `Accept ${p.run?.reportedQuantity ?? ''}`, text: 'This quantity is added to stock.' },
    { id: 'RECOUNT', label: 'Count again', text: 'The batch opens again so the right number can be entered.' }
  ];
  if (p.kind === 'PRODUCTION') return [
    { id: 'ACCEPT', label: 'The count is right', text: 'Production Stock changes to what was counted. Missing ingredients are recorded as a loss.' },
    { id: 'RECOUNT', label: 'Count again', text: 'Stock does not change. Ask production to count once more.' }
  ];
  if (p.kind === 'STOCK' && p.quantity < 0) return [
    { id: 'SALE', label: 'It was sold', text: 'Makes a bill for that day and updates sales and cash.' },
    { id: 'BACK', label: 'It came back to main stock', text: 'Moves the goods from the outlet to main stock.' },
    { id: 'WRONG_COUNT', label: 'It was counted wrong', text: 'The goods are at the outlet. Stock does not change.' },
    { id: 'LOST', label: 'It is lost or spoiled', text: 'Takes the goods off stock and records the loss.' }
  ];
  if (p.kind === 'STOCK') return [
    { id: 'WRONG_COUNT', label: 'It was counted wrong', text: 'Stock does not change.' },
    { id: 'FROM_MAIN', label: 'It came from main stock', text: 'Takes the extra off main stock and adds it to the outlet.' },
    { id: 'FOUND', label: 'It is really extra', text: 'Adds the extra goods to the outlet.' }
  ];
  return [
    ...(p.amount < 0 && p.close ? [{ id: 'PAID', label: 'The money was paid back', text: 'Adds the money to that day’s cash.' }] : []),
    { id: 'NOTE', label: 'Accept it with a note', text: 'The difference stays in the reports. Nothing else changes.' }
  ];
}

/** One list of everything that did not match. Nothing changes until a manager decides here. */
export const NeedsAttention: React.FC<{ isActive?: boolean; user: User }> = ({ isActive }) => {
  const { formatMoney } = useCurrency();
  const [tab, setTab] = useState<'OPEN' | 'STAFF' | 'CLOSED'>('OPEN');
  const [list, setList] = useState<Problem[] | null>(null);
  const [closed, setClosed] = useState<Problem[]>([]);
  const [actions, setActions] = useState<StaffAction[]>([]);
  const [settling, setSettling] = useState<Problem | null>(null);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    try {
      const [o, a, c] = await Promise.all([ControlService.problems('OPEN'), ControlService.staffActions(), tab === 'CLOSED' ? ControlService.problems('CLOSED') : Promise.resolve(closed)]);
      setList(o); setActions(a); setClosed(c);
    } catch (e) { setError(errorText(e)); }
  };
  useEffect(() => { load(); }, [tab]);
  useLiveRefresh(load, { isActive });
  const decide = async (a: StaffAction, approve: boolean) => {
    if (!window.confirm(approve ? `Approve this ${a.type === 'DEDUCTION' ? `deduction of ${formatMoney(a.amount)}` : 'warning'} for ${a.employeeName}?` : `Reject this for ${a.employeeName}?`)) return;
    try { await ControlService.decideStaffAction(a.id, approve); setError(null); load(); } catch (e) { setError(errorText(e)); }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-5xl">
      <PageHead title="Needs Attention" text="Things that did not match. Stock and cash change only after you decide.">
        {tab === 'STAFF' && <button type="button" onClick={() => setAdding(true)} className={primary}><UserMinus className="w-4 h-4" /> Add a warning</button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ id: 'OPEN', label: 'To decide', count: list?.length }, { id: 'STAFF', label: 'Staff warnings', count: actions.filter(a => a.status === 'WAITING').length }, { id: 'CLOSED', label: 'Decided' }]} />
      {message && <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex gap-2.5 text-sm font-medium text-emerald-900"><CheckCircle2 className="w-5 h-5 shrink-0" />{message}</div>}
      <ErrorBox text={error} />

      {tab === 'OPEN' && list && !list.length && <Empty title="Everything is in order" text="Nothing needs your decision now." />}
      {tab === 'CLOSED' && !closed.length && <Empty title="Nothing has been decided yet" />}
      {tab !== 'STAFF' && (
        <ul className="space-y-3">
          {(tab === 'OPEN' ? list || [] : closed).map(p => (
            <li key={p.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm text-slate-500">{p.place} · {when(p.createdAt)}</p>
                <p className="text-lg font-bold text-slate-900"><Headline p={p} money={formatMoney} /></p>
                <p className="text-sm text-slate-700">{p.userName} said: “{p.staffReason || 'no reason given'}”</p>
                {p.status === 'CLOSED' && <p className="text-sm text-slate-700"><b>{RESULT[p.resolution || ''] || p.resolution}</b> by {p.resolvedByName}, {when(p.resolvedAt)}: {p.managerNote}</p>}
              </div>
              {p.status === 'OPEN' && <button type="button" onClick={() => { setSettling(p); setMessage(null); }} className={`${primary} shrink-0`}>Decide</button>}
            </li>
          ))}
        </ul>
      )}

      {tab === 'STAFF' && (
        <>
          {!actions.length && <Empty title="No warnings" text="You can add one here, or while deciding a problem." />}
          <ul className="space-y-3">
            {actions.map(a => (
              <li key={a.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-lg font-bold text-slate-900">{a.employeeName}: {a.type === 'DEDUCTION' ? `deduct ${formatMoney(a.amount)}` : 'warning'}</p>
                  <p className="text-sm text-slate-700">{a.reason}</p>
                  <p className="text-sm text-slate-500">Asked by {a.createdByName}, {when(a.createdAt)}{a.decidedByName ? ` · decided by ${a.decidedByName}` : ''}</p>
                </div>
                {a.status === 'WAITING'
                  ? <div className="flex gap-2"><button type="button" onClick={() => decide(a, false)} className={plain}>Reject</button><button type="button" onClick={() => decide(a, true)} className={primary}>Approve</button></div>
                  : <Pill tone={a.status === 'REJECTED' ? 'grey' : a.status === 'APPLIED' ? 'green' : 'blue'}>{a.status === 'REJECTED' ? 'Rejected' : a.status === 'APPLIED' ? 'On the payslip' : a.type === 'DEDUCTION' ? 'Approved: next payslip' : 'Approved'}</Pill>}
              </li>
            ))}
          </ul>
        </>
      )}
      {settling && <DecideModal p={settling} onClose={() => setSettling(null)} onDone={m => { setSettling(null); setMessage(m); load(); }} />}
      {adding && <WarningModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
    </div>
  );
};

const Headline: React.FC<{ p: Problem; money: (n: number) => string }> = ({ p, money }) => {
  if (p.kind === 'STOCK') return <>{p.productName}: {qtyText(Math.abs(p.quantity))} {p.unit} {p.quantity < 0 ? 'missing' : 'extra'} ({money(Math.abs(p.amount))})</>;
  if (p.kind === 'CASH') return <>Cash: {money(Math.abs(p.amount))} {p.amount < 0 ? 'missing' : 'too much'}</>;
  if (p.kind === 'OUTPUT') return <>{p.productName}: planned {p.run?.targetQuantity}, made {p.run?.reportedQuantity ?? qtyText((p.run?.targetQuantity || 0) + p.quantity)}</>;
  if (p.kind === 'PRODUCTION') {
    const n = (p.issue?.items || []).filter(i => Math.abs((i.receivedQty || 0) - i.issuedQty) > 0.0005).length;
    return <>Production count: {n} ingredient{n === 1 ? '' : 's'} different ({money(Math.abs(p.amount))})</>;
  }
  return <>Delivery {p.issue?.issueNumber} does not match</>;
};

type Staff = { type: '' | 'WARNING' | 'DEDUCTION'; employeeId: string; amount: string; reason: string };
const StaffFields: React.FC<{ value: Staff; onChange: (v: Staff) => void; employees: Employee[]; allowed: boolean; optional?: boolean }> = ({ value, onChange, employees, allowed, optional }) => (
  <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      {([...(optional ? [['', 'No']] : []), ['WARNING', 'Warning'], ...(allowed ? [['DEDUCTION', 'Salary deduction']] : [])] as [Staff['type'], string][]).map(([id, label]) => (
        <button key={id} type="button" aria-pressed={value.type === id} onClick={() => onChange({ ...value, type: id })} className={`min-h-[40px] px-4 rounded-full border text-sm font-semibold cursor-pointer ${value.type === id ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700'}`}>{label}</button>
      ))}
    </div>
    {value.type && <>
      <select aria-label="Staff member" value={value.employeeId} onChange={e => onChange({ ...value, employeeId: e.target.value })} className={field}>
        <option value="">Choose the staff member…</option>
        {employees.map(e => <option key={e.id} value={e.id}>{e.fullName}</option>)}
      </select>
      {value.type === 'DEDUCTION' && <MoneyInput label="Amount to deduct" placeholder="Amount to deduct" value={value.amount} onChange={v => onChange({ ...value, amount: v })} />}
      <input type="text" aria-label="Reason" placeholder="Reason" value={value.reason} onChange={e => onChange({ ...value, reason: e.target.value })} className={field} />
      <p className="text-sm text-slate-500">It is used only after it is approved in “Staff warnings”.</p>
    </>}
  </div>
);
const staffReady = (s: Staff) => !s.type || (!!s.employeeId && s.reason.trim().length >= 3 && (s.type !== 'DEDUCTION' || Number(s.amount) > 0));
function useStaffData() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [rules, setRules] = useState<ControlRules | null>(null);
  useEffect(() => {
    HrService.getEmployees({ status: 'ACTIVE' }).then(setEmployees).catch(() => undefined);
    ControlService.rules().then(setRules).catch(() => undefined);
  }, []);
  return { employees, allowed: !!rules?.deductionsAllowed };
}

const DecideModal: React.FC<{ p: Problem; onClose: () => void; onDone: (m: string) => void }> = ({ p, onClose, onDone }) => {
  const { formatMoney } = useCurrency();
  const { employees, allowed } = useStaffData();
  const [action, setAction] = useState('');
  const [note, setNote] = useState('');
  const [staff, setStaff] = useState<Staff>({ type: '', employeeId: p.employeeId || '', amount: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    try {
      setBusy(true); setError(null);
      await ControlService.resolve(p.id, { action, note: note.trim(), staffAction: staff.type ? { type: staff.type, employeeId: staff.employeeId, amount: Number(staff.amount) || undefined, reason: staff.reason.trim() } : undefined });
      onDone(`Saved: ${RESULT[action].toLowerCase()}.${staff.type ? ' The staff warning is waiting for approval.' : ''}`);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title="What happened?" text={`${p.place} · ${when(p.createdAt)}`} onClose={onClose} wide
      footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="button" disabled={busy || !action || note.trim().length < 3 || !staffReady(staff)} onClick={save} className={primary}>{busy ? 'Saving…' : 'Save decision'}</button></>}>
      <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-1.5">
        <p className="text-base font-bold text-slate-900"><Headline p={p} money={formatMoney} /></p>
        {p.issue && <ul className="text-sm text-slate-700">{p.issue.items.map(i => {
          const sent = i.issuedQty + i.issuedFreeQty, got = (i.receivedQty || 0) + (i.receivedFreeQty || 0);
          return <li key={i.id} className={Math.abs(sent - got) > 0.0005 ? 'font-bold text-rose-700' : ''}>{i.productName}: {p.kind === 'PRODUCTION' ? 'should be' : 'sent'} {amountText(sent, i.unit)}, counted {amountText(got, i.unit)}</li>;
        })}</ul>}
        {p.kind === 'CASH' && p.close && <p className="text-sm text-slate-700">There should be {formatMoney(p.close.expectedCash)}. Counted {formatMoney(p.close.countedCash)}.</p>}
        <p className="text-sm text-slate-700">{p.userName} said: “{p.staffReason || 'no reason given'}”</p>
        {p.close?.notes && <p className="text-sm text-slate-500">{p.close.notes}</p>}
      </div>
      <div className="space-y-2" role="radiogroup" aria-label="Decision">
        {choicesFor(p).map(c => (
          <button key={c.id} type="button" role="radio" aria-checked={action === c.id} onClick={() => setAction(c.id)}
            className={`w-full text-left p-4 rounded-2xl border transition cursor-pointer ${action === c.id ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-300 hover:border-slate-400'}`}>
            <span className="block text-base font-bold text-slate-900">{c.label}</span>
            <span className="block text-sm text-slate-600 mt-0.5">{c.text}</span>
          </button>
        ))}
      </div>
      <label className="block"><span className="block text-sm font-bold text-slate-700 mb-1.5">Your note</span><input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="Write shortly how you checked it" className={field} /></label>
      <div><p className="text-sm font-bold text-slate-700 mb-2">Warn a staff member?</p><StaffFields optional value={staff} onChange={setStaff} employees={employees} allowed={allowed} /></div>
      <ErrorBox text={error} />
    </Dialog>
  );
};

const WarningModal: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const { employees, allowed } = useStaffData();
  const [staff, setStaff] = useState<Staff>({ type: 'WARNING', employeeId: '', amount: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    try { setBusy(true); setError(null); await ControlService.addStaffAction({ type: staff.type, employeeId: staff.employeeId, amount: Number(staff.amount) || undefined, reason: staff.reason.trim() }); onDone(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title="Add a warning" onClose={onClose} footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="button" disabled={busy || !staffReady(staff)} onClick={save} className={primary}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <StaffFields value={staff} onChange={setStaff} employees={employees} allowed={allowed} />
      {!allowed && <p className="text-sm text-slate-500">Salary deductions are turned off. The owner can turn them on in Outlets &amp; Settings.</p>}
      <ErrorBox text={error} />
    </Dialog>
  );
};
