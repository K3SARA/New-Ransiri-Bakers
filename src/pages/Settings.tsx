import React, { useState, useEffect } from 'react';
import {
  Store,
  Building2,
  FileText,
  Save,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Phone,
  Edit2,
  Plus,
  MapPin,
  X,
  Download,
  Upload,
  Cloud,
  Trash2,
  Users,
  UserPlus
} from 'lucide-react';
import { LorryService, SettingsService, BackupService, AuthService } from '../services/api';
import { Lorry, SystemSettings, User } from '../types';
import { useCurrency, CURRENCIES, CurrencyCode } from '../context/CurrencyContext';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { Role, ROLE_NAMES } from '../types/controls';
import { RulesSection } from '../components/controls/RulesSection';
import { ReceiptPrintSettingsSection } from '../components/ReceiptPrintSettingsPanel';

interface SettingsProps {
  isActive?: boolean;
  isOwner?: boolean;
  currentUserId?: string;
}

const ROLE_CHOICES: { id: Role; text: string }[] = [
  { id: 'REP', text: 'Sells at one outlet' },
  { id: 'PRODUCTION', text: 'Production only. Cannot see Main Stock or costs' },
  { id: 'STORE', text: 'Main Stock. Sends to outlets and production' },
  { id: 'MANAGER', text: 'Everything except settings and logins' },
  { id: 'ADMIN', text: 'Everything' }
];

