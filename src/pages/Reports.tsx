import React, { useState, useEffect, useRef } from 'react';
import {
  Download,
  Printer,
  ArrowDownRight,
  DollarSign,
  Users,
  Boxes,
  Store,
  RotateCcw,
  TrendingUp,
  Receipt,
  Search,
  Gift,
  Eye,
  Wallet,
  ClipboardCheck
} from 'lucide-react';
import { SettlementLog } from '../components/SettlementLog';
import { ReportService, OrderService } from '../services/api';
import { printReport, PrintReport, fmtDate, fmtPct } from '../utils/reportPrint';
import { RepCreditReturnsPanel } from '../components/RepCreditReturnsPanel';
import { RouteCustomerOutstandingPanel } from '../components/RouteCustomerOutstandingPanel';
import { LoadingDetailModal } from '../components/LoadingDetailModal';
import { PaymentsReceivedPanel, PaymentsReceivedPanelHandle } from '../components/PaymentsReceivedPanel';
import { ReturnsAnalysisPanel } from '../components/ReturnsAnalysisPanel';
import { Order, StockMovement, Customer, LorryPerformanceReport, RepPerformanceReport, RepDetailReport, VehicleReturnsReport, PaymentsReceivedReport } from '../types';
import { useCurrency } from '../context/CurrencyContext';
import { DateRangeFilter, DatePreset, todayRange } from '../components/DateRangeFilter';
import { ProfitAndLoss } from './ProfitAndLoss';
import { FreeIssues } from './FreeIssues';
import { useLiveRefresh } from '../hooks/useLiveRefresh';

interface ReportsProps {
  isActive?: boolean;
  onViewInvoice?: (order: Order) => void;
  /** Admins only: open the bill editor */
  onEditBill?: (orderId: string) => void;
}

