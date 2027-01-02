import React, { useEffect, useState } from 'react';
import { ControlService } from '../../services/api';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { Shift } from '../../types/controls';
import { localYmd } from '../../utils/localDate';
import { Dialog, Empty, ErrorBox, Pill, clock, errorText, field, hoursText, plain, primary } from './ui';

/** Shifts started in the app. A forgotten one can be ended here at the right time. */
export const ShiftsPanel: React.FC<{ isActive?: boolean }> = ({ isActive }) => {
  const [from, setFrom] = useState(() => localYmd(new Date(Date.now() - 6 * 86400000)));
  const [to, setTo] = useState(() => localYmd());
  const [list, setList] = useState<Shift[] | null>(null);
  const [ending, setEnding] = useState<Shift | null>(null);
  const [at, setAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = () => ControlService.shifts(new Date(`${from}T00:00:00`).toISOString(), new Date(`${to}T23:59:59`).toISOString()).then(r => { setList(r); setError(null); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, [from, to]);
  useLiveRefresh(load, { isActive });
  const totals = new Map<string, number>();
  for (const s of list || []) totals.set(s.userName, (totals.get(s.userName) || 0) + s.minutes);
  const openEnd = (s: Shift) => {
    const d = new Date();
    setAt(`${localYmd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    setEnding(s);
  };
  const end = async () => {
    try { await ControlService.endShiftFor(ending!.id, new Date(at).toISOString()); setEnding(null); load(); } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Cashiers start and end their shift in the app, and their attendance is filled in by itself. For other staff, use the Attendance tab.</p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <input type="date" aria-label="From" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} className={`${field} w-44`} /> to
        <input type="date" aria-label="To" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} className={`${field} w-44`} />
      </div>
      {!ending && <ErrorBox text={error} />}
      {totals.size > 0 && <div className="flex flex-wrap gap-2">{[...totals].map(([n, m]) => <Pill key={n} tone="blue">{n}: {hoursText(m)}</Pill>)}</div>}
      {list && !list.length && <Empty title="No shifts in these days" />}
      {!!list?.length && (
        <ul className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {list.map(s => (
            <li key={s.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div><p className="font-bold text-slate-900">{s.userName}</p><p className="text-sm text-slate-500">{s.lorryName || 'Factory'} · {new Date(s.startedAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</p></div>
              <div className="flex items-center gap-3 text-sm text-slate-700">{clock(s.startedAt)} – {s.endedAt ? `${clock(s.endedAt)} (${hoursText(s.minutes)})` : <><Pill tone="green">Working now</Pill><button type="button" onClick={() => openEnd(s)} className={plain}>End shift</button></>}</div>
            </li>
          ))}
        </ul>
      )}
      {ending && (
        <Dialog title={`End the shift of ${ending.userName}`} text="Use this when someone forgot. Stock and cash still have to be counted in Close the Day." onClose={() => setEnding(null)}
          footer={<><button type="button" onClick={() => setEnding(null)} className={plain}>Cancel</button><button type="button" onClick={end} disabled={!at} className={primary}>End shift</button></>}>
          <label className="block"><span className="block text-sm font-bold text-slate-700 mb-1.5">When did they leave?</span><input type="datetime-local" value={at} onChange={e => setAt(e.target.value)} className={field} /></label>
          <ErrorBox text={error} />
        </Dialog>
      )}
    </div>
  );
};
