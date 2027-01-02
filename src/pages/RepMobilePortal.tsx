import React, { useState } from 'react';
import { User, Order } from '../types';
import { RepBilling } from './RepBilling';
import { InvoiceModal } from '../components/InvoiceModal';
import { ShiftSheet, ShiftStart, useShift } from '../components/controls/CashierShift';
import { OfflineQueue } from '../services/offlineSync';

interface RepMobilePortalProps {
  user: User;
  onLogout: () => void;
}

export const RepMobilePortal: React.FC<RepMobilePortalProps> = ({ user, onLogout }) => {
  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<Order | null>(null);
  const [shiftOpen, setShiftOpen] = useState(false);
  const { me, keep, refresh, error } = useShift(user);

  if (!me) return <div className="min-h-screen w-screen flex items-center justify-center bg-[#F1F3F6] text-slate-500">{error || 'Please wait…'}</div>;
  // While the shift window is open it stays, so the cashier sees that the day is closed
  if (!me.shift && !shiftOpen) return <ShiftStart user={user} me={me} error={error} onStarted={m => { keep(m); refresh(); }} onLogout={onLogout} />;

  return (
    <div className="min-h-screen w-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] overflow-x-clip">
      {me.deliveries > 0 && (
        <button type="button" onClick={() => setShiftOpen(true)} className="w-full min-h-[48px] px-4 bg-amber-400 text-amber-950 text-sm font-bold cursor-pointer print:hidden">
          A delivery has arrived. Tap here to count it.
        </button>
      )}
      <RepBilling
        user={user}
        onLogout={onLogout}
        initialLorryId={user.lorryId || undefined}
        onViewInvoice={order => setActiveInvoiceOrder(order)}
        onOpenShift={() => setShiftOpen(true)}
        shiftBadge={me.deliveries}
      />

      {shiftOpen && <ShiftSheet me={me} unsentBills={OfflineQueue.count()} onClose={() => setShiftOpen(false)} onChanged={refresh} />}

      {activeInvoiceOrder && (
        <InvoiceModal
          order={activeInvoiceOrder}
          onClose={() => setActiveInvoiceOrder(null)}
          defaultFormat="80mm"
        />
      )}
    </div>
  );
};
