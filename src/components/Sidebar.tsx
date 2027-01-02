import React from 'react';
import {
  LayoutDashboard,
  Boxes,
  Store,
  Receipt,
  ClipboardCheck,
  AlertTriangle,
  CalendarDays,
  ChefHat,
  Wheat,
  PackageCheck,
  KeyRound,
  Users,
  BarChart3,
  Coins,
  Settings as SettingsIcon,
  TrendingUp,
  TrendingDown,
  Building2,
  Factory,
  CreditCard,
  Briefcase,
  Gift,
  LogOut,
  X,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { useCurrency, CURRENCIES, CurrencyCode } from '../context/CurrencyContext';
import { User } from '../types';
import { ControlMe, ROLE_NAMES } from '../types/controls';
import ransiriLogo from '../assets/new-ransiri-logo.png';

interface SidebarProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
  currentUser?: User | null;
  onLogout?: () => void;
  onChangePassword?: () => void;
  counts?: ControlMe | null;
  isDesktopHidden?: boolean;
  onToggleDesktop?: () => void;
}

interface SidebarSection {
  title: string;
  items: {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    /** Things waiting for someone. Shown only when there are any. */
    count?: number;
  }[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onTabChange,
  isOpen = false,
  onClose,
  currentUser,
  onLogout,
  onChangePassword,
  counts,
  isDesktopHidden = false,
  onToggleDesktop
}) => {
  const { currency, setCurrency } = useCurrency();

  const sections: SidebarSection[] = currentUser?.role === 'PRODUCTION' ? [
    {
      title: 'My work',
      items: [
        { id: 'batches', label: 'Production', icon: ChefHat },
        { id: 'production-stock', label: 'Production Stock', icon: Wheat },
        { id: 'deliveries', label: 'Deliveries', icon: PackageCheck, count: counts?.deliveries }
      ]
    }
  ] : currentUser?.role === 'STORE' ? [
    {
      title: 'My work',
      items: [
        { id: 'deliveries', label: 'Deliveries', icon: PackageCheck, count: counts?.deliveries },
        { id: 'production-stock', label: 'Production Stock', icon: Wheat },
        { id: 'lorry-loading', label: 'Send Stock to Outlets', icon: Store },
        { id: 'inventory', label: 'Main Stock', icon: Boxes }
      ]
    }
  ] : [
    {
      title: 'Today',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'problems', label: 'Needs Attention', icon: AlertTriangle, count: (counts?.problems || 0) + (counts?.actions || 0) },
        { id: 'daily-summary', label: 'Daily Summary', icon: CalendarDays }
      ]
    },
    {
      title: 'Stock & production',
      items: [
        { id: 'inventory', label: 'Main Stock', icon: Boxes },
        { id: 'suppliers', label: 'Suppliers', icon: Building2 },
        { id: 'production-stock', label: 'Production Stock', icon: Wheat },
        { id: 'batches', label: 'Production', icon: ChefHat },
        { id: 'manufacturing', label: 'Recipes & Costs', icon: Factory },
        { id: 'lorry-loading', label: 'Send Stock to Outlets', icon: Store },
        { id: 'deliveries', label: 'Deliveries', icon: PackageCheck, count: counts?.deliveries }
      ]
    },
    {
      title: 'Sales',
      items: [
        { id: 'bill-entry', label: 'Office Bill Entry', icon: Receipt },
        { id: 'lorry-settlement', label: 'Close the Day', icon: ClipboardCheck },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'cheques', label: 'Cheques', icon: CreditCard },
        { id: 'free-issues', label: 'Free Items Given', icon: Gift }
      ]
    },
    {
      title: 'Money & people',
      items: [
        { id: 'expenses', label: 'Expenses', icon: TrendingDown },
        { id: 'pnl', label: 'Profit & Loss', icon: TrendingUp },
        { id: 'hr-payroll', label: 'Staff & Salaries', icon: Briefcase },
        { id: 'reports', label: 'Reports', icon: BarChart3 },
        { id: 'settings', label: 'Outlets & Settings', icon: SettingsIcon }
      ]
    }
  ];

  const handleItemClick = (id: string) => {
    onTabChange(id);
    if (onClose) {
      onClose();
    }
  };

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full select-none bg-white">
      {/* Top Header & Navigation */}
      <div className="flex-1 overflow-y-auto">
        {/* App Title & Header */}
        <div className="p-5 pb-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <img
              src={ransiriLogo}
              alt="New Ransiri House of Bakers"
              className="w-10 h-10 rounded-xl object-contain drop-shadow-xs shrink-0"
            />
            <div>
              <h1 className="font-bold text-slate-900 text-base tracking-tight leading-snug">
                New Ransiri House of Bakers
              </h1>
              <span className="text-xs font-medium text-slate-400 block -mt-0.5">
                Manufacturing &amp; Outlets
              </span>
            </div>
          </div>

          {/* Hide sidebar (desktop) */}
          {onToggleDesktop && (
            <button
              type="button"
              onClick={onToggleDesktop}
              className="hidden md:inline-flex p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
              title="Hide sidebar (Ctrl+B)"
              aria-label="Hide sidebar"
            >
              <PanelLeftClose className="w-5 h-5" />
            </button>
          )}

          {/* Close button for mobile drawer */}
          {onClose && (
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 md:hidden transition-colors"
              aria-label="Close Navigation"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Sectioned Navigation list */}
        <nav className="px-3 py-2 space-y-4">
          {sections.map((section, sIdx) => (
            <div key={section.title} className={sIdx > 0 ? 'pt-1' : ''}>
              <div className="px-3 pb-1.5 text-[10.5px] font-bold text-slate-400 uppercase tracking-wider">
                {section.title}
              </div>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleItemClick(item.id)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13.5px] transition-all duration-150 text-left group ${isActive
                        ? 'bg-[#0071E3] text-white shadow-sm shadow-blue-500/20 font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
                        }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-2">
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 transition-colors ${isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-700'
                            }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>
                      {!!item.count && (
                        <span className={`min-w-[24px] text-center text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${isActive ? 'bg-white text-blue-700' : 'bg-rose-600 text-white'}`}>
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Footer System Status & Currency Selector */}
      <div className="p-4 border-t border-slate-100 space-y-2.5 bg-white shrink-0">
        {/* Currency Switcher */}
        <div className={currentUser?.role === 'STORE' || currentUser?.role === 'PRODUCTION' ? 'hidden' : ''}><div className="bg-slate-50 border border-slate-200/80 p-3 rounded-2xl space-y-2 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex items-center gap-1.5 text-[11px]">
              <Coins className="w-3.5 h-3.5 text-blue-600" /> Currency
            </span>
            <span className="text-[11px] font-bold text-[#0071E3] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100/80">
              {CURRENCIES[currency].symbol}
            </span>
          </div>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0071E3]/20 focus:border-[#0071E3] shadow-2xs cursor-pointer transition-colors"
          >
            <option value="LKR">LKR (Rs. - Sri Lanka)</option>
            <option value="USD">USD ($ - US Dollar)</option>
            <option value="INR">INR (₹ - Indian Rupee)</option>
            <option value="EUR">EUR (€ - Euro)</option>
            <option value="GBP">GBP (£ - British Pound)</option>
          </select>
        </div></div>

        {/* Admin User Profile & Logout */}
        {onLogout && (
          <div className="pt-2.5 mt-2 border-t border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                {(currentUser?.fullName || 'A').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 truncate">
                  {currentUser?.fullName || 'Administrator'}
                </p>
                <p className="text-[10px] text-slate-400 font-medium truncate">
                  {currentUser ? ROLE_NAMES[currentUser.role] : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center shrink-0">
            {onChangePassword && (
              <button
                onClick={onChangePassword}
                className="p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                title="Change password"
                aria-label="Change password"
              >
                <KeyRound className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onLogout}
              aria-label="Log out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
              title="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (md and up) - slides fully away when hidden so content gets the whole width */}
      <aside
        className={`hidden md:flex h-screen shrink-0 overflow-hidden bg-white transition-[width] duration-200 ease-out ${
          isDesktopHidden ? 'w-0 invisible' : 'w-[295px] border-r border-slate-200/80 shadow-2xs'
        }`}
        aria-hidden={isDesktopHidden}
      >
        <div className="w-[295px] h-full flex flex-col shrink-0">
          {sidebarContent}
        </div>
      </aside>

      {/* Show-sidebar handle on the left edge (desktop, only while hidden) */}
      {isDesktopHidden && onToggleDesktop && (
        <button
          type="button"
          onClick={onToggleDesktop}
          className="hidden md:flex fixed left-0 top-1/2 -translate-y-1/2 z-40 w-6 h-14 items-center justify-center bg-white hover:bg-blue-50 text-slate-500 hover:text-blue-600 border border-l-0 border-slate-200 rounded-r-xl shadow-md transition-colors cursor-pointer print:hidden"
          title="Show sidebar (Ctrl+B)"
          aria-label="Show sidebar"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
      )}

      {/* Mobile Drawer (under md) */}
      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Dimmed Backdrop */}
          <div
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            aria-hidden="true"
          />

          {/* Drawer Slide-in Panel */}
          <div className="relative w-[305px] max-w-[85vw] bg-white h-full shadow-2xl z-10 flex flex-col animate-slideIn">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