export const Settings: React.FC<SettingsProps> = ({ isActive, isOwner = false, currentUserId }) => {
  const { currency, setCurrency } = useCurrency();
  const [lorries, setLorries] = useState<Lorry[]>([]);
  const [settings, setSettings] = useState<SystemSettings>({
    companyName: 'New Ransiri House of Bakers',
    tagline: 'Freshly Baked Every Day',
    phone: '0717874286 / 0717914437',
    email: 'distribution@example.com',
    address: 'Andiramada, Hiriwadunna',
    registrationNumber: '',
    invoiceFooterNote: 'Goods received in fresh & satisfactory condition. Thank you for your business!',
    defaultCurrency: 'LKR',
    defaultCreditLimit: 50000,
    lowStockThreshold: 10
  });

  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Backup & Cloud Migration State
  const [exportingBackup, setExportingBackup] = useState(false);
  const [importingBackup, setImportingBackup] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  // Edit Lorry Modal State
  const [editingLorry, setEditingLorry] = useState<Lorry | null>(null);
  const [isNewLorry, setIsNewLorry] = useState(false);
  const [lorryForm, setLorryForm] = useState({
    vehicleNumber: '',
    driverName: '',
    driverPhone: '',
    address: '',
    status: 'ACTIVE' as 'ACTIVE' | 'MAINTENANCE'
  });
  const [savingLorry, setSavingLorry] = useState(false);
  const [lorryError, setLorryError] = useState<string | null>(null);

  // Sales Rep Management State
  const [users, setUsers] = useState<User[]>([]);
  const [editingRep, setEditingRep] = useState<User | null>(null);
  const [isNewRep, setIsNewRep] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [repForm, setRepForm] = useState({
    fullName: '',
    username: '',
    password: '',
    phone: '',
    lorryId: '',
    role: 'REP' as Role,
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });
  const [savingRep, setSavingRep] = useState(false);
  const [repError, setRepError] = useState<string | null>(null);

  const handleOpenAddRep = () => {
    setIsNewRep(true);
    setEditingRep({ id: '', username: '', fullName: '', role: 'REP', status: 'ACTIVE' });
    setRepForm({
      fullName: '',
      username: '',
      password: '',
      phone: '',
      lorryId: lorries[0]?.id || '',
      role: 'REP',
      status: 'ACTIVE'
    });
    setShowPassword(false);
    setRepError(null);
  };

  const handleOpenEditRep = (rep: User) => {
    setIsNewRep(false);
    setEditingRep(rep);
    setRepForm({
      fullName: rep.fullName,
      username: rep.username,
      password: '',
      phone: rep.phone || '',
      lorryId: rep.lorryId || '',
      role: rep.role,
      status: rep.status
    });
    setShowPassword(false);
    setRepError(null);
  };

  const handleSaveRep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repForm.fullName.trim() || !repForm.username.trim()) {
      setRepError('Full name and username are required.');
      return;
    }
    if (isNewRep && !repForm.password.trim()) {
      setRepError('Please set a password.');
      return;
    }
    if (repForm.role === 'REP' && !repForm.lorryId) {
      setRepError('Please choose the outlet of this cashier.');
      return;
    }

    try {
      setSavingRep(true);
      setRepError(null);

      if (isNewRep) {
        await AuthService.createUser({
          fullName: repForm.fullName.trim(),
          username: repForm.username.trim().toLowerCase(),
          password: repForm.password.trim(),
          phone: repForm.phone.trim() || undefined,
          lorryId: (repForm.role === 'REP' && repForm.lorryId) || undefined,
          role: repForm.role
        });
        setSaveSuccess(`${repForm.fullName} can now log in.`);
      } else if (editingRep) {
        await AuthService.updateUser(editingRep.id, {
          fullName: repForm.fullName.trim(),
          username: repForm.username.trim().toLowerCase(),
          phone: repForm.phone.trim() || undefined,
          lorryId: repForm.role === 'REP' ? repForm.lorryId : '',
          role: repForm.role,
          status: repForm.status,
          ...(repForm.password.trim() ? { password: repForm.password.trim() } : {})
        });
        setSaveSuccess(`${repForm.fullName} saved.`);
      }

      setTimeout(() => setSaveSuccess(null), 4000);
      setEditingRep(null);
      await loadData();
    } catch (err: any) {
      setRepError(err.response?.data?.error || err.message || 'Could not save this login.');
    } finally {
      setSavingRep(false);
    }
  };

  const handleDeleteRep = async (id: string, name: string) => {
    if (!window.confirm(`Remove the login of ${name}? They can no longer use the app.`)) {
      return;
    }

    try {
      setLoading(true);
      await AuthService.deleteUser(id);
      setSaveSuccess(`The login of ${name} was removed.`);
      setTimeout(() => setSaveSuccess(null), 4000);
      await loadData();
    } catch (err: any) {
      setSaveError(err.response?.data?.error || err.message || 'Could not remove this login.');
    } finally {
      setLoading(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      setExportingBackup(true);
      setBackupError(null);
      const data = await BackupService.exportData();
      const counts = data.counts || {};
      setBackupSuccess(
        `Backup downloaded! Snapshot contains: ${counts.orders || 0} orders, ${counts.products || 0} products, ${counts.customers || 0} customers.`
      );
      setTimeout(() => setBackupSuccess(null), 8000);
    } catch (err: any) {
      setBackupError('Failed to export backup: ' + (err.message || 'Unknown error'));
    } finally {
      setExportingBackup(false);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setImportingBackup(true);
      setBackupError(null);
      const text = await file.text();
      const json = JSON.parse(text);

      const res = await BackupService.importData(json);
      const counts = res.importedCounts || {};
      setBackupSuccess(
        `Cloud backup restored into local database! Ingested ${counts.orders || 0} orders, ${counts.products || 0} products, ${counts.customers || 0} customers, ${counts.lorries || 0} lorries.`
      );
      setTimeout(() => setBackupSuccess(null), 8000);
      await loadData();
    } catch (err: any) {
      console.error('Import failed', err);
      setBackupError('Failed to import backup: ' + (err.response?.data?.error || err.message || 'Invalid JSON file'));
    } finally {
      setImportingBackup(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleWipeDatabase = async () => {
    const confirmed = window.confirm(
      '⚠️ WARNING: Are you sure you want to completely wipe all data?\n\nThis will permanently delete all products, customers, bills, payments, staff members, payroll, outlets, and expenses, leaving a clean business database with only your Administrator login.'
    );
    if (!confirmed) return;

    try {
      setImportingBackup(true);
      setBackupError(null);
      const res = await BackupService.wipeDatabase();
      setBackupSuccess(res.message);
      setTimeout(() => setBackupSuccess(null), 8000);
      await loadData();
    } catch (err: any) {
      setBackupError('Failed to wipe database: ' + (err.response?.data?.error || err.message));
    } finally {
      setImportingBackup(false);
    }
  };

  // First load shows the loading screen and fills the company settings form.
  // Background refreshes (focus, other changes) update lists silently, keep the
  // scroll position, and never overwrite the form while it is being edited.
  const hasLoadedRef = React.useRef(false);
  const loadData = async () => {
    const isFirstLoad = !hasLoadedRef.current;
    try {
      if (isFirstLoad) setLoading(true);
      const [lorryData, settingsData, userData] = await Promise.all([
        LorryService.getAll(),
        SettingsService.get().catch(() => null),
        AuthService.getUsers().catch(() => [])
      ]);

      setLorries(lorryData);
      setUsers(userData);
      if (settingsData && isFirstLoad) {
        setSettings(settingsData);
        if (settingsData.defaultCurrency && CURRENCIES[settingsData.defaultCurrency as CurrencyCode]) {
          setCurrency(settingsData.defaultCurrency as CurrencyCode);
        }
      }
      hasLoadedRef.current = true;
    } catch (err: any) {
      console.error('Failed to load settings data', err);
      if (isFirstLoad) setSaveError('Failed to load settings. Ensure backend is running.');
    } finally {
      if (isFirstLoad) setLoading(false);
    }
  };

  // No timed polling here: this page is a form, and it refreshes on focus and after changes
  useLiveRefresh(loadData, { isActive, pollInterval: 0 });

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenEditLorry = (lorry: Lorry) => {
    setIsNewLorry(false);
    setEditingLorry(lorry);
    setLorryForm({
      vehicleNumber: lorry.vehicleNumber,
      driverName: lorry.driverName,
      driverPhone: lorry.driverPhone || '',
      address: lorry.address || '',
      status: lorry.status || 'ACTIVE'
    });
    setLorryError(null);
  };

  const handleOpenNewLorry = () => {
    setIsNewLorry(true);
    setEditingLorry({
      id: '',
      vehicleNumber: '',
      driverName: '',
      status: 'ACTIVE'
    } as Lorry);
    setLorryForm({
      vehicleNumber: '',
      driverName: '',
      driverPhone: '',
      address: '',
      status: 'ACTIVE'
    });
    setLorryError(null);
  };

  const handleSaveLorry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lorryForm.vehicleNumber.trim() || !lorryForm.driverName.trim()) {
      setLorryError('Outlet name and manager name are required.');
      return;
    }

    try {
      setSavingLorry(true);
      setLorryError(null);

      if (isNewLorry) {
        await LorryService.create({
          vehicleNumber: lorryForm.vehicleNumber,
          driverName: lorryForm.driverName,
          driverPhone: lorryForm.driverPhone,
          address: lorryForm.address,
          status: lorryForm.status
        });
      } else if (editingLorry) {
        await LorryService.update(editingLorry.id, {
          vehicleNumber: lorryForm.vehicleNumber,
          driverName: lorryForm.driverName,
          driverPhone: lorryForm.driverPhone,
          address: lorryForm.address,
          status: lorryForm.status
        });
      }

      setSaveSuccess(`Outlet ${lorryForm.vehicleNumber.trim()} successfully saved!`);
      setTimeout(() => setSaveSuccess(null), 4000);
      setEditingLorry(null);
      await loadData();
    } catch (err: any) {
      setLorryError(err.response?.data?.error || err.message || 'Failed to save outlet');
    } finally {
      setSavingLorry(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingSettings(true);
      setSaveError(null);
      const updated = await SettingsService.update(settings);
      setSettings(updated);
      if (updated.defaultCurrency && CURRENCIES[updated.defaultCurrency as CurrencyCode]) {
        setCurrency(updated.defaultCurrency as CurrencyCode);
      }
      setSaveSuccess('System settings successfully saved!');
      setTimeout(() => setSaveSuccess(null), 4000);
    } catch (err: any) {
      setSaveError(err.response?.data?.error || err.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400 font-medium">
        <RefreshCw className="w-5 h-5 animate-spin mr-2" />
        Loading Settings Console...
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6 sm:space-y-8 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F]">
            Outlets & Settings
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-1">
            {isOwner ? 'Outlets, logins, rules and company details.' : 'Outlets and printing. Only the owner can change logins, rules and company details.'}
          </p>
        </div>

        <button
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold rounded-2xl shadow-2xs transition self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4 text-blue-600" />
          Refresh
        </button>
      </div>

      {/* Alert Notifications */}
      {saveSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-800 text-sm font-semibold animate-fadeIn">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {saveError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-sm font-semibold animate-fadeIn">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* SECTION 1: LORRIES & DRIVER CONFIGURATION */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Store className="w-5 h-5 text-blue-600" />
              Outlets
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Set each outlet’s name, manager, phone number and address.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleOpenNewLorry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-2xl shadow-sm transition"
            >
              <Plus className="w-4 h-4" /> Add Outlet
            </button>
          </div>
        </div>

        {/* Lorry Fleet Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
          {lorries.map((lorry, idx) => (
            <div
              key={lorry.id}
              className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs hover:shadow-md transition space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center shadow-2xs font-bold text-sm">
                      #{idx + 1}
                    </div>
                    <div>
                      <span className="text-sm font-bold text-slate-900 block">
                        {lorry.vehicleNumber}
                      </span>
                      <span className="text-xs font-semibold text-slate-400">
                        Outlet
                      </span>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                      lorry.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                        : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                    }`}
                  >
                    {lorry.status}
                  </span>
                </div>

                <div className="p-3.5 bg-slate-50/80 rounded-2xl space-y-2 border border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400 font-bold uppercase tracking-wider block text-[11px]">
                      Manager
                    </span>
                    <span className="text-sm font-bold text-slate-900 block">
                      {lorry.driverName}
                    </span>
                    {lorry.driverPhone && (
                      <span className="text-slate-500 font-mono flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3 text-slate-400" /> {lorry.driverPhone}
                      </span>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-200/60">
                    <span className="text-slate-400 font-bold uppercase tracking-wider block text-[11px]">
                      Address
                    </span>
                    <span className={`font-semibold flex items-start gap-1 mt-0.5 ${lorry.address ? 'text-slate-700' : 'text-slate-400'}`}>
                      <MapPin className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                      {lorry.address || 'Not added yet'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => handleOpenEditLorry(lorry)}
                className="w-full py-2.5 px-3 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-bold text-xs sm:text-sm rounded-xl transition flex items-center justify-center gap-1.5"
              >
                <Edit2 className="w-3.5 h-3.5" /> Edit Outlet
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 2: PEOPLE & LOGINS */}
      {isOwner && <>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              People &amp; logins
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Each person has an own login and sees only what they need.
            </p>
          </div>

          <button
            onClick={handleOpenAddRep}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold rounded-2xl shadow-sm transition self-start sm:self-auto cursor-pointer"
          >
            <UserPlus className="w-4 h-4" /> Add a person
          </button>
        </div>

        {/* Rep Cards Grid */}
        {users.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-200 rounded-3xl p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-sm">No logins yet</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Add a cashier for each outlet. They log in on the outlet’s phone, tablet or computer to make bills.
              </p>
            </div>
            <button
              onClick={handleOpenAddRep}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4" /> Add First Cashier
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {[...users]
              .sort((a, b) => ['ADMIN', 'MANAGER', 'STORE', 'PRODUCTION', 'REP'].indexOf(a.role) - ['ADMIN', 'MANAGER', 'STORE', 'PRODUCTION', 'REP'].indexOf(b.role))
              .map(rep => {
                const actualSales = rep.actualSalesThisMonth || 0;

                return (
                  <div
                    key={rep.id}
                    className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs hover:shadow-md transition space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      {/* Rep Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center font-bold text-sm shadow-2xs shrink-0">
                            {rep.fullName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-bold text-sm text-slate-900 block leading-tight">
                              {rep.fullName}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              @{rep.username}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            rep.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                              : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                          }`}
                        >
                          {rep.status === 'ACTIVE' ? 'Active' : 'Blocked'}
                        </span>
                      </div>

                      {/* Fleet & Phone Info */}
                      <div className="p-3 bg-slate-50/80 rounded-2xl space-y-1.5 border border-slate-100 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                            {ROLE_NAMES[rep.role]}
                          </span>
                          <span className={`font-bold ${rep.role === 'REP' && !rep.lorry ? 'text-rose-700' : 'text-slate-800'}`}>
                            {rep.role === 'REP' ? rep.lorry?.vehicleNumber || 'No outlet yet' : ''}
                          </span>
                        </div>

                        {rep.phone && (
                          <div className="flex items-center justify-between text-slate-500 text-[11px] pt-1 border-t border-slate-200/60">
                            <span className="text-slate-400">Phone:</span>
                            <span className="font-mono">{rep.phone}</span>
                          </div>
                        )}
                      </div>

                      {rep.role === 'REP' && <div className="flex items-center justify-between px-1 text-xs">
                        <span className="text-slate-500 font-medium">Sales this month</span>
                        <span className="font-mono font-bold text-slate-900">{currency} {actualSales.toLocaleString()}</span>
                      </div>}
                    </div>

                    {/* Card Actions */}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        onClick={() => handleOpenEditRep(rep)}
                        className="flex-1 py-2 px-3 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                      {rep.id !== currentUserId && <button
                        onClick={() => handleDeleteRep(rep.id, rep.fullName)}
                        title="Remove this login"
                        aria-label={`Remove the login of ${rep.fullName}`}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      <RulesSection />

      {/* SECTION 3: COMPANY & BUSINESS PROFILE */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        <div className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-7 shadow-2xs space-y-5">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-600" />
                Company & Factory Info
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Branding information shown on bills, receipts, and system audit reports.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                Company Name *
              </label>
              <input
                type="text"
                value={settings.companyName}
                onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                required
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                Business Tagline / Subtitle
              </label>
              <input
                type="text"
                value={settings.tagline}
                onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                placeholder="e.g. Fresh Bakery Products"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                Official Contact Phone Numbers
              </label>
              <input
                type="text"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                placeholder="+94 11 234 5678"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                Business Email Address
              </label>
              <input
                type="email"
                value={settings.email}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                placeholder="office@distributor.com"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                Depot & Warehouse Address
              </label>
              <input
                type="text"
                value={settings.address}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                placeholder="Physical warehouse address"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                Business Registration (BR / Tax #)
              </label>
              <input
                type="text"
                value={settings.registrationNumber}
                onChange={(e) => setSettings({ ...settings, registrationNumber: e.target.value })}
                placeholder="e.g. PV-84920/2022"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        {/* SECTION 3: INVOICE TERMS & BASIC PARAMETERS */}
        <div className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-7 shadow-2xs space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-emerald-600" />
              Bill Policy & System Defaults
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Printed remarks and defaults applied when recording bills and managing warehouse stock.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                Printed Invoice Footer Remarks / Disclaimer
              </label>
              <textarea
                rows={2}
                value={settings.invoiceFooterNote}
                onChange={(e) => setSettings({ ...settings, invoiceFooterNote: e.target.value })}
                placeholder="Notice printed at the bottom of customer bills..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Default App Currency
                </label>
                <select
                  value={settings.defaultCurrency}
                  onChange={(e) => setSettings({ ...settings, defaultCurrency: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="LKR">LKR (Rs. - Sri Lanka)</option>
                  <option value="USD">USD ($ - US Dollar)</option>
                  <option value="INR">INR (₹ - Indian Rupee)</option>
                  <option value="EUR">EUR (€ - Euro)</option>
                  <option value="GBP">GBP (£ - British Pound)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Default Retailer Credit Limit
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={settings.defaultCreditLimit}
                  onChange={(e) => setSettings({ ...settings, defaultCreditLimit: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Warehouse Min Stock Alert Threshold
                </label>
                <input
                  type="number"
                  min="1"
                  value={settings.lowStockThreshold}
                  onChange={(e) => setSettings({ ...settings, lowStockThreshold: parseInt(e.target.value, 10) || 10 })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#0071E3] hover:bg-blue-600 text-white font-bold text-sm rounded-2xl shadow-sm transition active:scale-[0.99] disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Saving Settings...' : 'Save All Settings'}
            </button>
          </div>
        </div>
      </form>
      </>}

      {/* SECTION: RECEIPT PRINT SETTINGS (saved on this device) */}
      <ReceiptPrintSettingsSection />

      {/* SECTION: CLOUD BACKUP & OFFLINE DATA MIGRATION BRIDGE */}
      {isOwner && <div className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-7 shadow-2xs space-y-5">
        <div className="border-b border-slate-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Cloud className="w-5 h-5 text-blue-600" />
              Cloud Backup & Offline Data Migration
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Export live sales and inventory data from Railway PostgreSQL and restore it into your offline desktop software (.exe).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 self-start sm:self-auto font-mono">
            Zero-Loss Migration Bridge
          </span>
        </div>

        {backupSuccess && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-emerald-800 text-xs font-semibold animate-fadeIn">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{backupSuccess}</span>
          </div>
        )}

        {backupError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2.5 text-rose-800 text-xs font-semibold animate-fadeIn">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{backupError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Export Card */}
          <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-sm text-slate-900">1. Download Cloud Backup</h3>
              </div>
              <p className="text-xs text-slate-500">
                Exports all database records (Products, Customers, Bills, Outlet Loadings, Payments, Users, Expenses) into a portable JSON backup file.
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportBackup}
              disabled={exportingBackup}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-center gap-2 transition"
            >
              <Download className="w-4 h-4" />
              <span>{exportingBackup ? 'Exporting Snapshot...' : 'Download Full Backup (.json)'}</span>
            </button>
          </div>

          {/* Import Card */}
          <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">2. Restore / Ingest into Offline Software</h3>
              </div>
              <p className="text-xs text-slate-500">
                Upload your Railway backup JSON file to populate or synchronize your offline desktop SQLite database with zero data loss.
              </p>
            </div>

            <label className="w-full py-2.5 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-xs rounded-xl shadow-2xs flex items-center justify-center gap-2 cursor-pointer transition">
              <Upload className="w-4 h-4 text-emerald-600" />
              <span>{importingBackup ? 'Restoring Database...' : 'Select Backup File to Ingest'}</span>
              <input
                type="file"
                accept=".json"
                disabled={importingBackup}
                onChange={handleImportFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Clear Demo Data */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold text-slate-800 block">Clear All Data (Factory Reset)</span>
            <span className="text-[11px] text-slate-400">Purge all customers, bills, products, staff records, and expenses to start completely fresh. Keeps your admin login.</span>
          </div>
          <button
            type="button"
            onClick={handleWipeDatabase}
            disabled={importingBackup}
            className="py-2 px-3.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
            <span>Wipe All Data</span>
          </button>
        </div>
      </div>}

      {/* EDIT / CREATE LORRY MODAL */}
      {editingLorry && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden animate-scaleIn">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    {isNewLorry ? 'Add New Outlet' : `Edit Outlet ${editingLorry.vehicleNumber}`}
                  </h3>
                  <p className="text-xs text-slate-400">Update the outlet’s name, manager, phone and address</p>
                </div>
              </div>

              <button
                onClick={() => setEditingLorry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLorry} className="p-6 space-y-4">
              {lorryError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-semibold">
                  {lorryError}
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Outlet Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Kandy Outlet"
                  value={lorryForm.vehicleNumber}
                  onChange={(e) => setLorryForm({ ...lorryForm, vehicleNumber: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Manager Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sunil Perera"
                  value={lorryForm.driverName}
                  onChange={(e) => setLorryForm({ ...lorryForm, driverName: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Outlet Phone
                </label>
                <input
                  type="text"
                  placeholder="+94 77 123 4567"
                  value={lorryForm.driverPhone}
                  onChange={(e) => setLorryForm({ ...lorryForm, driverPhone: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Address
                </label>
                <input
                  type="text"
                  placeholder="e.g. 12 Peradeniya Road, Kandy"
                  value={lorryForm.address}
                  onChange={(e) => setLorryForm({ ...lorryForm, address: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Operational Status
                </label>
                <select
                  value={lorryForm.status}
                  onChange={(e) => setLorryForm({ ...lorryForm, status: e.target.value as any })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="ACTIVE">ACTIVE (Open for Stock & Sales)</option>
                  <option value="MAINTENANCE">MAINTENANCE (Temporarily Unavailable)</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingLorry(null)}
                  className="px-4 py-2.5 text-slate-600 hover:text-slate-800 font-semibold text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLorry}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition disabled:opacity-50"
                >
                  {savingLorry ? 'Saving...' : 'Save Outlet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT / CREATE CASHIER MODAL */}
      {editingRep && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    {isNewRep ? 'Add a person' : 'Edit login'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Choose what this person does in the business.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEditingRep(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {repError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{repError}</span>
              </div>
            )}

            <form onSubmit={handleSaveRep} className="space-y-4">
              <div role="radiogroup" aria-label="Role" className="grid grid-cols-2 gap-2">
                {ROLE_CHOICES.map(r => (
                  <button key={r.id} type="button" role="radio" aria-checked={repForm.role === r.id} disabled={editingRep.id === currentUserId} onClick={() => setRepForm({ ...repForm, role: r.id })}
                    className={`text-left p-3 rounded-xl border transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${repForm.role === r.id ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-600' : 'bg-white border-slate-300 hover:border-slate-400'}`}>
                    <span className="block text-sm font-bold text-slate-900">{ROLE_NAMES[r.id]}</span>
                    <span className="block text-xs text-slate-600 mt-0.5">{r.text}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sunil Perera"
                    value={repForm.fullName}
                    onChange={(e) => setRepForm({ ...repForm, fullName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +94 77 123 4501"
                    value={repForm.phone}
                    onChange={(e) => setRepForm({ ...repForm, phone: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Login Username *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. kandy1"
                    value={repForm.username}
                    onChange={(e) => setRepForm({ ...repForm, username: e.target.value.toLowerCase().trim() })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    {isNewRep ? 'Login Password *' : 'Reset Password'}
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={isNewRep ? 'Enter password' : 'Leave blank to keep current'}
                    value={repForm.password}
                    onChange={(e) => setRepForm({ ...repForm, password: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {repForm.role === 'REP' && <div>
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Outlet *
                  </label>
                  <select
                    value={repForm.lorryId}
                    onChange={(e) => setRepForm({ ...repForm, lorryId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">Choose the outlet…</option>
                    {lorries.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.vehicleNumber} ({l.driverName})
                      </option>
                    ))}
                  </select>
                </div>}

                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Login
                  </label>
                  <select
                    value={repForm.status}
                    onChange={(e) => setRepForm({ ...repForm, status: e.target.value as any })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Blocked</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingRep(null)}
                  className="px-4 py-2.5 text-slate-600 hover:text-slate-800 font-semibold text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRep}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  {savingRep ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
