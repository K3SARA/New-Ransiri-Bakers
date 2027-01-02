import React, { useCallback, useEffect, useState } from 'react';
import { Clock, LogOut, PackageCheck, Play, ShoppingBag } from 'lucide-react';
import { ControlService } from '../../services/api';
import { OfflineCache, OfflineQueue, generateBillClientRef, isNetworkError } from '../../services/offlineSync';
import { useCurrency } from '../../context/CurrencyContext';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { User } from '../../types';
import { ControlMe, Shift, StockIssue } from '../../types/controls';
import { DayCloseWizard } from './DayCloseWizard';
import { ReceiveModal, issueFrom } from './ReceiveModal';
import { Dialog, ErrorBox, MoneyInput, clock, errorText, field, plain, primary } from './ui';

/** The cashier's shift, kept on the device too so selling works without internet. */
export function useShift(user: User) {
  const key = `shift_${user.id}`;
  const [me, setMe] = useState<ControlMe | null>(() => OfflineCache.load<ControlMe | null>(key, null));
  const [error, setError] = useState<string | null>(null);
  const keep = useCallback((m: ControlMe) => { setMe(m); OfflineCache.save(key, m); }, [key]);
  const refresh = useCallback(async () => {
    try {
      const m = await ControlService.me();
      // A shift started without internet is not on the server yet
      const waiting = OfflineQueue.getAll().some(q => q.type === 'SHIFT_START');
      if (!waiting || m.shift) keep(m);
      setError(null);
    } catch (e) {
      if (!isNetworkError(e)) setError(errorText(e));
      else setMe(m => m || { shift: null, deliveries: 0, countDrawer: true, lastCashLeft: null });
    }
  }, [keep]);
  useEffect(() => { refresh(); }, [refresh]);
  useLiveRefresh(refresh, { pollInterval: 30000 });
  return { me, keep, refresh, error };
}

