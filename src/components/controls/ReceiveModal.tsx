import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { ControlService } from '../../services/api';
import { StockIssue } from '../../types/controls';
import { printReport } from '../../utils/reportPrint';
import { AmountInput, CountInput, Dialog, ErrorBox, ReasonPicker, amountText, errorText, plain, primary, qtyText, when } from './ui';

export const issueFrom = (i: StockIssue) => (i.kind === 'TRANSFER' ? i.sourceName : i.kind === 'RETURN' ? 'Production' : 'Main stock');

/** Delivery note to hand over with the goods: the receiver writes the count next to each line. */
export const printIssue = (i: StockIssue) => printReport({
  title: `Delivery Note ${i.issueNumber}`,
  subtitle: `From: ${issueFrom(i)}    To: ${i.destName}    Sent: ${when(i.issuedAt)} by ${i.issuedByName || ''}`,
  jobName: i.issueNumber,
  tables: [{
    columns: [{ label: 'Item' }, { label: 'Unit' }, { label: 'Sent', align: 'right' }, { label: 'Free', align: 'right' }, { label: 'Counted', align: 'right' }],
    rows: i.items.map(x => [x.productName, x.unit, qtyText(x.issuedQty), x.issuedFreeQty ? qtyText(x.issuedFreeQty) : '', x.receivedQty != null ? qtyText(x.receivedQty + (x.receivedFreeQty || 0)) : '__________']),
    note: `${i.notes ? `Note: ${i.notes}.  ` : ''}Received by: ______________________    Signature: ______________________`
  }]
});

/** Count what arrived. A wrong count needs a reason, and a manager decides what happens next. */
export const ReceiveModal: React.FC<{ issue: StockIssue; onClose: () => void; onDone: (message: string, ok: boolean) => void }> = ({ issue, onClose, onDone }) => {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ingredients = issue.kind === 'PRODUCTION' || issue.kind === 'RETURN';
  const sent = (i: StockIssue['items'][0]) => Math.round((i.issuedQty + i.issuedFreeQty) * 1000) / 1000;
  const done = (id: string) => counts[id] !== undefined && counts[id] !== '' && counts[id] !== '.';
  const left = issue.items.filter(i => !done(i.id)).length;
  const wrong = issue.items.filter(i => done(i.id) && Math.abs(Number(counts[i.id]) - sent(i)) > 0.0005);

  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      const res = await ControlService.receive(issue.id, { counts: issue.items.map(i => ({ itemId: i.id, quantity: Number(counts[i.id]) })), note: note.trim() || undefined });
      onDone(
        res.matched ? `${issue.issueNumber} received. Everything matches.`
          : res.status === 'BLOCKED' ? `${issue.issueNumber} does not match. A manager has been told and will decide. These goods are on hold until then.`
            : `${issue.issueNumber} received. The difference was sent to a manager.`,
        res.matched
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Count delivery ${issue.issueNumber}`} text={`From ${issueFrom(issue)} to ${issue.destName}. Count each item and type the number.`} onClose={onClose} wide
      footer={<>
        <button type="button" onClick={onClose} className={plain}>Cancel</button>
        <button type="button" onClick={save} disabled={busy || left > 0 || (wrong.length > 0 && note.trim().length < 3)} className={primary}>
          {busy ? 'Saving…' : left > 0 ? `${left} left to count` : wrong.length ? 'Send to manager' : 'Receive goods'}
        </button>
      </>}>
      {issue.receivedNote && issue.status === 'WAITING' && <p className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900">{issue.receivedNote}</p>}
      <ul className="divide-y divide-slate-100">
        {issue.items.map(i => {
          const off = wrong.includes(i);
          return (
            <li key={i.id} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-bold text-slate-900">{i.productName}</p>
                <p className="text-sm text-slate-500">Sent: {ingredients ? amountText(sent(i), i.unit) : `${qtyText(sent(i))} ${i.unit}`}{i.issuedFreeQty > 0 ? ` (${qtyText(i.issuedFreeQty)} free)` : ''}</p>
                {off && <p className="text-sm font-bold text-rose-700">{ingredients ? amountText(Math.abs(Number(counts[i.id]) - sent(i)), i.unit) : qtyText(Math.abs(Number(counts[i.id]) - sent(i)))} {Number(counts[i.id]) < sent(i) ? 'missing' : 'too many'}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ingredients ? <AmountInput label={`Counted ${i.productName}`} unit={i.unit} value={counts[i.id] ?? ''} onChange={v => setCounts(c => ({ ...c, [i.id]: v }))} /> : <CountInput label={`Counted ${i.productName}`} unit={i.unit} decimal={!Number.isInteger(sent(i))} value={counts[i.id] ?? ''} onChange={v => setCounts(c => ({ ...c, [i.id]: v }))} />}
                <button type="button" aria-label={`${i.productName} is correct`} title="I counted it and it is correct" onClick={() => setCounts(c => ({ ...c, [i.id]: String(sent(i)) }))}
                  className={`w-12 h-12 rounded-xl border flex items-center justify-center cursor-pointer ${done(i.id) && !off ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 text-slate-400 hover:text-emerald-700 hover:border-emerald-400'}`}>
                  <Check className="w-5 h-5" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {wrong.length > 0 && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-3">
          <p className="text-sm font-bold text-rose-900">The count does not match. Please count again. If it is still different, say what happened.</p>
          <ReasonPicker label="What happened" value={note} onChange={setNote} options={['Missing in the delivery', 'Broken or damaged', 'More than written', 'I don’t know']} />
        </div>
      )}
      <ErrorBox text={error} />
    </Dialog>
  );
};
