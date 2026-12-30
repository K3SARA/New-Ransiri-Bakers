import React, { useEffect, useMemo, useState } from 'react';
import { X, Printer, Bluetooth, Wallet, Check, Loader2, SlidersHorizontal } from 'lucide-react';
import { ReceiptPrintSettingsModal } from './ReceiptPrintSettingsPanel';
import { CustomerPayment, Lorry, User, SystemSettings } from '../types';
import ransiriLogo from '../assets/new-ransiri-logo.png';
import { useCurrency } from '../context/CurrencyContext';
import { SettingsService } from '../services/api';
import { printCollectionsSummaryToBluetooth } from '../utils/bluetoothPrinter';

interface CollectionsSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  payments: CustomerPayment[];
  lorry?: Lorry | null;
  user?: User | null;
}

const methodLabel = (m: string) => (m === 'CHEQUE' ? 'CHEQUE' : m === 'BANK_TRANSFER' ? 'BANK' : 'CASH');

/** 80mm slip summarising today's debt collections (system print or Bluetooth printer) */
export const CollectionsSummaryModal: React.FC<CollectionsSummaryModalProps> = ({
  isOpen,
  onClose,
  payments,
  lorry,
  user
}) => {
  const { formatMoney } = useCurrency();
  const [companySettings, setCompanySettings] = useState<SystemSettings | null>(null);
  const [btStatus, setBtStatus] = useState<string | null>(null);
  const [btLoading, setBtLoading] = useState(false);
  const [btSuccess, setBtSuccess] = useState(false);
  const [showPrintSettings, setShowPrintSettings] = useState(false);

  useEffect(() => {
    if (isOpen) {
      SettingsService.get()
        .then((s) => setCompanySettings(s))
        .catch(() => { });
    }
  }, [isOpen]);

  // Oldest first, so the slip reads in the order the money came in
  const list = useMemo(
    () => [...payments].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [payments]
  );

  const totals = useMemo(() => {
    const sum = (m?: string) =>
      list.filter((p) => !m || p.paymentMethod === m).reduce((acc, p) => acc + (p.amount || 0), 0);
    return { total: sum(), cash: sum('CASH'), cheque: sum('CHEQUE'), bank: sum('BANK_TRANSFER') };
  }, [list]);

  if (!isOpen) return null;

  const routeName = lorry?.route?.name || lorry?.route?.code || undefined;

  const handleSystemPrint = () => {
    const styleId = 'print-page-size-style';
    let styleTag = document.getElementById(styleId);
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = styleId;
      document.head.appendChild(styleTag);
    }
    styleTag.innerHTML = `@page { size: 80mm auto !important; margin: 0mm !important; }`;
    window.print();
  };

  const handleBluetoothPrint = async () => {
    setBtLoading(true);
    setBtSuccess(false);
    setBtStatus('Initializing Bluetooth...');
    try {
      const result = await printCollectionsSummaryToBluetooth(
        {
          repName: user?.fullName || 'Sales Rep',
          vehicleNumber: lorry?.vehicleNumber || 'Route Lorry',
          routeName,
          payments: list,
          totals
        },
        companySettings,
        (status) => setBtStatus(status)
      );
      if (result.success) {
        setBtSuccess(true);
        setTimeout(() => {
          setBtStatus(null);
          setBtLoading(false);
          setBtSuccess(false);
        }, 3500);
      } else {
        setBtLoading(false);
        setBtStatus(result.message || 'Bluetooth printing failed');
        setTimeout(() => setBtStatus(null), 4000);
      }
    } catch (err: any) {
      setBtLoading(false);
      setBtStatus(err?.message || 'Bluetooth printing failed');
      setTimeout(() => setBtStatus(null), 4000);
    }
  };

  const now = new Date();
  const dateStr = now.toLocaleDateString();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:p-0 print:m-0 print:bg-white print:static print:block animate-in fade-in"
      style={{ zIndex: 100 }}
    >
      <div className="bg-white rounded-3xl max-w-lg w-full max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border border-slate-100 print:max-h-none print:shadow-none print:border-none print:rounded-none print:overflow-visible print:block">
        {/* Toolbar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/90 print:hidden shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-xs sm:text-sm">Collections Summary Slip</h3>
              <p className="text-[10px] text-slate-400">
                {lorry?.vehicleNumber || 'Route Lorry'} • {list.length} Receipts
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowPrintSettings(true)}
              className="p-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition cursor-pointer"
              title="Receipt print settings (text size, width, position)"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {btStatus && (
          <div
            className={`px-4 py-2 text-xs font-medium flex items-center gap-2 border-b print:hidden shrink-0 ${btSuccess
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : /failed|not supported|cancelled/i.test(btStatus)
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-blue-50 text-blue-800 border-blue-200 animate-pulse'
              }`}
          >
            {btSuccess ? (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <Bluetooth className="w-4 h-4 text-indigo-600 shrink-0" />
            )}
            <span className="truncate">{btStatus}</span>
          </div>
        )}

        {/* Printable 80mm slip */}
        <div
          id="printable-summary"
          className="flex-1 overflow-y-auto bg-slate-100/60 p-3 sm:p-5 print:p-0 print:m-0 print:bg-white print:overflow-visible print:max-h-none print:h-auto print:w-full"
        >
          <div className="receipt-80mm max-w-[340px] w-full mx-auto bg-white p-4 shadow-sm border border-slate-200 rounded-2xl text-black font-mono text-[13px] leading-snug select-text print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-full print:w-full print:rounded-none">
            <div className="text-center space-y-1 pb-2">
              <img
                src={ransiriLogo}
                alt="New Ransiri House of Bakers"
                className="w-16 h-16 object-contain mx-auto rounded-full border border-slate-200/60 print:border-none"
              />
              <h2 className="text-base sm:text-lg font-black tracking-wider uppercase leading-tight">
                {companySettings?.companyName || 'New Ransiri House of Bakers'}
              </h2>
              <p className="text-[12px] font-semibold leading-tight">
                {companySettings?.address || 'Andiramada, Hiriwadunna'}
              </p>
              <p className="text-[12px] font-bold">Tel: {companySettings?.phone || '0717874286 / 0717914437'}</p>
            </div>

            <div className="border-t-2 border-black my-1.5" />
            <div className="text-center font-black text-[13px] py-0.5 tracking-wider uppercase">
              *** Debt Collections Summary ***
            </div>
            <div className="border-t border-black border-dashed my-1.5" />

            <div className="space-y-0.5 text-[12px]">
              <div className="flex justify-between">
                <span>Date: {dateStr}</span>
                <span>Time: {timeStr}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Rep: {user?.fullName || 'Sales Rep'}</span>
                <span>Van: {lorry?.vehicleNumber || 'Route Lorry'}</span>
              </div>
              {routeName && <div>Route: {routeName}</div>}
            </div>

            <div className="border-t border-black border-dashed my-2" />
            <div className="space-y-1.5 text-[12.5px]">
              <div className="flex justify-between font-black text-base sm:text-lg">
                <span>TOTAL COLLECTED:</span>
                <span>{formatMoney(totals.total)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600 font-semibold">
                <span>Receipts Issued:</span>
                <span className="font-bold">{list.length}</span>
              </div>
              <div className="border-t border-slate-300 my-1" />
              <div className="flex justify-between text-xs font-bold">
                <span>Cash In Hand:</span>
                <span>{formatMoney(totals.cash)}</span>
              </div>
              <div className="flex justify-between text-xs font-bold">
                <span>Cheques:</span>
                <span>{formatMoney(totals.cheque)}</span>
              </div>
              {totals.bank > 0 && (
                <div className="flex justify-between text-xs font-bold">
                  <span>Bank Transfers:</span>
                  <span>{formatMoney(totals.bank)}</span>
                </div>
              )}
            </div>

            <div className="border-t-2 border-black my-2" />
            <div className="text-center font-black text-[12.5px] uppercase tracking-wider pb-1">
              Receipts ({list.length})
            </div>
            <div className="border-t border-black border-dashed mb-1.5" />

            {list.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400">No collections recorded today.</div>
            ) : (
              <div className="space-y-2 text-xs">
                {list.map((p, idx) => (
                  <div key={p.id} className="border-b border-slate-200/80 pb-1.5 last:border-b-0 space-y-0.5">
                    <div className="flex justify-between font-black">
                      <span>
                        {idx + 1}. {p.receiptNumber} (
                        {new Date(p.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                      </span>
                      <span className="font-mono">{formatMoney(p.amount)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600 font-medium gap-2">
                      <span className="truncate">{p.customer?.companyName || p.customer?.name || 'Customer'}</span>
                      <span className="font-bold text-[10.5px] shrink-0">
                        {methodLabel(p.paymentMethod)}
                        {p.chequeNumber ? ` #${p.chequeNumber}` : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t-2 border-black my-3" />
            <div className="pt-2 pb-1 space-y-4 text-[9.5px]">
              <div className="flex justify-between text-center pt-4">
                <div className="w-[45%]">
                  <div className="border-b border-black border-dashed mb-1" />
                  <span className="font-bold block">Sales Rep Sign</span>
                  <span className="text-[8.5px] text-slate-500">{user?.fullName || 'Sales Rep'}</span>
                </div>
                <div className="w-[45%]">
                  <div className="border-b border-black border-dashed mb-1" />
                  <span className="font-bold block">Cashier / Supervisor</span>
                  <span className="text-[8.5px] text-slate-500">Sign & Stamp</span>
                </div>
              </div>
            </div>
            <div className="pt-3 text-center text-[8px] text-slate-400 print:text-black">
              - - - - - - - - - - - - - - - - - -
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="p-3 sm:px-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white print:hidden shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
          >
            Close
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBluetoothPrint}
              disabled={btLoading}
              className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${btSuccess ? 'bg-emerald-600 text-white' : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                }`}
            >
              {btLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bluetooth className="w-3.5 h-3.5" />}
              <span>Bluetooth 80mm</span>
            </button>
            <button
              type="button"
              onClick={handleSystemPrint}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>
      {showPrintSettings && <ReceiptPrintSettingsModal onClose={() => setShowPrintSettings(false)} />}
    </div>
  );
};
