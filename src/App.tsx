import React, { useState, useEffect } from 'react';
import {
  Menu,
  LayoutDashboard,
  Store,
  Receipt,
  PackageCheck,
  ChefHat,
  Wheat,
  Boxes,
  AlertTriangle
} from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './pages/Dashboard';
import { Inventory } from './pages/Inventory';
import { LorryLoading } from './pages/LorryLoading';
import { BillEntry } from './pages/BillEntry';
import { RepBilling } from './pages/RepBilling';
import { LorrySettlement } from './pages/LorrySettlement';
import { Customers } from './pages/Customers';
import { Reports } from './pages/Reports';
import { ProfitAndLoss } from './pages/ProfitAndLoss';
import { FreeIssues } from './pages/FreeIssues';
import { Suppliers } from './pages/Suppliers';
import { Expenses } from './pages/Expenses';
import { Settings } from './pages/Settings';
import { Cheques } from './pages/Cheques';
import { Manufacturing } from './pages/Manufacturing';
import { HrPayroll } from './pages/HrPayroll';
import { Batches } from './pages/Batches';
import { ProductionStock } from './pages/ProductionStock';
import { Deliveries } from './pages/Deliveries';
import { NeedsAttention } from './pages/NeedsAttention';
import { DailySummary } from './pages/DailySummary';
import { ChangePasswordModal } from './components/controls/ChangePasswordModal';
import { ControlMe } from './types/controls';
import { useLiveRefresh } from './hooks/useLiveRefresh';
import { Login } from './pages/Login';
import { RepMobilePortal } from './pages/RepMobilePortal';
import { InvoiceModal } from './components/InvoiceModal';
import { BillEditModal } from './components/BillEditModal';
import { AssistantChat } from './components/AssistantChat';
import { CurrencyProvider, useCurrency, CURRENCIES } from './context/CurrencyContext';
import { Order, User } from './types';
import { ControlService, OrderService, authToken } from './services/api';
import ransiriLogo from './assets/new-ransiri-logo.png';
import { useIdleLogout, isSessionExpired, markActivity, clearActivity } from './hooks/useIdleLogout';

const homeTab = (role?: string) => (role === 'PRODUCTION' ? 'batches' : role === 'STORE' ? 'deliveries' : 'dashboard');