/** First thing the cashier sees: start the shift (and count the drawer, once a day). */
export const ShiftStart: React.FC<{ user: User; me: ControlMe; error?: string | null; onStarted: (m: ControlMe) => void; onLogout: () => void }> = ({ user, me, error: loadError, onStarted, onLogout }) => {
  const { formatMoney } = useCurrency();
  const [cash, setCash] = useState('');
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gap = me.countDrawer && me.lastCashLeft != null && cash !== '' ? Math.round((Number(cash) - me.lastCashLeft) * 100) / 100 : 0;

  const start = async () => {
    if (gap && !asked) { setAsked(true); return; }
    const payload = { openingCash: me.countDrawer ? Number(cash) || 0 : undefined, reason: reason.trim() || undefined, startedAt: new Date().toISOString(), clientRef: generateBillClientRef() };
    try {
      setBusy(true);
      setError(null);
      const shift = await ControlService.startShift(payload);
      onStarted({ ...me, shift, countDrawer: false });
    } catch (e) {
      if (isNetworkError(e)) {
        OfflineQueue.enqueue({ type: 'SHIFT_START', payload, label: 'Shift start' });
        onStarted({ ...me, countDrawer: false, shift: { id: 'offline', userId: user.id, userName: user.fullName, status: 'OPEN', startedAt: payload.startedAt, minutes: 0, openingCash: payload.openingCash || 0 } as Shift });
      } else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[#F1F3F6] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-xl border border-slate-200 w-full max-w-md p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-sm text-slate-500">{user.lorry?.vehicleNumber || 'No outlet'}</p>
          <h1 className="text-2xl font-bold text-slate-900">Hello, {user.fullName.split(' ')[0]}</h1>
          <p className="text-base text-slate-600 mt-1">Start your shift to begin selling.</p>
        </div>
        {me.noOutlet ? <ErrorBox text="Your login has no outlet yet. Please ask the owner to choose your outlet." /> : (
          <>
            {me.countDrawer && (
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">Count the cash in the drawer now</span>
                <MoneyInput label="Cash in the drawer" value={cash} onChange={v => { setCash(v); setAsked(false); }} placeholder="Type 0 if it is empty" />
              </label>
            )}
            {asked && gap !== 0 && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-2">
                <p className="text-sm font-bold text-amber-900">{formatMoney(me.lastCashLeft || 0)} was left last time. You have {formatMoney(Math.abs(gap))} {gap < 0 ? 'less' : 'more'}.</p>
                <p className="text-sm text-amber-900">Count again. If it is still different, press Start. The manager will be told.</p>
                <input type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder="What happened? (if you know)" aria-label="What happened" className={field} />
              </div>
            )}
            <ErrorBox text={error || loadError} />
            <button type="button" onClick={start} disabled={busy || (me.countDrawer && cash === '')} className={`${primary} w-full min-h-[56px] text-base`}>
              <Play className="w-5 h-5" /> {busy ? 'Starting…' : 'Start my shift'}
            </button>
          </>
        )}
        <button type="button" onClick={onLogout} className={`${plain} w-full`}><LogOut className="w-4 h-4" /> Log out</button>
      </div>
    </div>
  );
};

/** Everything about the shift in one place: deliveries to count, close the day, go home. */
export const ShiftSheet: React.FC<{ me: ControlMe; unsentBills: number; onClose: () => void; onChanged: () => void }> = ({ me, unsentBills, onClose, onChanged }) => {
  const [issues, setIssues] = useState<StockIssue[] | null>(null);
  const [counting, setCounting] = useState<StockIssue | null>(null);
  const [closing, setClosing] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => ControlService.issues('OPEN').then(r => { setIssues(r); setError(null); }).catch(e => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  const others = me.othersWorking || [];
  const end = async () => {
    if (!window.confirm('End your shift now?')) return;
    try { await ControlService.endShift(); onChanged(); onClose(); } catch (e) { setError(errorText(e)); }
  };
  if (counting) return <ReceiveModal issue={counting} onClose={() => setCounting(null)} onDone={(text, ok) => { setCounting(null); setMessage({ text, ok }); load(); onChanged(); }} />;
  if (closing) return <DayCloseWizard unsentBills={unsentBills} onClose={() => setClosing(false)} onDone={() => { onChanged(); onClose(); }} onReceive={() => setClosing(false)} />;
  return (
    <Dialog title="My shift" text={me.shift ? `Started at ${clock(me.shift.startedAt)}` : undefined} onClose={onClose}>
      {message && <p className={`p-3.5 rounded-xl border text-sm font-medium ${message.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>{message.text}</p>}
      <ErrorBox text={error} />
      <section className="space-y-2">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2"><PackageCheck className="w-5 h-5 text-blue-600" /> Deliveries</h3>
        {issues && !issues.length && <p className="text-sm text-slate-500">No delivery is waiting.</p>}
        {(issues || []).map(i => (
          <div key={i.id} className="border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div><p className="font-bold text-slate-900">From {issueFrom(i)}</p><p className="text-sm text-slate-500">{i.issueNumber} · {i.items.length} item(s) · {clock(i.issuedAt)}</p></div>
            {i.status === 'WAITING' ? <button type="button" onClick={() => setCounting(i)} className={primary}>Count</button> : <span className="text-sm font-bold text-rose-700 text-right">On hold:<br />ask the manager</span>}
          </div>
        ))}
      </section>
      <section className="pt-4 border-t border-slate-100 space-y-2">
        <button type="button" onClick={() => setClosing(true)} className={`${primary} w-full min-h-[56px] text-base`}><ShoppingBag className="w-5 h-5" /> Close the day</button>
        <p className="text-sm text-slate-500 text-center">Count the stock and the cash at the end of the day.</p>
        {others.length > 0 && (
          <>
            <button type="button" onClick={end} className={`${plain} w-full`}><Clock className="w-4 h-4" /> Only end my shift</button>
            <p className="text-sm text-slate-500 text-center">{others.join(', ')} is still working here and will close the day.</p>
          </>
        )}
      </section>
    </Dialog>
  );
};