export const Reports: React.FC<ReportsProps> = ({ isActive, onViewInvoice, onEditBill }) => {
  const { formatMoney } = useCurrency();
  const [activeTab, setActiveTab] = useState<'PNL' | 'LORRIES' | 'SETTLEMENTS' | 'RETURNS' | 'SALES' | 'FREE_ISSUES' | 'STOCK' | 'BALANCES' | 'PAYMENTS' | 'REPS'>('LORRIES');
  const [paymentsData, setPaymentsData] = useState<PaymentsReceivedReport | null>(null);
  const paymentsPanelRef = useRef<PaymentsReceivedPanelHandle>(null);
  const [loading, setLoading] = useState(false);

  // Date filter state
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [dateRange, setDateRange] = useState<{ from?: string; to?: string }>(todayRange);

  // Data
  const [lorryReport, setLorryReport] = useState<LorryPerformanceReport | null>(null);
  const [lorryLoadings, setLorryLoadings] = useState<any[]>([]);
  const [salesData, setSalesData] = useState<any>(null);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [balancesData, setBalancesData] = useState<any>(null);
  const [repReport, setRepReport] = useState<RepPerformanceReport | null>(null);
  // Selected rep on the Reps tab: their credit bills (item by item) and returns deducted from them
  const [selectedRepId, setSelectedRepId] = useState<string>('');
  const [repDetail, setRepDetail] = useState<RepDetailReport | null>(null);
  const [repDetailLoading, setRepDetailLoading] = useState<boolean>(false);

  // Returns Report Data & Filters
  const [returnsReport, setReturnsReport] = useState<VehicleReturnsReport | null>(null);
  const [selectedVehicleFilter, setSelectedVehicleFilter] = useState<string>('ALL');
  const [returnTypeFilter, setReturnTypeFilter] = useState<'ALL' | 'DAMAGE' | 'RESALE'>('ALL');
  const [returnSearch, setReturnSearch] = useState<string>('');

  // Settlement log: loading sheet opened in the detail popup
  const [viewLoadingId, setViewLoadingId] = useState<string | null>(null);
  const openBillFromLoading = async (orderId: string) => {
    if (!onViewInvoice) return;
    try {
      onViewInvoice(await OrderService.getById(orderId));
    } catch {
      alert('Could not open this bill.');
    }
  };

  const loadRepDetail = async (repId: string) => {
    if (!repId) {
      setRepDetail(null);
      return;
    }
    setRepDetailLoading(true);
    try {
      setRepDetail(await ReportService.getRepDetail(repId, dateRange.from, dateRange.to));
    } catch (err) {
      console.error('Failed to load cashier detail', err);
      setRepDetail(null);
    } finally {
      setRepDetailLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'REPS') loadRepDetail(selectedRepId);
  }, [activeTab, selectedRepId, dateRange]);

  useLiveRefresh(() => {
    loadActiveReport();
    if (activeTab === 'REPS' && selectedRepId) loadRepDetail(selectedRepId);
  }, { isActive });

  useEffect(() => {
    loadActiveReport();
  }, [activeTab, dateRange, selectedVehicleFilter]);

  const loadActiveReport = async () => {
    setLoading(true);
    try {
      if (activeTab === 'LORRIES') {
        const data = await ReportService.getLorryPerformance(dateRange.from, dateRange.to);
        if (data && 'summary' in data) {
          setLorryReport(data);
          setLorryLoadings(data.loadings || []);
        } else {
          setLorryReport(null);
          setLorryLoadings(Array.isArray(data) ? data : []);
        }
      } else if (activeTab === 'RETURNS') {
        const data = await ReportService.getVehicleReturns(dateRange.from, dateRange.to, selectedVehicleFilter !== 'ALL' ? selectedVehicleFilter : undefined);
        setReturnsReport(data);
      } else if (activeTab === 'SALES') {
        const data = await ReportService.getSalesSummary(dateRange.from, dateRange.to);
        setSalesData(data);
      } else if (activeTab === 'STOCK') {
        const movements = await ReportService.getStockMovements(undefined, 5000, dateRange.from, dateRange.to);
        setStockMovements(movements);
      } else if (activeTab === 'BALANCES') {
        const balances = await ReportService.getCustomerBalances();
        setBalancesData(balances);
      } else if (activeTab === 'PAYMENTS') {
        setPaymentsData(await ReportService.getPaymentsReceived(dateRange.from, dateRange.to));
      } else if (activeTab === 'REPS') {
        const data = await ReportService.getRepPerformance(dateRange.from, dateRange.to);
        setRepReport(data);
      }
    } catch (err) {
      console.error('Failed to load report data', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDateRangeChange = (range: { from: string; to: string; preset: DatePreset }) => {
    setDatePreset(range.preset);
    setDateRange({ from: range.from, to: range.to });
  };

  const getPresetLabel = () => {
    switch (datePreset) {
      case 'today':
        return 'Today';
      case 'yesterday':
        return 'Yesterday';
      case 'thisWeek':
        return 'This Week';
      case 'thisMonth':
        return 'This Month';
      case 'custom':
        return 'Custom Date Range';
      default:
        return 'Period';
    }
  };

  const exportCSV = () => {
    if (activeTab === 'PAYMENTS') {
      paymentsPanelRef.current?.exportCsv();
      return;
    }
    let csvContent = 'data:text/csv;charset=utf-8,';

    if (activeTab === 'LORRIES') {
      csvContent += 'Loading Number,Date,Outlet,Manager,Status,Loaded Units,Paid Sold Units,Free Issue Units,Returned Units,Bills,Total All Sales,Cash Sales (paid on bill),Credit Sales,Old Dues Collected\n';
      lorryLoadings.forEach((l) => {
        const allSales = l.totalAllSales ?? l.totalSalesAmount ?? 0;
        const cashSales = l.totalCashSales ?? l.cashCollected ?? 0;
        const creditSales = l.totalCreditSale ?? (l.creditGiven > 0 ? l.creditGiven : Math.max(0, allSales - cashSales));
        csvContent += `"${l.loadingNumber}","${new Date(l.date).toLocaleDateString()}","${l.lorry?.vehicleNumber || ''}","${l.lorry?.driverName || ''}","${l.status}",${l.totalLoadedItems},${l.totalSoldItems},${l.totalFreeItems || 0},${l.totalReturnedItems},${l.billsCount ?? ''},${allSales},${cashSales},${creditSales},${l.duesCollected || 0}\n`;
      });
    } else if (activeTab === 'RETURNS' && returnsReport) {
      csvContent += 'Outlet,Manager,Bill Number,Paper Slip,Date,Customer,Product Name,SKU,Unit,Condition,Returned Qty,Credit Rate,Total Credit,Reason\n';
      returnsReport.recentReturnItems.forEach((r) => {
        csvContent += `"${r.vehicleNumber || 'Warehouse'}","${r.driverName || 'Counter'}","${r.orderNumber}","${r.paperBillNumber || ''}","${new Date(r.date).toLocaleDateString()}","${r.customerName}","${r.productName}","${r.sku}","${r.unit}","${r.returnType}",${r.quantity},${r.unitPrice},${r.total},"${r.reason || ''}"\n`;
      });
    } else if (activeTab === 'SALES' && salesData?.orders) {
      csvContent += 'Bill Number,Paper Slip,Date,Client,Outlet,Subtotal,Discount,Net Total,Status\n';
      salesData.orders.forEach((o: any) => {
        csvContent += `"${o.orderNumber}","${o.paperBillNumber || ''}","${new Date(o.createdAt).toLocaleDateString()}","${o.customer.name}","${o.lorry?.vehicleNumber || 'Warehouse'}",${o.subtotal},${o.discountAmount},${o.netTotal},"${o.status}"\n`;
      });
    } else if (activeTab === 'STOCK') {
      csvContent += 'Date,SKU,Product Name,Type,Quantity,Reference ID,Notes\n';
      stockMovements.forEach((m) => {
        csvContent += `"${new Date(m.createdAt).toLocaleDateString()}","${m.product.sku}","${m.product.name}","${m.type}",${m.quantity},"${m.referenceId || ''}","${m.notes || ''}"\n`;
      });
    } else if (activeTab === 'BALANCES' && balancesData?.customers) {
      csvContent += 'Customer Code,Name,Phone,Pricing Tier,Credit Limit,Outstanding Balance\n';
      balancesData.customers.forEach((c: Customer) => {
        csvContent += `"${c.code}","${c.name}","${c.phone}","${c.pricingTier}",${c.creditLimit},${c.outstandingBalance}\n`;
      });
    } else if (activeTab === 'REPS' && repReport) {
      csvContent += 'Cashier Name,Phone,Username,Status,Outlet,Period Sales,Month Sales,Cash Sales,Credit Sales,Cash Ratio %,Bills Count\n';
      repReport.repSummaries.forEach((r) => {
        csvContent += `"${r.fullName}","${r.phone || ''}","${r.username || ''}","${r.status}","${r.vehicleNumber || ''}",${r.periodSales},${r.monthToDateSales},${r.periodCash},${r.periodCredit},${Math.round(r.cashRatio)},${r.ordersCount}\n`;
      });
      csvContent += '\nOrder Number,Paper Bill,Date,Cashier,Customer,Outlet,Net Total,Paid on Bill,Credit Given,Balance Now,Payment Method,Payment Status\n';
      repReport.repOrders.forEach((o) => {
        csvContent += `"${o.orderNumber}","${o.paperBillNumber || ''}","${new Date(o.createdAt).toLocaleDateString()}","${o.repName}","${o.customerName}","${o.vehicleNumber || ''}",${o.netTotal},${o.paidAtBilling ?? o.cashReceived},${o.creditAtBilling ?? ''},${o.balanceAmount ?? ''},"${o.paymentMethod}","${o.paymentStatus}"\n`;
      });
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `distributor_report_${activeTab.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Document-style print of the active report (tables & figures, not a screenshot of the UI)
  const handlePrint = () => {
    if (activeTab === 'PAYMENTS') {
      paymentsPanelRef.current?.print();
      return;
    }
    const period = `Period: ${getPresetLabel()}${
      datePreset === 'custom' && (dateRange.from || dateRange.to)
        ? ` (${fmtDate(dateRange.from)} – ${fmtDate(dateRange.to)})`
        : ''
    }`;
    const m = (v?: number | null) => formatMoney(v || 0);
    let report: PrintReport | null = null;

    if (activeTab === 'LORRIES') {
      const s = lorryReport?.summary;
      report = {
        title: 'Outlet Audit Report',
        subtitle: period,
        orientation: 'landscape',
        summary: s
          ? [
              { label: 'Total Sales', value: m(s.totalAllSales) },
              { label: 'Cash Sales', value: m(s.totalCashSales) },
              { label: 'Credit Sales', value: m(s.totalCreditSale) },
              { label: 'Old Dues Collected', value: m(s.totalDuesCollected) },
              { label: 'Loadings', value: s.totalLoadingsCount },
              { label: 'Units Loaded', value: s.totalLoadedItems },
              { label: 'Units Sold', value: s.totalSoldItems },
              { label: 'Free Units', value: s.totalFreeItems },
              { label: 'Units Returned', value: s.totalReturnedItems }
            ]
          : undefined,
        tables: [
          ...(lorryReport?.lorrySummaries?.length
            ? [{
                title: 'Outlet-wise Summary',
                columns: [
                  { label: 'Outlet' }, { label: 'Manager' },
                  { label: 'Loadings', align: 'right' as const }, { label: 'Bills', align: 'right' as const },
                  { label: 'Units Sold', align: 'right' as const }, { label: 'Total Sales', align: 'right' as const },
                  { label: 'Cash', align: 'right' as const }, { label: 'Credit', align: 'right' as const },
                  { label: 'Dues Coll.', align: 'right' as const }, { label: 'Cash %', align: 'right' as const }
                ],
                rows: lorryReport.lorrySummaries.map((l) => [
                  l.vehicleNumber, l.driverName, l.loadingsCount, l.ordersCount,
                  l.totalSoldItems, m(l.totalAllSales), m(l.totalCashSales), m(l.totalCreditSale), m(l.duesCollected), fmtPct(l.cashRatio)
                ])
              }]
            : []),
          {
            title: 'Loading Sheets',
            columns: [
              { label: 'Loading #' }, { label: 'Date' }, { label: 'Outlet' }, { label: 'Manager' },
              { label: 'Status' }, { label: 'Loaded', align: 'right' }, { label: 'Sold', align: 'right' },
              { label: 'Free', align: 'right' }, { label: 'Returned', align: 'right' },
              { label: 'Total Sales', align: 'right' }, { label: 'Cash', align: 'right' }, { label: 'Credit', align: 'right' },
              { label: 'Dues Coll.', align: 'right' }
            ],
            note: 'Each loading counts the bills made from that loading until the same outlet\'s next loading. Cash = paid on the bill when it was made (cash or cheque); Credit = left unpaid; Dues Coll. = money collected for earlier bills on that day.',
            rows: lorryLoadings.map((l: any) => {
              const allSales = l.totalAllSales ?? l.totalSalesAmount ?? 0;
              const cashSales = l.totalCashSales ?? l.cashCollected ?? 0;
              const creditSales = l.totalCreditSale ?? (l.creditGiven > 0 ? l.creditGiven : Math.max(0, allSales - cashSales));
              return [
                l.loadingNumber, fmtDate(l.date), l.lorry?.vehicleNumber || '', l.lorry?.driverName || '',
                l.status, l.totalLoadedItems || 0, l.totalSoldItems || 0,
                l.totalFreeItems || 0, l.totalReturnedItems || 0, m(allSales), m(cashSales), m(creditSales), m(l.duesCollected)
              ];
            })
          }
        ]
      };
    } else if (activeTab === 'RETURNS' && returnsReport) {
      const items = returnsReport.recentReturnItems.filter((item) => {
        const matchesVehicle = selectedVehicleFilter === 'ALL'
          ? true
          : selectedVehicleFilter === 'COUNTER' ? !item.lorryId : item.lorryId === selectedVehicleFilter;
        const matchesType = returnTypeFilter === 'ALL' ? true : item.returnType === returnTypeFilter;
        const q = returnSearch.trim().toLowerCase();
        const matchesSearch = !q || [item.productName, item.sku, item.customerName, item.orderNumber, item.paperBillNumber, item.vehicleNumber, item.reason]
          .some((v) => (v || '').toLowerCase().includes(q));
        return matchesVehicle && matchesType && matchesSearch;
      });
      const s = returnsReport.summary;
      const filters = [
        selectedVehicleFilter !== 'ALL' ? `Outlet: ${returnsReport.vehicles.find((v) => (v.lorryId || 'COUNTER') === selectedVehicleFilter)?.vehicleNumber || selectedVehicleFilter}` : '',
        returnTypeFilter !== 'ALL' ? `Type: ${returnTypeFilter}` : '',
        returnSearch.trim() ? `Search: "${returnSearch.trim()}"` : ''
      ].filter(Boolean).join(' • ');
      report = {
        title: 'Outlet Returns & Damages Report',
        subtitle: [period, filters].filter(Boolean).join(' • '),
        orientation: 'landscape',
        summary: [
          { label: 'Total Return Value', value: m(s.totalReturnValue) },
          { label: 'Damage', value: `${m(s.totalDamageValue)} (${s.totalDamageUnits} units)` },
          { label: 'Resale', value: `${m(s.totalResaleValue)} (${s.totalResaleUnits} units)` },
          { label: 'Evening Unsold Units', value: s.totalEveningUnsoldUnits },
          { label: 'Bills with Returns', value: s.totalBillsWithReturns }
        ],
        tables: [
          {
            title: 'Outlet-wise Summary',
            columns: [
              { label: 'Outlet' }, { label: 'Manager' },
              { label: 'Damage Units', align: 'right' }, { label: 'Damage Value', align: 'right' },
              { label: 'Resale Units', align: 'right' }, { label: 'Resale Value', align: 'right' },
              { label: 'Total Value', align: 'right' }, { label: 'Bills', align: 'right' }
            ],
            rows: returnsReport.vehicles.map((v) => [
              v.vehicleNumber, v.driverName, v.damageCount, m(v.damageValue),
              v.resaleCount, m(v.resaleValue), m(v.totalReturnsValue), v.billsWithReturnsCount
            ])
          },
          {
            title: `Returned Items (${items.length})`,
            columns: [
              { label: 'Date' }, { label: 'Bill #' }, { label: 'Outlet' }, { label: 'Customer' }, { label: 'Product' },
              { label: 'Type' }, { label: 'Qty', align: 'right' }, { label: 'Rate', align: 'right' },
              { label: 'Total', align: 'right' }, { label: 'Reason' }
            ],
            rows: items.map((r) => [
              fmtDate(r.date), r.paperBillNumber || r.orderNumber, r.vehicleNumber || 'Warehouse', r.customerName,
              `${r.productName} (${r.sku})`, r.returnType, `${r.quantity} ${r.unit || ''}`.trim(), m(r.unitPrice), m(r.total), r.reason || ''
            ]),
            footer: ['', '', '', '', '', 'TOTAL', items.reduce((a, r) => a + (r.quantity || 0), 0), '', m(items.reduce((a, r) => a + (r.total || 0), 0)), '']
          }
        ]
      };
    } else if (activeTab === 'SALES') {
      const orders: any[] = salesData?.orders || [];
      report = {
        title: 'Sales Summary Report',
        subtitle: period,
        orientation: 'landscape',
        summary: [
          { label: 'Bills', value: salesData?.ordersCount ?? orders.length },
          { label: 'Gross Sales', value: m(salesData?.totalGross) },
          { label: 'Net Sales', value: m(salesData?.totalNet) }
        ],
        tables: [{
          title: 'Bills',
          columns: [
            { label: 'Bill #' }, { label: 'Paper Slip' }, { label: 'Date' }, { label: 'Customer' }, { label: 'Outlet' },
            { label: 'Subtotal', align: 'right' }, { label: 'Discount', align: 'right' }, { label: 'Net Total', align: 'right' },
            { label: 'Payment' }, { label: 'Status' }
          ],
          rows: orders.map((o) => [
            o.orderNumber, o.paperBillNumber || '', fmtDate(o.createdAt), o.customer?.name || o.walkInName || 'Walk-in',
            o.lorry?.vehicleNumber || 'Warehouse', m(o.subtotal), m(o.discountAmount), m(o.netTotal),
            o.paymentMethod || '', o.status
          ]),
          // Cancelled bills are listed but not totalled (matches Net Sales above)
          footer: ['TOTAL', '', '', '', '', m(orders.filter((o) => o.status !== 'CANCELLED').reduce((a, o) => a + (o.subtotal || 0), 0)),
            m(orders.filter((o) => o.status !== 'CANCELLED').reduce((a, o) => a + (o.discountAmount || 0), 0)),
            m(orders.filter((o) => o.status !== 'CANCELLED').reduce((a, o) => a + (o.netTotal || 0), 0)), '', '']
        }]
      };
    } else if (activeTab === 'STOCK') {
      report = {
        title: 'Warehouse Stock Movements',
        subtitle: period,
        orientation: 'landscape',
        summary: [{ label: 'Movements', value: stockMovements.length }],
        tables: [{
          columns: [
            { label: 'Date' }, { label: 'SKU' }, { label: 'Product' }, { label: 'Type' },
            { label: 'Quantity', align: 'right' }, { label: 'Reference' }, { label: 'Notes' }
          ],
          rows: stockMovements.map((mv) => [
            fmtDate(mv.createdAt), mv.product?.sku || '', mv.product?.name || '', mv.type, mv.quantity, mv.referenceId || '', mv.notes || ''
          ]),
          note: stockMovements.length >= 100 ? 'Showing the latest 100 movements for this period.' : undefined
        }]
      };
    } else if (activeTab === 'BALANCES') {
      const customers: Customer[] = balancesData?.customers || [];
      report = {
        title: 'Customer Outstanding Balances',
        subtitle: 'Current balances',
        summary: [
          { label: 'Customers', value: balancesData?.count ?? customers.length },
          { label: 'Total Outstanding', value: m(balancesData?.totalOutstanding) }
        ],
        tables: [{
          columns: [
            { label: '#', align: 'right' }, { label: 'Code' }, { label: 'Customer' }, { label: 'Phone' }, { label: 'Tier' },
            { label: 'Credit Limit', align: 'right' }, { label: 'Outstanding', align: 'right' }
          ],
          rows: customers.map((c, i) => [
            i + 1, c.code, c.name, c.phone || '', c.pricingTier || '', m(c.creditLimit),
            `${m(c.outstandingBalance)}${(c.creditLimit || 0) > 0 && c.outstandingBalance > c.creditLimit ? ' *' : ''}`
          ]),
          footer: ['', '', 'TOTAL', '', '', '', m(customers.reduce((a, c) => a + (c.outstandingBalance || 0), 0))],
          note: customers.some((c) => (c.creditLimit || 0) > 0 && c.outstandingBalance > c.creditLimit) ? '* Over credit limit' : undefined
        }]
      };
    } else if (activeTab === 'REPS' && repReport) {
      const s = repReport.summary;
      const detail = selectedRepId && repDetail?.rep.id === selectedRepId ? repDetail : null;
      const printOrders = selectedRepId ? repReport.repOrders.filter((o) => o.repId === selectedRepId) : repReport.repOrders;
      const detailTables: PrintReport['tables'] = detail ? [
        {
          title: `Items Sold on Credit — ${detail.rep.fullName} (${detail.creditBills.length} bills)`,
          columns: [
            { label: 'Bill #' }, { label: 'Date' }, { label: 'Customer' }, { label: 'Item' },
            { label: 'Qty', align: 'right' }, { label: 'Rate', align: 'right' }, { label: 'Amount', align: 'right' },
            { label: 'Bill Due', align: 'right' }
          ],
          rows: detail.creditBills.flatMap((b) => b.items.map((it, idx) => [
            idx === 0 ? b.billNumber : '', idx === 0 ? fmtDate(b.createdAt) : '', idx === 0 ? b.customerName : '',
            it.productName, `${it.quantity}${it.freeQuantity > 0 ? ` +${it.freeQuantity} free` : ''} ${it.unit}`,
            m(it.unitPrice), m(it.lineTotal), idx === 0 ? m(b.balance) : ''
          ])),
          footer: ['TOTAL', '', '', '', '', '', '', m(detail.creditTotals.balance)]
        },
        {
          title: `Return Items Deducted — ${detail.rep.fullName} (${detail.returnItems.length})`,
          columns: [
            { label: 'Date' }, { label: 'Customer' }, { label: 'Item' }, { label: 'Qty', align: 'right' },
            { label: 'Rate', align: 'right' }, { label: 'Value', align: 'right' }, { label: 'Type' },
            { label: 'Original Bill' }, { label: 'Collected On' }
          ],
          rows: detail.returnItems.map((r) => [
            fmtDate(r.createdAt), r.customerName, r.productName, `${r.quantity} ${r.unit}`, m(r.unitPrice), m(r.total),
            r.returnType === 'RESALE' ? 'Good' : 'Damaged', r.sourceBillNumber || 'Older paper bill',
            `${r.collectedBillNumber}${r.collectedByName ? ` (${r.collectedByName})` : ''}`
          ]),
          footer: ['TOTAL', '', '', String(detail.returnTotals.quantity), '', m(detail.returnTotals.value), '', '', '']
        }
      ] : [];
      report = {
        title: detail ? `Cashier Report — ${detail.rep.fullName}` : 'Cashiers Performance Report',
        subtitle: period,
        orientation: 'landscape',
        summary: [
          { label: 'Cashier Sales', value: m(s.totalRepSales) },
          { label: 'Cash', value: m(s.totalRepCash) },
          { label: 'Credit', value: m(s.totalRepCredit) },
          { label: 'Bills', value: s.totalRepBills },
          { label: 'Active Cashiers', value: s.activeRepsCount }
        ],
        tables: [
          {
            title: 'Cashier-wise Summary',
            columns: [
              { label: 'Cashier' }, { label: 'Outlet' }, { label: 'Bills', align: 'right' },
              { label: 'Period Sales', align: 'right' }, { label: 'Cash', align: 'right' }, { label: 'Credit', align: 'right' },
              { label: 'Month Sales', align: 'right' }
            ],
            rows: repReport.repSummaries.map((r) => [
              r.fullName, r.vehicleNumber || '', r.ordersCount, m(r.periodSales), m(r.periodCash),
              m(r.periodCredit), m(r.monthToDateSales)
            ])
          },
          {
            title: `Cashier Bills (${printOrders.length})`,
            columns: [
              { label: 'Bill #' }, { label: 'Date' }, { label: 'Cashier' }, { label: 'Customer' }, { label: 'Outlet' },
              { label: 'Net Total', align: 'right' }, { label: 'Paid on Bill', align: 'right' }, { label: 'Credit Given', align: 'right' },
              { label: 'Balance Now', align: 'right' }, { label: 'Method' }, { label: 'Status' }
            ],
            rows: printOrders.map((o) => [
              o.paperBillNumber || o.orderNumber, fmtDate(o.createdAt), o.repName, o.customerName, o.vehicleNumber || 'Warehouse',
              m(o.netTotal), m(o.paidAtBilling ?? o.cashReceived), m(o.creditAtBilling ?? 0), m(o.balanceAmount), o.paymentMethod, o.paymentStatus
            ]),
            footer: ['TOTAL', '', '', '', '', m(printOrders.reduce((a, o) => a + (o.netTotal || 0), 0)),
              m(printOrders.reduce((a, o) => a + (o.paidAtBilling ?? o.cashReceived ?? 0), 0)),
              m(printOrders.reduce((a, o) => a + (o.creditAtBilling ?? 0), 0)),
              m(printOrders.reduce((a, o) => a + (o.balanceAmount || 0), 0)), '', '']
          },
          ...detailTables
        ]
      };
    }

    if (!report) {
      alert('This report has no data to print yet.');
      return;
    }
    printReport({ ...report, jobName: `${report.title} - ${getPresetLabel()}` });
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 overflow-y-auto h-full pb-24 md:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-slate-200/80 pb-4 sm:pb-6 print:hidden">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F]">
            Reports & Outlet Audit
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5 sm:mt-1">
            Outlet settlements, sales, returns and warehouse stock flow.
          </p>
        </div>

        {/* P&L and Free Issues tabs have their own Export / Print buttons */}
        <div className={`flex items-center gap-2 sm:gap-3 ${activeTab === 'PNL' || activeTab === 'FREE_ISSUES' || activeTab === 'SETTLEMENTS' ? 'hidden' : ''}`}>
          <button
            onClick={exportCSV}
            className="flex-1 sm:flex-initial px-3.5 sm:px-4 py-2 sm:py-2.5 bg-white border border-slate-200/80 hover:bg-slate-50 text-slate-700 font-semibold rounded-2xl shadow-2xs transition text-xs flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 sm:flex-initial px-3.5 sm:px-4 py-2 sm:py-2.5 bg-[#0071E3] hover:bg-blue-600 text-white font-semibold rounded-2xl shadow-sm transition text-xs flex items-center justify-center gap-2"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {/* Toolbar: Report Tabs & Date Range Filter Bar */}
      <div className="flex flex-col gap-3 sm:gap-4 print:hidden">
        {/* Report Tabs (wrap onto more lines so every report stays visible) */}
        <div className="flex flex-wrap gap-1 sm:gap-1.5 bg-slate-200/60 p-1 sm:p-1.5 rounded-2xl w-full">
          <button
            onClick={() => setActiveTab('PNL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'PNL' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-700 hover:text-slate-900'
              }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> Profit & Loss (P&L)
          </button>
          <button
            onClick={() => setActiveTab('LORRIES')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'LORRIES' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Store className="w-3.5 h-3.5 text-blue-600" /> Outlet Audit
          </button>
          <button
            onClick={() => setActiveTab('SETTLEMENTS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'SETTLEMENTS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" /> Settlements
          </button>
          <button
            onClick={() => setActiveTab('RETURNS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'RETURNS' ? 'bg-white text-amber-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-600" /> Outlet Returns
          </button>
          <button
            onClick={() => setActiveTab('REPS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'REPS' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Users className="w-3.5 h-3.5 text-blue-600" /> Cashiers
          </button>
          <button
            onClick={() => setActiveTab('SALES')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'SALES' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <DollarSign className="w-3.5 h-3.5 text-amber-600" /> Sales & Bills
          </button>
          <button
            onClick={() => setActiveTab('FREE_ISSUES')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'FREE_ISSUES' ? 'bg-white text-purple-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Gift className="w-3.5 h-3.5 text-purple-600" /> Billed Free Issues
          </button>
          <button
            onClick={() => setActiveTab('STOCK')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'STOCK' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Boxes className="w-3.5 h-3.5 text-indigo-600" /> Stock Movements
          </button>
          <button
            onClick={() => setActiveTab('BALANCES')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'BALANCES' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Users className="w-3.5 h-3.5 text-purple-600" /> Receivables
          </button>
          <button
            onClick={() => setActiveTab('PAYMENTS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'PAYMENTS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-600" /> Payments Received
          </button>
        </div>

        {/* Date Filter (Not applicable to static balances or standalone Free Issues view which has its own toolbar) */}
        {activeTab !== 'BALANCES' && activeTab !== 'FREE_ISSUES' && (
          <DateRangeFilter
            initialPreset="today"
            onRangeChange={handleDateRangeChange}
          />
        )}
      </div>

      {/* REPORT CONTENT AREA */}
      {activeTab === 'PNL' ? (
        <ProfitAndLoss />
      ) : activeTab === 'FREE_ISSUES' ? (
        <FreeIssues embedded={true} />
      ) : activeTab === 'SETTLEMENTS' ? (
        <SettlementLog from={dateRange.from} to={dateRange.to} periodLabel={getPresetLabel()} />
      ) : (
        <div className="bg-white border border-slate-200/70 rounded-2xl sm:rounded-3xl shadow-2xs p-4 sm:p-8 space-y-4 sm:space-y-6">
        {/* Printable Report Header */}
        <div className="border-b border-slate-100 pb-3 sm:pb-4">
          <div className="flex justify-between items-start">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                {activeTab === 'LORRIES' && 'Outlet Stock Sent & Day-End Audit'}
                {activeTab === 'RETURNS' && 'Outlet-wise Returns & Damage Goods Audit'}
                {activeTab === 'REPS' && 'Sales by Outlet Cashier'}
                {activeTab === 'SALES' && 'Daily Sales Bills'}
                {activeTab === 'STOCK' && 'Central Warehouse Stock Movements (Inbounds, Loads, Returns)'}
                {activeTab === 'BALANCES' && 'Customer Credit Statements'}
                {activeTab === 'PAYMENTS' && 'Payments Received (Cash, Cheque & Bank)'}
              </h2>
              <div className="flex items-center gap-3 text-xs text-slate-400 mt-1">
                <span>Filter: <strong>{getPresetLabel()}</strong></span>
                <span>•</span>
                <span>Generated: {new Date().toLocaleDateString()} at {new Date().toLocaleTimeString()}</span>
              </div>
            </div>
          </div>
        </div>

        {/* 1. LORRIES REPORT */}
        {activeTab === 'LORRIES' && (() => {
          const fallbackAllSales = lorryLoadings.reduce((sum, l) => sum + (l.totalAllSales ?? l.totalSalesAmount ?? 0), 0);
          const fallbackCashSales = lorryLoadings.reduce((sum, l) => sum + (l.totalCashSales ?? l.cashCollected ?? 0), 0);
          const fallbackCreditSale = lorryLoadings.reduce((sum, l) => sum + (l.totalCreditSale ?? (l.creditGiven > 0 ? l.creditGiven : Math.max(0, (l.totalAllSales ?? l.totalSalesAmount ?? 0) - (l.totalCashSales ?? l.cashCollected ?? 0)))), 0);

          const summary = lorryReport?.summary || {
            totalAllSales: fallbackAllSales,
            totalCashSales: fallbackCashSales,
            totalCreditSale: fallbackCreditSale,
            totalDuesCollected: lorryLoadings.reduce((sum, l) => sum + (l.duesCollected || 0), 0),
            totalLoadedItems: lorryLoadings.reduce((sum, l) => sum + (l.totalLoadedItems || 0), 0),
            totalSoldItems: lorryLoadings.reduce((sum, l) => sum + (l.totalSoldItems || 0), 0),
            totalFreeItems: lorryLoadings.reduce((sum, l) => sum + (l.totalFreeItems || 0), 0),
            totalReturnedItems: lorryLoadings.reduce((sum, l) => sum + (l.totalReturnedItems || 0), 0),
            activeLorriesCount: lorryReport?.lorrySummaries?.length || 3,
            totalLoadingsCount: lorryLoadings.length
          };

          const cashRatio = summary.totalAllSales > 0 ? Math.round((summary.totalCashSales / summary.totalAllSales) * 100) : 0;
          const creditRatio = summary.totalAllSales > 0 ? Math.round((summary.totalCreditSale / summary.totalAllSales) * 100) : 0;
          const lorrySummaries = lorryReport?.lorrySummaries || [];

          return (
            <div className="space-y-6">
              {/* Ultra Minimal 3-Card Unified Fleet Summary */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Outlet Sales & Settlement Summary ({getPresetLabel()})
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {summary.totalLoadingsCount} gate passes • {summary.totalSoldItems} units sold
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  {/* Card 1: Total All Sales */}
                  <div className="p-4 sm:p-5 bg-white border border-slate-200/80 rounded-2xl sm:rounded-3xl shadow-2xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Total All Sales
                      </span>
                      <span className="p-1.5 rounded-xl bg-blue-50 text-blue-600">
                        <Receipt className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
                      {formatMoney(summary.totalAllSales)}
                    </div>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Value of all bills made on these days
                    </p>
                  </div>

                  {/* Card 2: Total Cash Sales */}
                  <div className="p-4 sm:p-5 bg-emerald-50/60 border border-emerald-200/70 rounded-2xl sm:rounded-3xl shadow-2xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                        Total Cash Sales
                      </span>
                      <span className="text-xs font-bold font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/60">
                        {cashRatio}%
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-bold font-mono text-emerald-700">
                      {formatMoney(summary.totalCashSales)}
                    </div>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      Paid on the bill when it was made (cash or cheque)
                    </p>
                  </div>

                  {/* Card 3: Total Credit Sale */}
                  <div className="p-4 sm:p-5 bg-amber-50/60 border border-amber-200/70 rounded-2xl sm:rounded-3xl shadow-2xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                        Total Credit Sale
                      </span>
                      <span className="text-xs font-bold font-mono px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200/60">
                        {creditRatio}%
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-bold font-mono text-amber-700">
                      {formatMoney(summary.totalCreditSale)}
                    </div>
                    <p className="text-[11px] text-amber-700 font-medium">
                      Left unpaid on bills (given on credit)
                    </p>
                  </div>
                </div>

                {/* Cash vs Credit Fleet Split Bar */}
                <div className="mt-3 p-3 bg-slate-50/80 rounded-2xl border border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 font-medium text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                      Cash: <strong className="text-slate-900 font-mono">{formatMoney(summary.totalCashSales)}</strong> ({cashRatio}%)
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
                      Credit: <strong className="text-slate-900 font-mono">{formatMoney(summary.totalCreditSale)}</strong> ({creditRatio}%)
                    </span>
                  </div>

                  {(summary.totalDuesCollected || 0) > 0 && (
                    <span className="font-medium text-slate-600" title="Money collected for earlier bills while on these days (not part of the sales above)">
                      + Old dues collected: <strong className="text-slate-900 font-mono">{formatMoney(summary.totalDuesCollected)}</strong>
                    </span>
                  )}

                  <div className="w-full sm:w-48 h-2 bg-slate-200 rounded-full overflow-hidden flex">
                    <div style={{ width: `${cashRatio}%` }} className="h-full bg-emerald-500 transition-all duration-300" title={`Cash: ${cashRatio}%`} />
                    <div style={{ width: `${creditRatio}%` }} className="h-full bg-amber-400 transition-all duration-300" title={`Credit: ${creditRatio}%`} />
                  </div>
                </div>
              </div>

              {/* Lorry-Wise Reconciliation Cards */}
              {lorrySummaries.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Outlet-wise Cash & Credit Reconciliation
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Each outlet
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    {lorrySummaries.map((l) => (
                      <div key={l.lorryId} className="p-4 bg-white border border-slate-200/80 rounded-2xl shadow-2xs space-y-3 hover:border-slate-300 transition">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-xl">
                            {l.vehicleNumber}
                          </span>
                        </div>

                        <div>
                          <div className="text-xs text-slate-500">
                            Manager: <strong className="text-slate-800">{l.driverName}</strong>
                          </div>
                          <div className="flex items-baseline justify-between mt-1.5">
                            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Total Sales</span>
                            <span className="font-mono font-bold text-slate-900 text-base">
                              {formatMoney(l.totalAllSales)}
                            </span>
                          </div>
                        </div>

                        {/* Side-by-Side Cash vs Credit */}
                        <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
                          <div className="p-2 bg-emerald-50/60 rounded-xl border border-emerald-100/70">
                            <span className="text-[9px] uppercase font-bold text-emerald-800 block">Cash Sales</span>
                            <span className="font-mono font-bold text-emerald-700 text-xs block mt-0.5">
                              {formatMoney(l.totalCashSales)}
                            </span>
                            <span className="text-[9px] text-emerald-600 block mt-0.5 font-medium">
                              {Math.round(l.cashRatio)}% Cash
                            </span>
                          </div>

                          <div className="p-2 bg-amber-50/60 rounded-xl border border-amber-100/70">
                            <span className="text-[9px] uppercase font-bold text-amber-800 block">Credit Sale</span>
                            <span className="font-mono font-bold text-amber-700 text-xs block mt-0.5">
                              {formatMoney(l.totalCreditSale)}
                            </span>
                            <span className="text-[9px] text-amber-600 block mt-0.5 font-medium">
                              {l.totalCreditSale > 0 ? Math.round(100 - l.cashRatio) : 0}% Credit
                            </span>
                          </div>
                        </div>

                        {(l.duesCollected || 0) > 0 && (
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Old dues collected</span>
                            <span className="font-mono font-bold text-slate-800">{formatMoney(l.duesCollected)}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Lorry Loadings Detailed Ledger Table */}
              <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Morning Load & Evening Settlement Log
                  </span>
                  <span className="text-[11px] text-slate-500 font-semibold bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                    {getPresetLabel()}
                  </span>
                </div>

                <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
                  <table className="w-full text-left border-collapse text-xs min-w-[960px]">
                    <thead>
                      <tr className="bg-slate-50/80 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-100">
                        <th className="py-3 px-3.5">Gate Pass #</th>
                        <th className="py-3 px-3.5">Date</th>
                        <th className="py-3 px-3.5">Outlet / Manager</th>
                        <th className="py-3 px-3 text-center">Loaded</th>
                        <th className="py-3 px-3 text-center">Paid Sold</th>
                        <th className="py-3 px-3 text-center">Free</th>
                        <th className="py-3 px-3 text-center">Returned</th>
                        <th className="py-3 px-3.5 text-right">Total All Sales</th>
                        <th className="py-3 px-3.5 text-right text-emerald-700" title="Paid on the bill when it was made (cash or cheque)">Cash Sales</th>
                        <th className="py-3 px-3.5 text-right text-amber-700" title="Left unpaid on the bill when it was made">Credit Sale</th>
                        <th className="py-3 px-3.5 text-right" title="Money collected for earlier bills on this day (not part of this day's sales)">Dues Collected</th>
                        <th className="py-3 px-3.5 text-center">Status</th>
                        <th className="py-3 px-3.5 text-center print:hidden">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                      {lorryLoadings.length === 0 ? (
                        <tr>
                          <td colSpan={14} className="p-8 text-center text-slate-400">
                            No outlet loadings recorded for {getPresetLabel().toLowerCase()}.
                          </td>
                        </tr>
                      ) : (
                        lorryLoadings.map((load) => {
                          const allSales = load.totalAllSales ?? load.totalSalesAmount ?? 0;
                          const cashSales = load.totalCashSales ?? load.cashCollected ?? 0;
                          const creditSales = load.totalCreditSale ?? (load.creditGiven > 0 ? load.creditGiven : Math.max(0, allSales - cashSales));

                          return (
                            <tr key={load.id} className="hover:bg-slate-50/50 transition">
                              <td className="py-3 px-3.5 font-mono font-bold text-slate-900">{load.loadingNumber}</td>
                              <td className="py-3 px-3.5 text-slate-500 font-mono">
                                {new Date(load.date).toLocaleDateString()}
                              </td>
                              <td className="py-3 px-3.5">
                                <span className="font-bold text-slate-800 block">{load.lorry?.vehicleNumber}</span>
                                <span className="text-slate-400 text-[11px]">{load.lorry?.driverName}</span>
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">{load.totalLoadedItems}</td>
                              <td className="py-3 px-3 text-center font-mono font-bold text-emerald-600">{load.totalSoldItems}</td>
                              <td className="py-3 px-3 text-center font-mono font-semibold text-blue-600">
                                {load.totalFreeItems > 0 ? (
                                  <span className="px-1.5 py-0.2 bg-blue-50 text-blue-700 rounded font-bold text-[11px]">
                                    +{load.totalFreeItems}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">0</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-bold text-blue-600">{load.totalReturnedItems}</td>
                              <td className="py-3 px-3.5 text-right font-mono font-bold text-slate-900">{formatMoney(allSales)}</td>
                              <td className="py-3 px-3.5 text-right font-mono font-bold text-emerald-600 bg-emerald-50/20">{formatMoney(cashSales)}</td>
                              <td className="py-3 px-3.5 text-right font-mono font-bold text-amber-600 bg-amber-50/20">{formatMoney(creditSales)}</td>
                              <td className="py-3 px-3.5 text-right font-mono font-semibold text-slate-600">
                                {(load.duesCollected || 0) > 0 ? formatMoney(load.duesCollected) : <span className="text-slate-300">—</span>}
                              </td>
                              <td className="py-3 px-3.5 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${load.status === 'SETTLED'
                                      ? 'bg-slate-100 text-slate-600'
                                      : 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                    }`}
                                >
                                  {load.status}
                                </span>
                              </td>
                              <td className="py-3 px-3.5 text-center print:hidden">
                                <button
                                  type="button"
                                  onClick={() => setViewLoadingId(load.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-bold transition cursor-pointer"
                                  title="View loading details and print"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  View
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot className="bg-slate-50/90 border-t-2 border-slate-200 font-bold text-xs text-slate-900">
                      <tr>
                        <td colSpan={4} className="py-3.5 px-3.5 uppercase tracking-wider text-slate-600 font-extrabold text-[11px]">
                          All Outlets Total
                        </td>
                        <td className="py-3.5 px-3 text-center font-mono">{summary.totalLoadedItems}</td>
                        <td className="py-3.5 px-3 text-center font-mono text-emerald-600">{summary.totalSoldItems}</td>
                        <td className="py-3.5 px-3 text-center font-mono text-blue-600">{summary.totalFreeItems}</td>
                        <td className="py-3.5 px-3 text-center font-mono text-blue-600">{summary.totalReturnedItems}</td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-slate-900">{formatMoney(summary.totalAllSales)}</td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-emerald-700 bg-emerald-100/40">{formatMoney(summary.totalCashSales)}</td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-amber-700 bg-amber-100/40">{formatMoney(summary.totalCreditSale)}</td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-slate-700">{formatMoney(summary.totalDuesCollected || 0)}</td>
                        <td className="py-3.5 px-3.5 text-center font-mono text-[11px] text-slate-700">{cashRatio}% Cash</td>
                        <td className="print:hidden" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 1.5 VEHICLE WISE RETURNS & DAMAGES REPORT (Minimal, Clean & Clear) */}
        {activeTab === 'RETURNS' && returnsReport && (() => {
          const filteredItems = returnsReport.recentReturnItems.filter(item => {
            const matchesVehicle = selectedVehicleFilter === 'ALL'
              ? true
              : (selectedVehicleFilter === 'COUNTER' ? !item.lorryId : item.lorryId === selectedVehicleFilter);
            const matchesType = returnTypeFilter === 'ALL' ? true : item.returnType === returnTypeFilter;
            const searchLower = returnSearch.trim().toLowerCase();
            const matchesSearch = !searchLower ? true : (
              (item.productName && item.productName.toLowerCase().includes(searchLower)) ||
              (item.sku && item.sku.toLowerCase().includes(searchLower)) ||
              (item.customerName && item.customerName.toLowerCase().includes(searchLower)) ||
              (item.orderNumber && item.orderNumber.toLowerCase().includes(searchLower)) ||
              (item.paperBillNumber && item.paperBillNumber.toLowerCase().includes(searchLower)) ||
              (item.vehicleNumber && item.vehicleNumber.toLowerCase().includes(searchLower)) ||
              (item.reason && item.reason.toLowerCase().includes(searchLower))
            );
            return matchesVehicle && matchesType && matchesSearch;
          });

          const totalFilteredCredit = filteredItems.reduce((acc, i) => acc + i.total, 0);
          const totalFilteredQty = filteredItems.reduce((acc, i) => acc + i.quantity, 0);

          return (
            <div className="space-y-6">
              {/* Fleet Overview Cards (Minimal & Apple-Styled) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {/* 1. Total Deductions */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold uppercase tracking-wider">Total Return Credit</span>
                    <RotateCcw className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
                    {formatMoney(returnsReport.summary.totalReturnValue)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>{returnsReport.summary.totalBillsWithReturns} Bills with deductions</span>
                    <span className="font-semibold">{returnsReport.summary.totalDamageUnits + returnsReport.summary.totalResaleUnits} units</span>
                  </div>
                </div>

                {/* 2. Damage & Expired */}
                <div className="bg-rose-50/50 border border-rose-200/70 rounded-2xl p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-rose-800">
                    <span className="text-xs font-bold uppercase tracking-wider">Market Damage / Expired</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-100 text-rose-700">Deduction</span>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-rose-700 font-mono">
                    {formatMoney(returnsReport.summary.totalDamageValue)}
                  </div>
                  <div className="text-[11px] text-rose-800/80 flex items-center justify-between">
                    <span>{returnsReport.summary.totalDamageUnits} units quarantined</span>
                    <span className="text-[10px] bg-white/70 px-1.5 py-0.5 rounded font-mono font-bold">Cost Rs. 0</span>
                  </div>
                </div>

                {/* 3. Good Resellable Returns */}
                <div className="bg-emerald-50/50 border border-emerald-200/70 rounded-2xl p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-emerald-800">
                    <span className="text-xs font-bold uppercase tracking-wider">Good Resale Returns</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-700">Restocked</span>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-emerald-700 font-mono">
                    {formatMoney(returnsReport.summary.totalResaleValue)}
                  </div>
                  <div className="text-[11px] text-emerald-800/80 flex items-center justify-between">
                    <span>{returnsReport.summary.totalResaleUnits} units added back</span>
                    <span className="text-[10px] bg-white/70 px-1.5 py-0.5 rounded font-mono font-bold">In Warehouse</span>
                  </div>
                </div>

                {/* 4. Fleet Vehicles Active */}
                <div className="bg-blue-50/50 border border-blue-200/70 rounded-2xl p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between text-blue-800">
                    <span className="text-xs font-bold uppercase tracking-wider">Outlets</span>
                    <Store className="w-4 h-4 text-blue-500" />
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-blue-900 font-mono">
                    {returnsReport.summary.totalVehiclesWithReturns} Outlets
                  </div>
                  <div className="text-[11px] text-blue-700 flex items-center justify-between">
                    <span>{returnsReport.summary.totalEveningUnsoldUnits} unsold units</span>
                    <span className="text-[10px] bg-white/70 px-1.5 py-0.5 rounded font-mono font-bold">Settled</span>
                  </div>
                </div>
              </div>

              {/* Vehicle Wise Summary Cards */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Outlet-wise Return Summaries
                  </span>
                  <span className="text-xs text-slate-400 font-medium">
                    Click an outlet to filter its line items below
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {returnsReport.vehicles.map((v) => {
                    const isSelected = selectedVehicleFilter === (v.lorryId || 'COUNTER');
                    const totalVal = v.totalReturnsValue;
                    const damagePct = totalVal > 0 ? Math.round((v.damageValue / totalVal) * 100) : 0;
                    const resalePct = totalVal > 0 ? 100 - damagePct : 0;

                    return (
                      <div
                        key={v.lorryId || 'counter'}
                        onClick={() => setSelectedVehicleFilter(isSelected ? 'ALL' : (v.lorryId || 'COUNTER'))}
                        className={`cursor-pointer transition-all rounded-2xl p-4 border text-left space-y-3 ${
                          isSelected
                            ? 'bg-amber-50/70 border-amber-300 ring-2 ring-amber-400/30 shadow-sm'
                            : 'bg-white hover:bg-slate-50 border-slate-200/80 hover:border-slate-300 shadow-2xs'
                        }`}
                      >
                        {/* Vehicle Card Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <Store className={`w-4 h-4 ${v.lorryId ? 'text-blue-600' : 'text-slate-500'}`} />
                              <span className="font-bold text-sm text-slate-900 font-mono">
                                {v.vehicleNumber}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {v.driverName}
                            </p>
                          </div>
                          <div className="text-right">
                            <span className="text-sm font-extrabold text-slate-900 font-mono block">
                              {formatMoney(v.totalReturnsValue)}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {v.billsWithReturnsCount} {v.billsWithReturnsCount === 1 ? 'bill' : 'bills'}
                            </span>
                          </div>
                        </div>

                        {/* Breakdown Metrics */}
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                          <div className="bg-rose-50/60 rounded-xl p-2">
                            <span className="text-[10px] font-bold text-rose-700 block uppercase">
                              Damaged
                            </span>
                            <div className="font-mono font-bold text-rose-800 text-xs">
                              {v.damageCount} units
                            </div>
                            <div className="text-[10px] text-rose-600 font-mono">
                              {formatMoney(v.damageValue)}
                            </div>
                          </div>

                          <div className="bg-emerald-50/60 rounded-xl p-2">
                            <span className="text-[10px] font-bold text-emerald-700 block uppercase">
                              Resellable
                            </span>
                            <div className="font-mono font-bold text-emerald-800 text-xs">
                              {v.resaleCount} units
                            </div>
                            <div className="text-[10px] text-emerald-600 font-mono">
                              {formatMoney(v.resaleValue)}
                            </div>
                          </div>
                        </div>

                        {/* Visual Ratio Bar */}
                        {totalVal > 0 && (
                          <div className="space-y-1">
                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                              <div
                                style={{ width: `${damagePct}%` }}
                                className="bg-rose-500 h-full transition-all"
                                title={`Damage: ${damagePct}%`}
                              />
                              <div
                                style={{ width: `${resalePct}%` }}
                                className="bg-emerald-500 h-full transition-all"
                                title={`Resale: ${resalePct}%`}
                              />
                            </div>
                            <div className="flex justify-between text-[9px] font-mono text-slate-400">
                              <span>Damage: {damagePct}%</span>
                              <span>Resale: {resalePct}%</span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Outlet / customer / item analysis with A4 prints */}
              <ReturnsAnalysisPanel
                items={returnsReport.recentReturnItems}
                periodLabel={`${getPresetLabel()}${datePreset === 'custom' && (dateRange.from || dateRange.to) ? ` (${fmtDate(dateRange.from)} – ${fmtDate(dateRange.to)})` : ''}`}
                scopeLabel={
                  selectedVehicleFilter === 'ALL'
                    ? 'All outlets'
                    : selectedVehicleFilter === 'COUNTER'
                      ? 'Warehouse counter'
                      : returnsReport.vehicles?.find((v) => v.lorryId === selectedVehicleFilter)?.vehicleNumber || 'Selected outlet'
                }
              />

              {/* Line Items Filter & Detailed Table */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
                  {/* Left: Vehicle and Condition Filters */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Vehicle Quick Filter */}
                    <button
                      onClick={() => setSelectedVehicleFilter('ALL')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-xl transition ${
                        selectedVehicleFilter === 'ALL'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
                      }`}
                    >
                      All Outlets ({returnsReport.recentReturnItems.length})
                    </button>
                    {returnsReport.vehicles.map((v) => (
                      <button
                        key={v.lorryId || 'counter'}
                        onClick={() => setSelectedVehicleFilter(v.lorryId || 'COUNTER')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-xl transition ${
                          selectedVehicleFilter === (v.lorryId || 'COUNTER')
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
                        }`}
                      >
                        {v.vehicleNumber} ({v.totalReturnsCount})
                      </button>
                    ))}
                  </div>

                  {/* Right: Search & Condition Filter */}
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl px-2.5 py-1">
                      <Search className="w-3.5 h-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={returnSearch}
                        onChange={(e) => setReturnSearch(e.target.value)}
                        placeholder="Search items, customer, slip..."
                        className="text-xs bg-transparent focus:outline-none w-36 sm:w-48 text-slate-800"
                      />
                    </div>
                    <select
                      value={returnTypeFilter}
                      onChange={(e) => setReturnTypeFilter(e.target.value as any)}
                      className="text-xs bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 font-semibold text-slate-700 focus:outline-none"
                    >
                      <option value="ALL">All Conditions</option>
                      <option value="DAMAGE">💥 Damaged Only</option>
                      <option value="RESALE">✨ Resellable Only</option>
                    </select>
                  </div>
                </div>

                {/* Table */}
                <div className="overflow-x-auto border border-slate-200/80 rounded-2xl">
                  <table className="w-full text-left border-collapse text-xs min-w-[800px]">
                    <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                      <tr>
                        <th className="p-3 pl-4">Date / Time</th>
                        <th className="p-3">Outlet & Manager</th>
                        <th className="p-3">Bill / Slip #</th>
                        <th className="p-3">Customer</th>
                        <th className="p-3">Product Name & SKU</th>
                        <th className="p-3 text-center">Condition</th>
                        <th className="p-3 text-center">Return Qty</th>
                        <th className="p-3 text-right">Credit Rate</th>
                        <th className="p-3 text-right">Deduction (Rs.)</th>
                        <th className="p-3 pr-4">Reason / Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredItems.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-8 text-center text-slate-400">
                            No return or damage items found matching the selected outlet and date filter.
                          </td>
                        </tr>
                      ) : (
                        filteredItems.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                            <td className="p-3 pl-4 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                              {new Date(item.date).toLocaleDateString()}
                              <span className="block text-[10px] text-slate-400">
                                {new Date(item.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </td>
                            <td className="p-3 whitespace-nowrap">
                              <span className="font-bold text-slate-900 font-mono block">
                                {item.vehicleNumber}
                              </span>
                              <span className="text-[10px] text-slate-500">{item.driverName}</span>
                              {item.collectedVehicleNumber && item.collectedVehicleNumber !== item.vehicleNumber && (
                                <span className="block text-[10px] text-amber-600" title="Sold by the outlet above, taken back by this one">
                                  Collected by {item.collectedVehicleNumber}
                                </span>
                              )}
                            </td>
                            <td className="p-3 whitespace-nowrap font-mono">
                              <span className="font-semibold text-blue-600 block">
                                {item.paperBillNumber || item.orderNumber}
                              </span>
                              {item.paperBillNumber && (
                                <span className="text-[10px] text-slate-400">{item.orderNumber}</span>
                              )}
                            </td>
                            <td className="p-3">
                              <span className="font-semibold text-slate-900 block max-w-[140px] truncate" title={item.customerName}>
                                {item.customerName}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className="font-bold text-slate-900 block">{item.productName}</span>
                              <span className="font-mono text-[10px] text-slate-400">{item.sku}</span>
                            </td>
                            <td className="p-3 text-center whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                item.returnType === 'DAMAGE'
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200/80'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200/80'
                              }`}>
                                {item.returnType === 'DAMAGE' ? '💥 Damaged' : '✨ Resellable'}
                              </span>
                            </td>
                            <td className="p-3 text-center font-mono font-bold text-slate-900">
                              {item.quantity} {item.unit}
                            </td>
                            <td className="p-3 text-right font-mono text-slate-600">
                              {formatMoney(item.unitPrice)}
                            </td>
                            <td className="p-3 text-right font-mono font-bold text-rose-600 whitespace-nowrap">
                              -{formatMoney(item.total)}
                            </td>
                            <td className="p-3 pr-4 text-slate-500 italic max-w-[160px] truncate" title={item.reason || '—'}>
                              {item.reason || '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredItems.length > 0 && (
                      <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold text-slate-900">
                        <tr>
                          <td colSpan={6} className="p-3 pl-4">
                            Total Filtered Returns ({filteredItems.length} records)
                          </td>
                          <td className="p-3 text-center font-mono font-black text-slate-900">
                            {totalFilteredQty}
                          </td>
                          <td className="p-3" />
                          <td className="p-3 text-right font-mono font-black text-rose-600">
                            -{formatMoney(totalFilteredCredit)}
                          </td>
                          <td className="p-3 pr-4" />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 2. SALES REPS REPORT */}
        {activeTab === 'REPS' && (() => {
          if (!repReport) {
            return (
              <div className="py-12 text-center text-slate-400">
                <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm font-semibold">No Cashier data found for this period.</p>
              </div>
            );
          }

          const { summary, repSummaries } = repReport;
          const repOrders = selectedRepId
            ? repReport.repOrders.filter((o) => o.repId === selectedRepId)
            : repReport.repOrders;
          const cashRatio = summary.totalRepSales > 0 ? (summary.totalRepCash / summary.totalRepSales) * 100 : 0;
          const creditRatio = summary.totalRepSales > 0 ? (summary.totalRepCredit / summary.totalRepSales) * 100 : 0;

          return (
            <div className="space-y-6">
              {/* Team 4-Card Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Total Cashier Sales
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-xl sm:text-2xl font-bold text-slate-900">
                      {formatMoney(summary.totalRepSales)}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {summary.totalRepBills} Bills
                    </span>
                  </div>
                </div>

                <div className="p-4 bg-emerald-50/50 border border-emerald-200/70 rounded-2xl space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 block">
                    Cash Collected
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-xl sm:text-2xl font-bold text-emerald-700">
                      {formatMoney(summary.totalRepCash)}
                    </span>
                    <span className="text-xs font-bold text-emerald-600">
                      {Math.round(cashRatio)}% Total
                    </span>
                  </div>
                </div>

                <div className="p-4 bg-amber-50/50 border border-amber-200/70 rounded-2xl space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 block">
                    Credit Given
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-xl sm:text-2xl font-bold text-amber-700">
                      {formatMoney(summary.totalRepCredit)}
                    </span>
                    <span className="text-xs font-bold text-amber-600">
                      {Math.round(creditRatio)}% Total
                    </span>
                  </div>
                </div>

                <div className="p-4 bg-blue-50/50 border border-blue-200/70 rounded-2xl space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800 block">
                    Active Cashiers
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-xl sm:text-2xl font-bold text-blue-700">
                      {summary.activeRepsCount}
                    </span>
                  </div>
                </div>
              </div>

              {/* Cash vs Credit Team Bar */}
              <div className="p-4 bg-slate-50/70 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex justify-between items-center text-xs font-semibold">
                  <span className="text-emerald-700 flex items-center gap-1.5 font-bold">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                    Cash Collected: {formatMoney(summary.totalRepCash)} ({Math.round(cashRatio)}%)
                  </span>
                  <span className="text-amber-700 flex items-center gap-1.5 font-bold">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                    Credit Given: {formatMoney(summary.totalRepCredit)} ({Math.round(creditRatio)}%)
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden flex">
                  <div
                    style={{ width: `${cashRatio}%` }}
                    className="bg-emerald-500 h-full transition-all duration-300"
                  />
                  <div
                    style={{ width: `${creditRatio}%` }}
                    className="bg-amber-500 h-full transition-all duration-300"
                  />
                </div>
              </div>

              {/* Sales by cashier */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Sales by Cashier
                  </h3>
                  <span className="text-xs text-slate-400">
                    {repSummaries.length} cashiers
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {repSummaries.map((r) => {
                    return (
                      <div key={r.repId} className="p-4 bg-white border border-slate-200/80 rounded-2xl shadow-2xs space-y-3.5 hover:border-slate-300 transition">
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 text-sm">{r.fullName}</span>
                            </div>
                            <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md text-[11px]">
                                {r.vehicleNumber || 'No Outlet'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Period Sales Header */}
                        <div className="flex items-baseline justify-between pt-1">
                          <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Period Sales</span>
                          <div className="text-right">
                            <span className="font-mono font-bold text-slate-900 text-base">
                              {formatMoney(r.periodSales)}
                            </span>
                            {(r.periodReturnsDeducted ?? 0) > 0 && (
                              <span className="text-[10px] font-mono font-semibold text-amber-700 block">
                                -{formatMoney(r.periodReturnsDeducted || 0)} returns
                              </span>
                            )}
                            <span className="text-[11px] text-slate-400 block">
                              {r.ordersCount} bills
                            </span>
                          </div>
                        </div>

                        <div className="flex justify-between items-baseline text-xs">
                          <span className="text-slate-500 font-medium">Month-to-Date</span>
                          <span className="font-mono font-bold text-slate-800">{formatMoney(r.monthToDateSales)}</span>
                        </div>

                        {/* Cash vs Credit Mini Cards */}
                        <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
                          <div className="p-2 bg-emerald-50/60 rounded-xl border border-emerald-100/70">
                            <span className="text-[9px] uppercase font-bold text-emerald-800 block">Cash Sales</span>
                            <span className="font-mono font-bold text-emerald-700 text-xs block mt-0.5">
                              {formatMoney(r.periodCash)}
                            </span>
                            <span className="text-[9px] text-emerald-600 block mt-0.5 font-medium">
                              {Math.round(r.cashRatio)}% Cash
                            </span>
                          </div>

                          <div className="p-2 bg-amber-50/60 rounded-xl border border-amber-100/70">
                            <span className="text-[9px] uppercase font-bold text-amber-800 block">Credit Sales</span>
                            <span className="font-mono font-bold text-amber-700 text-xs block mt-0.5">
                              {formatMoney(r.periodCredit)}
                            </span>
                            <span className="text-[9px] text-amber-600 block mt-0.5 font-medium">
                              {r.periodCredit > 0 ? Math.round(100 - r.cashRatio) : 0}% Credit
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Selected rep: credit items & returns deducted */}
              <RepCreditReturnsPanel
                reps={repSummaries.map((r) => ({ id: r.repId, fullName: r.fullName }))}
                selectedRepId={selectedRepId}
                onSelectRep={setSelectedRepId}
                detail={repDetail}
                loading={repDetailLoading}
                periodLabel={getPresetLabel()}
              />

              {/* Rep Orders Detailed Ledger Table */}
              <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Bills by Cashier
                  </span>
                  <span className="text-[11px] text-slate-500 font-semibold bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                    {repOrders.length} Invoices • {getPresetLabel()}
                  </span>
                </div>

                <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
                  <table className="w-full text-left border-collapse text-xs min-w-[840px]">
                    <thead>
                      <tr className="bg-slate-50/80 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-100">
                        <th className="py-3 px-3.5">Bill #</th>
                        <th className="py-3 px-3.5">Date</th>
                        <th className="py-3 px-3.5">Cashier</th>
                        <th className="py-3 px-3.5">Retail Client</th>
                        <th className="py-3 px-3.5">Outlet</th>
                        <th className="py-3 px-3.5 text-right">Net Total</th>
                        <th className="py-3 px-3.5 text-right" title="Paid on the bill when it was made (cash or cheque)">Paid on Bill</th>
                        <th className="py-3 px-3.5">Method</th>
                        <th className="py-3 px-3.5 text-center">Status</th>
                        {(onViewInvoice || onEditBill) && <th className="py-3 px-3.5 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {repOrders.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-slate-400">
                            No bills found for the selected period.
                          </td>
                        </tr>
                      ) : (
                        repOrders.map((ord) => (
                          <tr key={ord.orderId} className="hover:bg-slate-50/60 transition">
                            <td className="py-3 px-3.5 font-mono font-bold text-slate-900">
                              <div>{ord.orderNumber}</div>
                              {ord.paperBillNumber && (
                                <div className="text-[10px] text-blue-600 font-normal">Slip #{ord.paperBillNumber}</div>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-600">
                              {new Date(ord.createdAt).toLocaleDateString()}
                              <span className="text-[10px] text-slate-400 block">
                                {new Date(ord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </td>
                            <td className="py-3 px-3.5 font-semibold text-slate-900">
                              {ord.repName}
                            </td>
                            <td className="py-3 px-3.5">
                              <span className="font-semibold text-slate-900 block">{ord.customerName}</span>
                              <span className="text-[10px] font-mono text-slate-400">{ord.customerCode}</span>
                            </td>
                            <td className="py-3 px-3.5 text-slate-600">
                              <span className="font-medium text-slate-800 block">{ord.vehicleNumber || 'Warehouse'}</span>
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono font-bold text-slate-900">
                              {formatMoney(ord.netTotal)}
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono text-emerald-700 font-semibold">
                              {formatMoney(ord.paidAtBilling ?? ord.cashReceived)}
                            </td>
                            <td className="py-3 px-3.5">
                              <span className="font-semibold text-slate-700">{ord.paymentMethod}</span>
                              {ord.chequeNumber && (
                                <span className="text-[10px] text-purple-600 block font-mono">
                                  #{ord.chequeNumber}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  ord.paymentStatus === 'PAID'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                                }`}
                              >
                                {ord.paymentStatus}
                              </span>
                            </td>
                            {(onViewInvoice || onEditBill) && (
                              <td className="py-3 px-3.5 text-right whitespace-nowrap">
                                {onViewInvoice && (
                                  <button
                                    type="button"
                                    onClick={() => onViewInvoice({ id: ord.orderId, orderNumber: ord.orderNumber } as Order)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                                  >
                                    View
                                  </button>
                                )}
                                {onEditBill && (
                                  <button
                                    type="button"
                                    onClick={() => onEditBill(ord.orderId)}
                                    className="ml-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot className="bg-slate-50/90 border-t-2 border-slate-200 font-bold text-xs text-slate-900">
                      <tr>
                        <td colSpan={5} className="py-3.5 px-3.5 uppercase tracking-wider text-slate-600 font-extrabold text-[11px]">
                          Total All Cashiers Orders
                        </td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-slate-900">
                          {formatMoney(summary.totalRepSales)}
                        </td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-emerald-700 bg-emerald-100/40">
                          {formatMoney(summary.totalRepCash)}
                        </td>
                        <td colSpan={2} className="py-3.5 px-3.5 text-center font-mono text-[11px] text-slate-700">
                          {Math.round(cashRatio)}% Cash Collected
                        </td>
                        {(onViewInvoice || onEditBill) && <td />}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 3. SALES REPORT */}
        {activeTab === 'SALES' && salesData && (
          <div className="space-y-4 sm:space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 bg-slate-50/70 p-4 sm:p-6 rounded-2xl border border-slate-100">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-0.5 sm:mb-1">
                  Total Bills ({getPresetLabel()})
                </span>
                <span className="text-xl sm:text-2xl font-bold text-slate-900">{salesData.ordersCount}</span>
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-0.5 sm:mb-1">
                  Gross Subtotal
                </span>
                <span className="text-xl sm:text-2xl font-bold text-slate-900 font-mono">{formatMoney(salesData.totalGross)}</span>
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-0.5 sm:mb-1">
                  Net Sales
                </span>
                <span className="text-xl sm:text-2xl font-bold text-emerald-700 font-mono">{formatMoney(salesData.totalNet)}</span>
              </div>
            </div>

            <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
              <table className="w-full text-left border-collapse text-sm min-w-[720px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wider border-b border-slate-100">
                    <th className="py-3 px-3.5">Bill #</th>
                    <th className="py-3 px-3.5">Paper Slip</th>
                    <th className="py-3 px-3.5">Outlet</th>
                    <th className="py-3 px-3.5">Retail Client</th>
                    <th className="py-3 px-3.5 text-right">Subtotal</th>
                    <th className="py-3 px-3.5 text-right">Net Total</th>
                    <th className="py-3 px-3.5 text-right">Cash Paid</th>
                    <th className="py-3 px-3.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesData.orders.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        No sales bills found for {getPresetLabel().toLowerCase()}.
                      </td>
                    </tr>
                  ) : (
                    salesData.orders.map((o: any) => (
                      <tr key={o.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-3.5 font-mono font-bold text-slate-900">{o.orderNumber}</td>
                        <td className="py-3 px-3.5 font-mono font-semibold text-blue-600">{o.paperBillNumber || '—'}</td>
                        <td className="py-3 px-3.5 text-slate-700 font-medium">{o.lorry?.vehicleNumber || 'Warehouse'}</td>
                        <td className="py-3 px-3.5 font-semibold text-slate-900">{o.customer.name}</td>
                        <td className="py-3 px-3.5 text-right font-mono text-slate-600">{formatMoney(o.subtotal)}</td>
                        <td className="py-3 px-3.5 text-right font-mono font-bold text-slate-900">{formatMoney(o.netTotal)}</td>
                        <td className="py-3 px-3.5 text-right font-mono font-semibold text-emerald-600">{formatMoney(o.cashAtBilling ?? o.cashReceived)}</td>
                        <td className="py-3 px-3.5 text-center">
                          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200/60">
                            {o.paymentMethod} • {o.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. STOCK MOVEMENTS REPORT */}
        {activeTab === 'STOCK' && (
          <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
            <table className="w-full text-left border-collapse text-sm min-w-[720px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wider border-b border-slate-100">
                  <th className="py-3 px-3.5">Timestamp</th>
                  <th className="py-3 px-3.5">SKU</th>
                  <th className="py-3 px-3.5">Product Name</th>
                  <th className="py-3 px-3.5">Movement Type</th>
                  <th className="py-3 px-3.5 text-right">Qty Units</th>
                  <th className="py-3 px-3.5">Reference / Gate Pass</th>
                  <th className="py-3 px-3.5">Audit Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stockMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      No stock movements recorded for {getPresetLabel().toLowerCase()}.
                    </td>
                  </tr>
                ) : (
                  stockMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-3.5 text-slate-500 font-mono text-xs">
                        {new Date(m.createdAt).toLocaleDateString()} {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-3.5 font-mono font-bold text-slate-900">{m.product.sku}</td>
                      <td className="py-3 px-3.5 font-semibold text-slate-900">{m.product.name}</td>
                      <td className="py-3 px-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${m.type === 'INBOUND' || m.type === 'LORRY_RETURN'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                              : m.type === 'LORRY_LOAD' || m.type === 'OUTBOUND'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                            }`}
                        >
                          {m.type === 'INBOUND' && <ArrowDownRight className="w-3.5 h-3.5" />}
                          {m.type === 'LORRY_RETURN' && <RotateCcw className="w-3.5 h-3.5" />}
                          {m.type === 'LORRY_LOAD' && <Store className="w-3.5 h-3.5" />}
                          {{ INBOUND: 'Stock in', LORRY_LOAD: 'Sent to outlet', LORRY_RETURN: 'Back from outlet', LORRY_TRANSFER: 'Between outlets', OUTBOUND: 'Stock out', ADJUSTMENT: 'Changed by hand', RETURN: 'Customer return', DAMAGE_RETURN: 'Damaged return', ISSUE_CORRECTION: 'Delivery corrected', SECTION_ISSUE: 'Supplies given', OUTLET_LOSS: 'Lost at outlet', OUTLET_FOUND: 'Found at outlet', PRODUCTION_ISSUE: 'Sent to production', PRODUCTION_RETURN: 'Back from production', PRODUCTION_COUNT: 'Production count', MANUFACTURING_CONSUMPTION: 'Used in a batch', MANUFACTURING_OUTPUT: 'Made in a batch' }[m.type] || m.type}
                        </span>
                      </td>
                      <td className={`p-3 text-right font-mono font-bold ${m.quantity > 0 ? 'text-emerald-700' : 'text-slate-800'}`}>
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td className="p-3 font-mono text-slate-600">{m.referenceId || '—'}</td>
                      <td className="p-3 text-slate-500">{m.notes || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 6. PAYMENTS RECEIVED */}
        {activeTab === 'PAYMENTS' && (
          <PaymentsReceivedPanel
            ref={paymentsPanelRef}
            data={paymentsData}
            loading={loading}
            periodLabel={`${getPresetLabel()}${datePreset === 'custom' && (dateRange.from || dateRange.to) ? ` (${fmtDate(dateRange.from)} – ${fmtDate(dateRange.to)})` : ''}`}
          />
        )}

        {/* 5. CUSTOMER BALANCES REPORT */}
        {activeTab === 'BALANCES' && balancesData && (
          <RouteCustomerOutstandingPanel />
        )}
      </div>
      )}

      {viewLoadingId && (
        <LoadingDetailModal
          loadingId={viewLoadingId}
          onClose={() => setViewLoadingId(null)}
          onViewBill={onViewInvoice ? openBillFromLoading : undefined}
        />
      )}

    </div>
  );
};