export const AppContent: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('distributor_auth_user');
      const parsed: User | null = saved ? JSON.parse(saved) : null;
      if (parsed && !authToken.get()) {
        // Saved by an older version of the app: log in once again
        localStorage.removeItem('distributor_auth_user');
        return null;
      }
      if (parsed && parsed.role !== 'REP' && parsed.role !== 'PRODUCTION' && isSessionExpired()) {
        // Admin idle for 30+ minutes since last use (app was closed or in the background)
        localStorage.removeItem('distributor_auth_user');
        authToken.clear();
        clearActivity();
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [currentTab, setCurrentTab] = useState<string>(() => homeTab(currentUser?.role));
  const isBoss = currentUser?.role === 'ADMIN' || currentUser?.role === 'MANAGER';
  const isStore = currentUser?.role === 'STORE';
  const isProducer = currentUser?.role === 'PRODUCTION';

  // Live counts for the menu: problems to decide, deliveries waiting
  const [counts, setCounts] = useState<ControlMe | null>(null);
  const loadCounts = () => {
    if (isBoss || isStore || isProducer) ControlService.me().then(setCounts).catch(() => undefined);
  };
  useEffect(() => { setCounts(null); loadCounts(); }, [currentUser?.id]);
  useLiveRefresh(loadCounts, { pollInterval: 30000 });

  const [changingPassword, setChangingPassword] = useState(false);
  const [mustChange, setMustChange] = useState(() => localStorage.getItem('must_change_password') === '1');
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState<boolean>(false);
  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<Order | null>(null);

  // Admin bill editor (always works on the full bill, freshly loaded)
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const openBillEditor = (orderId: string) => {
    OrderService.getById(orderId)
      .then(setEditingOrder)
      .catch(() => alert('Could not load this bill for editing. Check the connection and try again.'));
  };

  // Open a bill. Lists (e.g. the dashboard) load bills without their items, so
  // fetch the full bill (items & returns) and swap it in while it is still open.
  const viewInvoice = (order: Order) => {
    setActiveInvoiceOrder(order);
    if (!order?.id) return;
    OrderService.getById(order.id)
      .then((full) => {
        setActiveInvoiceOrder((current) => (current && current.id === order.id ? { ...order, ...full } : current));
      })
      .catch(() => {
        // Offline or not found: keep showing what we have
      });
  };

  // Desktop sidebar show/hide (remembered between sessions; Ctrl+B toggles)
  const [isSidebarHidden, setIsSidebarHidden] = useState<boolean>(
    () => localStorage.getItem('distributor_sidebar_hidden') === '1'
  );
  const toggleSidebar = () => setIsSidebarHidden(h => !h);
  useEffect(() => {
    localStorage.setItem('distributor_sidebar_hidden', isSidebarHidden ? '1' : '0');
    // Let width-sensitive views (maps, charts) re-measure after the slide animation
    const t = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
    return () => window.clearTimeout(t);
  }, [isSidebarHidden]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setIsSidebarHidden(h => !h);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const { currency } = useCurrency();

  const handleLogout = () => {
    localStorage.removeItem('distributor_auth_user');
    authToken.clear();
    clearActivity();
    setChangingPassword(false);
    setCurrentUser(null);
  };
  // The server no longer accepts this login (password changed, login blocked, or too old)
  useEffect(() => {
    window.addEventListener('app:auth-expired', handleLogout);
    return () => window.removeEventListener('app:auth-expired', handleLogout);
  }, []);

  const handleLoginSuccess = (user: User) => {
    markActivity();
    setMustChange(localStorage.getItem('must_change_password') === '1');
    setCurrentTab(homeTab(user.role));
    setCurrentUser(user);
  };

  // Auto log out admins after 30 minutes without any interaction (outlet cashiers and producers stay
  // logged in, so the till and the production phone are always ready)
  const { secondsLeft: idleSecondsLeft, stayActive } = useIdleLogout(!!currentUser && currentUser.role !== 'REP' && currentUser.role !== 'PRODUCTION', handleLogout);
  const idleWarning = idleSecondsLeft !== null ? (
    <div className="fixed inset-x-0 bottom-4 z-[9999] flex justify-center px-4 pointer-events-none">
      <div role="alert" className="pointer-events-auto flex items-center gap-3 bg-slate-900 text-white text-xs sm:text-sm rounded-xl shadow-2xl px-4 py-3">
        <span>No activity for a while. You will be logged out in <strong>{idleSecondsLeft}s</strong>.</span>
        <button
          type="button"
          onClick={stayActive}
          className="bg-white text-slate-900 font-semibold rounded-lg px-3 py-1.5 hover:bg-slate-100 cursor-pointer"
        >
          Stay logged in
        </button>
      </div>
    </div>
  ) : null;

  // 1. Unauthenticated: Render dedicated Login Page
  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  // 2. Outlet cashier: render the dedicated billing screen (Separate from desktop)
  if (currentUser.role === 'REP') {
    return <RepMobilePortal user={currentUser} onLogout={handleLogout} />;
  }

  const bottomNavItems = isProducer ? [
    { id: 'batches', label: 'Production', icon: ChefHat },
    { id: 'production-stock', label: 'Ingredients', icon: Wheat },
    { id: 'deliveries', label: 'Deliveries', icon: PackageCheck, count: counts?.deliveries },
    { id: 'menu', label: 'Menu', icon: Menu }
  ] : isStore ? [
    { id: 'deliveries', label: 'Deliveries', icon: PackageCheck, count: counts?.deliveries },
    { id: 'production-stock', label: 'Production', icon: Wheat },
    { id: 'lorry-loading', label: 'Outlets', icon: Store },
    { id: 'inventory', label: 'Stock', icon: Boxes },
    { id: 'menu', label: 'Menu', icon: Menu }
  ] : [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'problems', label: 'Attention', icon: AlertTriangle, count: (counts?.problems || 0) + (counts?.actions || 0) },
    { id: 'lorry-loading', label: 'Send', icon: Store },
    { id: 'bill-entry', label: 'Bills', icon: Receipt },
    { id: 'menu', label: 'Menu', icon: Menu }
  ];

  const handleBottomNavClick = (id: string) => {
    if (id === 'menu') {
      setIsMobileDrawerOpen(true);
    } else {
      setCurrentTab(id);
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F1F3F6] text-[#1D1D1F]">
      {/* Sidebar Navigation (Desktop persistent, Mobile drawer) */}
      <Sidebar
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        isOpen={isMobileDrawerOpen}
        onClose={() => setIsMobileDrawerOpen(false)}
        currentUser={currentUser}
        onLogout={handleLogout}
        onChangePassword={() => setChangingPassword(true)}
        counts={counts}
        isDesktopHidden={isSidebarHidden}
        onToggleDesktop={toggleSidebar}
      />

      {/* Main Work Area */}
      <main className="flex-1 h-screen overflow-hidden flex flex-col min-w-0">
        {/* Mobile Top App Bar (visible on md:hidden) */}
        <header className="md:hidden bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 py-3 flex items-center justify-between shrink-0 z-20">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setIsMobileDrawerOpen(true)}
              className="p-2 -ml-1 text-slate-700 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition"
              aria-label="Open Navigation Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5">
              <img
                src={ransiriLogo}
                alt="New Ransiri House of Bakers"
                className="w-8 h-8 rounded-full object-contain border border-slate-200/80 shadow-2xs"
              />
              <span className="font-bold text-slate-900 text-base tracking-tight">
                New Ransiri House of Bakers
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isBoss && <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200/60 font-mono">
              {CURRENCIES[currency]?.symbol || 'Rs.'}
            </span>}
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" title="System Active" />
          </div>
        </header>

        {/* Dynamic Page Views with bottom padding for mobile bar */}
        <div className="flex-1 overflow-y-auto pb-16 md:pb-0">
          {mustChange && (
            <div className="px-4 py-3 bg-amber-100 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
              <span>You are still using the first password. Anyone can guess it, so please change it.</span>
              <button type="button" onClick={() => setChangingPassword(true)} className="min-h-[40px] px-4 bg-amber-900 text-white font-bold rounded-xl cursor-pointer">Change password</button>
            </div>
          )}
          {isBoss && !!counts?.problems && !['problems', 'daily-summary'].includes(currentTab) && (
            <button type="button" onClick={() => setCurrentTab('problems')} className="w-full text-left px-4 py-3 bg-rose-50 border-b border-rose-200 text-sm font-bold text-rose-900 hover:bg-rose-100 cursor-pointer">
              {counts.problems === 1 ? '1 problem needs' : `${counts.problems} problems need`} your decision. Open the list
            </button>
          )}

          {!isStore && <div className={currentTab === 'batches' ? '' : 'hidden'}>
            <Batches isActive={currentTab === 'batches'} user={currentUser} onOpenDeliveries={() => setCurrentTab('deliveries')} />
          </div>}
          <div className={currentTab === 'production-stock' ? '' : 'hidden'}>
            <ProductionStock isActive={currentTab === 'production-stock'} user={currentUser} onOpenDeliveries={() => setCurrentTab('deliveries')} onOpenProblems={() => setCurrentTab('problems')} />
          </div>
          <div className={currentTab === 'deliveries' ? '' : 'hidden'}>
            <Deliveries isActive={currentTab === 'deliveries'} user={currentUser} onOpenProblems={() => setCurrentTab('problems')} />
          </div>
          {!isProducer && <>
          <div className={currentTab === 'lorry-loading' ? '' : 'hidden'}>
            <LorryLoading isActive={currentTab === 'lorry-loading'} user={currentUser} />
          </div>
          <div className={currentTab === 'inventory' ? '' : 'hidden'}>
            <Inventory
              isActive={currentTab === 'inventory'}
              readOnly={isStore}
              onNavigateToSuppliers={isBoss ? () => setCurrentTab('suppliers') : undefined}
            />
          </div>
          </>}

          {isBoss && <>
          <div className={currentTab === 'problems' ? '' : 'hidden'}>
            <NeedsAttention isActive={currentTab === 'problems'} user={currentUser} />
          </div>
          <div className={currentTab === 'daily-summary' ? '' : 'hidden'}>
            <DailySummary isActive={currentTab === 'daily-summary'} onOpenProblems={() => setCurrentTab('problems')} />
          </div>

          <div className={currentTab === 'dashboard' ? '' : 'hidden'}>
            <Dashboard
              isActive={currentTab === 'dashboard'}
              onNavigateToLoading={() => setCurrentTab('lorry-loading')}
              onNavigateToBillEntry={() => setCurrentTab('bill-entry')}
              onNavigateToSettlement={() => setCurrentTab('lorry-settlement')}
              onNavigateToInventory={() => setCurrentTab('inventory')}
              onNavigateToExpenses={() => setCurrentTab('expenses')}
              onViewInvoice={viewInvoice}
            />
          </div>

          <div className={currentTab === 'suppliers' ? '' : 'hidden'}>
            <Suppliers isActive={currentTab === 'suppliers'} />
          </div>

          <div className={currentTab === 'manufacturing' ? '' : 'hidden'}>
            <Manufacturing isActive={currentTab === 'manufacturing'} />
          </div>

          <div className={currentTab === 'bill-entry' ? '' : 'hidden'}>
            <BillEntry
              isActive={currentTab === 'bill-entry'}
              onViewInvoice={viewInvoice}
            />
          </div>

          <div className={currentTab === 'rep-billing' ? '' : 'hidden'}>
            <RepBilling
              isActive={currentTab === 'rep-billing'}
              user={currentUser}
              onViewInvoice={viewInvoice}
              onExitToMenu={() => setCurrentTab('dashboard')}
            />
          </div>

          <div className={currentTab === 'lorry-settlement' ? '' : 'hidden'}>
            <LorrySettlement isActive={currentTab === 'lorry-settlement'} />
          </div>

          <div className={currentTab === 'customers' ? '' : 'hidden'}>
            <Customers
              isActive={currentTab === 'customers'}
              onViewInvoice={viewInvoice}
            />
          </div>

          <div className={currentTab === 'hr-payroll' ? '' : 'hidden'}>
            <HrPayroll isActive={currentTab === 'hr-payroll'} />
          </div>

          <div className={currentTab === 'cheques' ? '' : 'hidden'}>
            <Cheques
              isActive={currentTab === 'cheques'}
              onViewInvoice={viewInvoice}
            />
          </div>

          <div className={currentTab === 'reports' ? '' : 'hidden'}>
            <Reports
              isActive={currentTab === 'reports'}
              onViewInvoice={viewInvoice}
              onEditBill={openBillEditor}
            />
          </div>

          <div className={currentTab === 'expenses' ? '' : 'hidden'}>
            <Expenses isActive={currentTab === 'expenses'} />
          </div>

          <div className={currentTab === 'pnl' ? '' : 'hidden'}>
            <ProfitAndLoss isActive={currentTab === 'pnl'} />
          </div>

          <div className={currentTab === 'free-issues' ? '' : 'hidden'}>
            <FreeIssues isActive={currentTab === 'free-issues'} />
          </div>

          <div className={currentTab === 'settings' ? '' : 'hidden'}>
            <Settings isActive={currentTab === 'settings'} isOwner={currentUser.role === 'ADMIN'} currentUserId={currentUser.id} />
          </div>
          </>}
        </div>

        {/* Mobile Bottom Navigation Bar (md:hidden) */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-2 py-1.5 flex items-center justify-around z-30 shadow-lg">
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleBottomNavClick(item.id)}
                className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all duration-150 min-w-[56px] ${
                  isActive
                    ? 'text-blue-600 font-bold'
                    : 'text-slate-500 hover:text-slate-900 font-medium'
                }`}
              >
                <span className="relative">
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                  {!!(item as { count?: number }).count && <span className="absolute -top-1.5 -right-2.5 min-w-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold text-center">{(item as { count?: number }).count}</span>}
                </span>
                <span className="text-[11px] font-semibold mt-0.5 tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </main>

      {/* Delivery Note & Invoice Preview Modal */}
      <InvoiceModal
        order={activeInvoiceOrder}
        onClose={() => setActiveInvoiceOrder(null)}
        onEdit={
          isBoss && activeInvoiceOrder
            ? () => openBillEditor(activeInvoiceOrder.id)
            : undefined
        }
      />

      {editingOrder && (
        <BillEditModal
          order={editingOrder}
          editorUserId={currentUser.id}
          onClose={() => setEditingOrder(null)}
          onSaved={(updated) => {
            setEditingOrder(null);
            setActiveInvoiceOrder((current) => (current && current.id === updated.id ? updated : current));
          }}
        />
      )}
      {isBoss && <AssistantChat userId={currentUser.id} />}
      {changingPassword && (
        <ChangePasswordModal
          onClose={() => setChangingPassword(false)}
          onDone={() => { localStorage.removeItem('must_change_password'); setMustChange(false); setChangingPassword(false); }}
        />
      )}
      {idleWarning}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <CurrencyProvider>
      <AppContent />
    </CurrencyProvider>
  );
};

export default App;
