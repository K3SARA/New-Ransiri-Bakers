export type Role = 'ADMIN' | 'MANAGER' | 'STORE' | 'PRODUCTION' | 'REP';
export const ROLE_NAMES: Record<Role, string> = { ADMIN: 'Owner', MANAGER: 'Manager', STORE: 'Store keeper', PRODUCTION: 'Producer', REP: 'Cashier' };

export interface ControlRules {
  sections: string[];
  consumableBlocks: boolean;
  outputTolerance: number;
  deductionsAllowed: boolean;
  normalHours: number;
}

export interface Shift {
  id: string; userId: string; userName: string; employeeId?: string | null; lorryId?: string | null; lorryName?: string | null;
  status: 'OPEN' | 'CLOSED'; startedAt: string; endedAt?: string | null; minutes: number; openingCash: number; endedByName?: string | null;
}

export interface ControlMe {
  shift: Shift | null;
  deliveries: number;
  blocked?: number;
  problems?: number;
  actions?: number;
  noOutlet?: boolean;
  countDrawer?: boolean;
  lastCashLeft?: number | null;
  othersWorking?: string[];
}

export interface IssueItem {
  id: string; productId: string; productName: string; unit: string;
  issuedQty: number; issuedFreeQty: number; receivedQty?: number | null; receivedFreeQty?: number | null;
}
export interface StockIssue {
  id: string; issueNumber: string; kind: 'OUTLET' | 'TRANSFER' | 'PRODUCTION' | 'RETURN' | 'SECTION' | 'COUNT'; status: 'WAITING' | 'RECEIVED' | 'BLOCKED' | 'CANCELLED';
  destName: string; sourceName: string; lorryId?: string | null; runId?: string | null; notes?: string | null;
  issuedById?: string | null; issuedByName?: string | null; issuedAt: string;
  receivedByName?: string | null; receivedNote?: string | null; receivedAt?: string | null; items: IssueItem[];
}

/** inMain and value are left out for people who may not see them. */
export interface ProductionItem { id: string; name: string; unit: string; inProduction: number; inMain?: number; value?: number }
export interface ProductionStockData {
  items: ProductionItem[]; waiting: number; blocked: number; countOnHold: boolean; lastCount: { at: string; by: string } | null;
}

export interface DayCloseItem {
  id: string; productId: string; productName: string; unit: string;
  openingQty: number; addedQty: number; transferInQty: number; transferOutQty: number; soldQty: number; freeQty: number; returnedQty: number;
  expectedQty: number; countedQty: number; difference: number; reason?: string | null;
}
export interface DayClose {
  id: string; closeNumber: string; lorryId: string; lorryName: string; closedByName: string; startedAt: string; closedAt: string;
  bills: number; totalSales: number; creditSales: number; chequeSales: number; openingCash: number; cashSales: number; cashCollections: number;
  cashExpenses: number; expectedCash: number; countedCash: number; cashHandover: number; cashLeft: number; cashDifference: number;
  cashReason?: string | null; notes?: string | null; items: DayCloseItem[];
}

export interface Problem {
  id: string; problemNumber: string; kind: 'DELIVERY' | 'OUTPUT' | 'STOCK' | 'CASH' | 'PRODUCTION'; status: 'OPEN' | 'CLOSED'; title: string; place: string;
  productName?: string | null; unit?: string | null; quantity: number; amount: number; userName?: string | null; staffReason?: string | null;
  resolution?: string | null; managerNote?: string | null; resolvedByName?: string | null; createdAt: string; resolvedAt?: string | null;
  issue?: StockIssue | null; run?: { batchNumber: string; targetQuantity: number; reportedQuantity?: number | null } | null;
  close?: DayClose | null; employeeId?: string | null;
}

export interface StaffAction {
  id: string; actionNumber: string; employeeId: string; employeeName: string; type: 'WARNING' | 'DEDUCTION'; amount: number; reason: string;
  status: 'WAITING' | 'APPROVED' | 'REJECTED' | 'APPLIED'; createdByName?: string | null; decidedByName?: string | null; decidedAt?: string | null; createdAt: string;
}

export interface ClosePrepare {
  lorryName: string; askOpening: boolean; openingCash: number;
  waiting: { id: string; issueNumber: string }[]; blocked: { id: string; issueNumber: string }[];
  items: { productId: string; name: string; unit: string }[];
}
export interface CloseCheck {
  cash: { openingCash: number; cashSales: number; cashCollections: number; cashExpenses: number; expectedCash: number; countedCash: number; cashDifference: number };
  differences: { productId: string; name: string; unit: string; expected: number; counted: number; difference: number }[];
}
export interface CloseResult { id: string; closeNumber: string; problems: number; cashLeft: number }

export interface DailySummaryData {
  date: string; closes: DayClose[]; problems: Problem[]; shifts: Shift[];
  notClosed: { lorryId: string; lorryName: string; bills: number; totalSales: number; cashSales: number }[];
}
