import React, { useState } from 'react';
import { AuthService } from '../../services/api';
import { Dialog, ErrorBox, errorText, field, plain, primary } from './ui';

export const ChangePasswordModal: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const [now, setNow] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== again) { setError('The two new passwords are not the same.'); return; }
    try {
      setBusy(true);
      setError(null);
      await AuthService.changePassword(now, next);
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const box = (label: string, value: string, set: (v: string) => void, auto: string) => (
    <label className="block">
      <span className="block text-sm font-bold text-slate-700 mb-1.5">{label}</span>
      <input type="password" required autoComplete={auto} value={value} onChange={e => set(e.target.value)} className={field} />
    </label>
  );
  return (
    <form onSubmit={save}>
      <Dialog title="Change my password" text="Use at least 6 letters or numbers." onClose={onClose}
        footer={<><button type="button" onClick={onClose} className={plain}>Cancel</button><button type="submit" disabled={busy} className={primary}>{busy ? 'Saving…' : 'Save password'}</button></>}>
        <ErrorBox text={error} />
        {box('Current password', now, setNow, 'current-password')}
        {box('New password', next, setNext, 'new-password')}
        {box('New password again', again, setAgain, 'new-password')}
      </Dialog>
    </form>
  );
};
