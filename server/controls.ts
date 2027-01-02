import type { Express, Request, Response } from 'express';
import { sessionUser, isManagement, SessionUser } from './auth';

/**
 * Control features: issue notes that must be counted on receipt, blocks on mismatches, shifts,
 * day close with a physical count, problems settled by a manager, warnings and deductions.
 *
 * Rule of the whole file: a count that does not match never changes stock or cash by itself. It is
 * saved as a Problem, and only a manager's decision moves anything.
 */
interface Deps {
  prisma: any;
  roundQty: (n: number) => number;
  roundMoney: (n: number) => number;
  parseQty: (v: any) => number;
  assertQtyAllowed: (product: { name: string; unit?: string | null }, ...qtys: number[]) => void;
  localYmd: (d: Date) => string;
  nextGatePassNumber: (db: any) => Promise<string>;
  roundQtyNoise: (db: any) => Promise<void>;
  computeLoadingTotals: (db: any, loadingId: string) => Promise<any>;
  syncLoadingTotals: (db: any, loadingId: string) => Promise<void>;
  settleCashOnly: (tx: any, lorry: any, loadingId: string, cash: any, notes: any) => Promise<any>;
  walkInCustomer: (db: any) => Promise<any>;
  saveAttendance: (employeeId: string, date: unknown, fields: Record<string, any>) => Promise<any>;
  clientMoment: (v: unknown) => Date | undefined;
}
let D: Deps;
const EPS = 0.0005;
const TX = { timeout: 30000, maxWait: 10000 };
const text = (v: any, max = 500) => String(v ?? '').trim().slice(0, max);
const who = (u: SessionUser) => ({ id: u.id, name: u.fullName || u.username });

// ---------------------------------------------------------------------------
// Rules the owner can change
// ---------------------------------------------------------------------------
export const DEFAULT_RULES = {
  sections: ['Production', 'Packing', 'Cleaning', 'Sales', 'Office'] as string[],
  consumableBlocks: false, // a wrong count of cost-only items stops the handover (true) or is only noted (false)
  outputTolerance: 0, // % a finished batch may differ from the plan without approval
  deductionsAllowed: false, // salary deductions may be attached to a problem
  normalHours: 0 // hours in a normal day; longer shifts count as overtime. 0 = overtime is entered by hand
};
export type Rules = typeof DEFAULT_RULES;
export async function getRules(db: any = D.prisma): Promise<Rules> {
  const row = await db.appSetting.findUnique({ where: { key: 'rules' } });
  try { return { ...DEFAULT_RULES, ...(row ? JSON.parse(row.value) : {}) }; } catch { return { ...DEFAULT_RULES }; }
}
async function saveRules(input: any) {
  const now = await getRules();
  const num = (v: any, old: number, max: number) => (v === undefined ? old : Math.min(max, Math.max(0, Number(v) || 0)));
  const sections = Array.isArray(input?.sections)
    ? [...new Set<string>(input.sections.map((s: any) => text(s, 40)).filter(Boolean))].slice(0, 20) : now.sections;
  const rules: Rules = {
    sections: sections.length ? sections : now.sections,
    consumableBlocks: input?.consumableBlocks === undefined ? now.consumableBlocks : !!input.consumableBlocks,
    deductionsAllowed: input?.deductionsAllowed === undefined ? now.deductionsAllowed : !!input.deductionsAllowed,
    outputTolerance: num(input?.outputTolerance, now.outputTolerance, 100),
    normalHours: num(input?.normalHours, now.normalHours, 24)
  };
  const value = JSON.stringify(rules);
  await D.prisma.appSetting.upsert({ where: { key: 'rules' }, update: { value }, create: { key: 'rules', value } });
  return rules;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
/** Next number of the day in a series, e.g. ISS-20270102-003 */
async function nextNumber(db: any, model: string, field: string, prefix: string) {
  const start = `${prefix}-${D.localYmd(new Date()).replace(/-/g, '')}-`;
  const rows = await db[model].findMany({ where: { [field]: { startsWith: start } }, select: { [field]: true } });
  const max = rows.reduce((m: number, r: any) => Math.max(m, parseInt(r[field].slice(start.length), 10) || 0), 0);
  return start + String(max + 1).padStart(3, '0');
}

async function openProblem(tx: any, data: any) {
  return tx.problem.create({ data: { problemNumber: await nextNumber(tx, 'problem', 'problemNumber', 'PRB'), ...data } });
}

/** The outlet's open gate pass; a new one is opened if there is none. */
async function openSheet(tx: any, lorryId: string, note: string) {
  const open = await tx.lorryLoading.findFirst({
    where: { lorryId, status: { in: ['LOADED', 'IN_TRANSIT'] } }, orderBy: { date: 'desc' }, include: { items: true }
  });
  if (open) {
    // A sheet left open from before the last settlement is stale
    const later = await tx.lorryLoading.findFirst({ where: { lorryId, status: 'SETTLED', date: { gt: open.date } }, select: { id: true } });
    if (!later) return { sheet: open, isNew: false };
  }
  const lorry = await tx.lorry.findUniqueOrThrow({ where: { id: lorryId } });
  const sheet = await tx.lorryLoading.create({
    data: { loadingNumber: await D.nextGatePassNumber(tx), lorryId, routeId: lorry.routeId, status: 'LOADED', notes: note },
    include: { items: true }
  });
  return { sheet, isNew: true };
}

async function bumpLine(tx: any, sheet: any, productId: string, inc: Record<string, number>) {
  const line = await tx.lorryLoadingItem.findFirst({ where: { loadingId: sheet.id, productId } });
  if (line) {
    await tx.lorryLoadingItem.update({ where: { id: line.id }, data: Object.fromEntries(Object.entries(inc).map(([k, v]) => [k, { increment: v }])) });
  } else {
    await tx.lorryLoadingItem.create({ data: { loadingId: sheet.id, productId, loadedQty: 0, ...inc } });
  }
}

const bumpOutlet = (tx: any, lorryId: string, productId: string, qty: number, free: number) =>
  tx.lorryStock.upsert({
    where: { lorryId_productId: { lorryId, productId } },
    update: { quantity: { increment: qty }, freeQuantity: { increment: free } },
    create: { lorryId, productId, quantity: qty, freeQuantity: free }
  });

const move = (tx: any, productId: string, type: string, quantity: number, referenceId: string | null, notes: string, isFreeIssue = false) =>
  tx.stockMovement.create({ data: { productId, type, quantity: D.roundQty(quantity), referenceId, notes, isFreeIssue } });

/** Take goods from main stock; says clearly when there is not enough. */
async function takeFromMain(tx: any, productId: string, qty: number, free: number) {
  const done = await tx.product.updateMany({
    where: { id: productId, ...(qty > 0 ? { currentStock: { gte: qty - EPS } } : {}), ...(free > 0 ? { freeStock: { gte: free - EPS } } : {}) },
    data: { currentStock: { decrement: qty }, freeStock: { decrement: free } }
  });
  if (!done.count) {
    const p = await tx.product.findUnique({ where: { id: productId } });
    throw new Error(`Not enough "${p?.name || 'item'}" in main stock. Needed: ${D.roundQty(qty + free)} ${p?.unit || ''}. In stock: ${D.roundQty((p?.currentStock || 0) + (free > 0 ? p?.freeStock || 0 : 0))} ${p?.unit || ''}.`);
  }
}

/** Take ingredients from the production area. */
async function takeFromProduction(tx: any, productId: string, qty: number) {
  const done = await tx.product.updateMany({ where: { id: productId, productionStock: { gte: qty - EPS } }, data: { productionStock: { decrement: qty } } });
  if (done.count) return;
  const p = await tx.product.findUnique({ where: { id: productId } });
  throw new Error(`Not enough "${p?.name || 'item'}" in Production Stock. Needed: ${D.roundQty(qty)} ${p?.unit || ''}. In production: ${D.roundQty(p?.productionStock || 0)} ${p?.unit || ''}. Ask the owner to send more.`);
}

/** Same product on two rows becomes one row; empty rows are dropped. */
export async function mergeRows(tx: any, items: any[]) {
  const wanted = new Map<string, { qty: number; free: number }>();
  for (const it of Array.isArray(items) ? items : []) {
    const qty = D.parseQty(it?.quantity), free = D.parseQty(it?.freeQuantity);
    if (!it?.productId || (qty <= 0 && free <= 0)) continue;
    const w = wanted.get(it.productId) || { qty: 0, free: 0 };
    wanted.set(it.productId, { qty: D.roundQty(w.qty + qty), free: D.roundQty(w.free + free) });
  }
  if (!wanted.size) throw new Error('Enter a quantity for at least one item.');
  const rows: { product: any; qty: number; free: number }[] = [];
  for (const [id, w] of wanted) {
    const product = await tx.product.findUniqueOrThrow({ where: { id } });
    D.assertQtyAllowed(product, w.qty, w.free);
    rows.push({ product, ...w });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Issue notes: goods leave, the receiver counts them
// ---------------------------------------------------------------------------
/** An outlet with a delivery problem gets nothing more, and sends nothing, until a manager clears it. */
export async function assertOutletClear(tx: any, lorryId: string) {
  const stuck = await tx.stockIssue.findFirst({ where: { status: 'BLOCKED', OR: [{ lorryId }, { fromLorryId: lorryId }] } });
  if (stuck) {
    throw new Error(`Stopped: delivery ${stuck.issueNumber} to ${stuck.destName} did not match and is waiting for a manager. Clear it in "Needs Attention" first.`);
  }
}

export async function createIssue(tx: any, user: SessionUser, head: any, rows: { product: any; qty: number; free: number }[]) {
  return tx.stockIssue.create({
    data: {
      issueNumber: head.issueNumber || await nextNumber(tx, 'stockIssue', 'issueNumber', 'ISS'),
      ...head,
      issuedById: user.id,
      issuedByName: who(user).name,
      items: { create: rows.map(r => ({ productId: r.product.id, productName: r.product.name, unit: r.product.unit, issuedQty: r.qty, issuedFreeQty: r.free, unitCost: r.product.costPrice || 0 })) }
    },
    include: { items: true }
  });
}

/** Goods accepted at their destination. */
async function deliver(tx: any, issue: any) {
  const items = issue.items.filter((i: any) => (i.receivedQty || 0) > 0 || (i.receivedFreeQty || 0) > 0);
  if (issue.kind === 'OUTLET' || issue.kind === 'TRANSFER') {
    if (!items.length) return;
    const transfer = issue.kind === 'TRANSFER';
    const { sheet, isNew } = await openSheet(tx, issue.lorryId, `Stock received on ${issue.issueNumber}`);
    let units = 0;
    for (const i of items) {
      const q = i.receivedQty || 0, f = i.receivedFreeQty || 0;
      units += q + f;
      await bumpOutlet(tx, issue.lorryId, i.productId, q, f);
      await bumpLine(tx, sheet, i.productId, transfer ? { transferredInQty: q, transferredInFreeQty: f } : { loadedQty: q, loadedFreeQty: f });
      if (transfer) for (const [n, free] of [[q, false], [f, true]] as [number, boolean][]) {
        if (n > 0) await move(tx, i.productId, 'LORRY_TRANSFER', n, issue.issueNumber, `Received at ${issue.destName} from ${issue.sourceName}`, free);
      }
    }
    await tx.lorryLoading.update({
      where: { id: sheet.id },
      data: {
        ...(transfer ? {} : { totalLoadedItems: { increment: D.roundQty(units) } }),
        ...(isNew ? {} : { notes: [sheet.notes, `[Top-up ${issue.issueNumber}: ${D.roundQty(units)} units received]`].filter(Boolean).join('\n') })
      }
    });
    if (transfer && issue.transferId) await tx.lorryTransfer.update({ where: { id: issue.transferId }, data: { toLoadingId: sheet.id } });
  } else if (issue.kind === 'PRODUCTION' && !issue.runId) {
    for (const i of items) await tx.product.update({ where: { id: i.productId }, data: { productionStock: { increment: i.receivedQty } } });
  } else if (issue.kind === 'RETURN') {
    for (const i of items) {
      await tx.product.update({ where: { id: i.productId }, data: { currentStock: { increment: i.receivedQty } } });
      await move(tx, i.productId, 'PRODUCTION_RETURN', i.receivedQty, issue.issueNumber, 'Came back from production');
    }
  } else if (issue.kind === 'PRODUCTION' && issue.runId) {
    // Batches started before Production Stock existed took their ingredients straight from main stock. The batch cost follows what really reached production
    const run = await tx.productionRun.findUniqueOrThrow({ where: { id: issue.runId }, include: { items: true } });
    let material = 0;
    for (const line of run.items) {
      const got = issue.items.find((i: any) => i.productId === line.productId)?.receivedQty ?? line.actualQuantity;
      const cost = got * line.unitCost;
      material += cost;
      await tx.productionRunItem.update({ where: { id: line.id }, data: { actualQuantity: got, lineCost: cost } });
    }
    const total = material + run.overheadCost;
    await tx.productionRun.update({ where: { id: run.id }, data: { status: 'IN_PROGRESS', totalRawMaterialCost: material, totalProductionCost: total, unitCost: run.targetQuantity ? total / run.targetQuantity : 0 } });
  }
}

/** Put goods back where they came from (+), or take the extra from there (-). */
async function adjustSource(tx: any, issue: any, item: any, qty: number, free: number, why: string) {
  if (Math.abs(qty) < EPS && Math.abs(free) < EPS) return;
  if (issue.kind === 'TRANSFER' && issue.fromLorryId) {
    if (qty < 0 || free < 0) {
      const st = await tx.lorryStock.findUnique({ where: { lorryId_productId: { lorryId: issue.fromLorryId, productId: item.productId } } });
      if ((st?.quantity || 0) + EPS < -qty || (st?.freeQuantity || 0) + EPS < -free) throw new Error(`${issue.sourceName} does not have that many extra "${item.productName}" in the system. Ask for a recount.`);
    }
    await bumpOutlet(tx, issue.fromLorryId, item.productId, qty, free);
    const { sheet } = await openSheet(tx, issue.fromLorryId, why);
    await bumpLine(tx, sheet, item.productId, { transferredInQty: Math.max(0, qty), transferredInFreeQty: Math.max(0, free), transferredOutQty: Math.max(0, -qty), transferredOutFreeQty: Math.max(0, -free) });
  } else if (issue.kind === 'RETURN') {
    if (qty < 0) await takeFromProduction(tx, item.productId, -qty);
    else await tx.product.update({ where: { id: item.productId }, data: { productionStock: { increment: qty } } });
  } else if (qty < 0 || free < 0) {
    await takeFromMain(tx, item.productId, Math.max(0, -qty), Math.max(0, -free));
  } else {
    await tx.product.update({ where: { id: item.productId }, data: { currentStock: { increment: qty }, freeStock: { increment: free } } });
  }
  for (const [n, isFree] of [[qty, false], [free, true]] as [number, boolean][]) {
    if (Math.abs(n) > EPS) await move(tx, item.productId, 'ISSUE_CORRECTION', n, issue.issueNumber, why, isFree);
  }
}

const PRODUCTION = 'Production';
const itemDiff = (i: any) => ({ qty: D.roundQty((i.receivedQty || 0) - i.issuedQty), free: D.roundQty((i.receivedFreeQty || 0) - i.issuedFreeQty) });

function assertMayReceive(user: SessionUser, issue: any) {
  const toOutlet = issue.kind === 'OUTLET' || issue.kind === 'TRANSFER';
  if (isManagement(user)) return;
  if (user.role === 'REP' && toOutlet && issue.lorryId === user.lorryId) return;
  // Who sends ingredients does not count them: production counts what arrives there, the store what comes back
  if (user.role === 'STORE' && (issue.kind === 'SECTION' || issue.kind === 'RETURN')) return;
  if (user.role === 'PRODUCTION' && (issue.kind === 'PRODUCTION' || (issue.kind === 'SECTION' && issue.section === PRODUCTION))) return;
  throw new Error(toOutlet ? 'Only the outlet that receives the goods (or a manager) can count them.' : 'You cannot receive this delivery.');
}

async function receiveIssue(user: SessionUser, id: string, body: any) {
  const rules = await getRules();
  return D.prisma.$transaction(async (tx: any) => {
    const issue = await tx.stockIssue.findUniqueOrThrow({ where: { id }, include: { items: true } });
    assertMayReceive(user, issue);
    const counts = new Map<string, any>((body?.counts || []).map((c: any) => [c.itemId, c.quantity]));
    const note = text(body?.note);
    let wrong = false, net = 0, value = 0;
    const counted = issue.items.map((i: any) => {
      const raw = counts.get(i.id);
      const n = Number(raw);
      if (raw === undefined || raw === null || raw === '' || !Number.isFinite(n) || n < 0) throw new Error(`Please count "${i.productName}".`);
      const total = D.roundQty(n);
      D.assertQtyAllowed({ name: i.productName, unit: i.unit }, ...(issue.kind === 'PRODUCTION' || issue.kind === 'RETURN' ? [] : [total]));
      // One count per item: regular units first, the rest are the free ones; anything extra is regular
      const sent = D.roundQty(i.issuedQty + i.issuedFreeQty);
      const free = Math.min(i.issuedFreeQty, Math.max(0, D.roundQty(total - i.issuedQty)));
      if (Math.abs(total - sent) > EPS) { wrong = true; net += total - sent; value += (total - sent) * i.unitCost; }
      return { ...i, receivedQty: D.roundQty(total - free), receivedFreeQty: free };
    });
    if (wrong && note.length < 3) throw new Error('The count does not match. Please write what happened.');
    const blocks = wrong && (issue.kind !== 'SECTION' || rules.consumableBlocks);

    // Only one person can receive it, and only once
    const claimed = await tx.stockIssue.updateMany({
      where: { id, status: 'WAITING' },
      data: { status: blocks ? 'BLOCKED' : 'RECEIVED', receivedById: user.id, receivedByName: who(user).name, receivedNote: note || null, receivedAt: new Date() }
    });
    if (!claimed.count) throw new Error('This delivery was already counted.');
    for (const i of counted) await tx.stockIssueItem.update({ where: { id: i.id }, data: { receivedQty: i.receivedQty, receivedFreeQty: i.receivedFreeQty } });

    const full = { ...issue, items: counted };
    if (wrong) {
      await openProblem(tx, {
        kind: 'DELIVERY', title: 'Delivery count does not match', place: issue.destName, lorryId: issue.lorryId, issueId: issue.id, runId: issue.runId,
        quantity: D.roundQty(net), amount: D.roundMoney(value), userId: user.id, userName: who(user).name, staffReason: note
      });
      if (blocks && issue.runId) await tx.productionRun.update({ where: { id: issue.runId }, data: { status: 'MATERIALS_BLOCKED' } });
    }
    if (!blocks) await deliver(tx, full);
    await D.roundQtyNoise(tx);
    return { status: blocks ? 'BLOCKED' : 'RECEIVED', matched: !wrong };
  }, TX);
}

async function cancelIssue(user: SessionUser, id: string) {
  return D.prisma.$transaction(async (tx: any) => {
    const issue = await tx.stockIssue.findUniqueOrThrow({ where: { id }, include: { items: true } });
    if (!isManagement(user) && issue.issuedById !== user.id) throw new Error('Only the person who sent it, or a manager, can cancel it.');
    const claimed = await tx.stockIssue.updateMany({ where: { id, status: 'WAITING' }, data: { status: 'CANCELLED', receivedByName: who(user).name, receivedAt: new Date(), receivedNote: 'Cancelled before it was received' } });
    if (!claimed.count) throw new Error('This delivery was already counted, so it cannot be cancelled.');
    for (const i of issue.items) await adjustSource(tx, issue, i, i.issuedQty, i.issuedFreeQty, `${issue.issueNumber} cancelled, goods put back`);
    if (issue.runId) await tx.productionRun.update({ where: { id: issue.runId }, data: { status: 'CANCELLED' } });
    if (issue.transferId) {
      await tx.lorryTransferItem.updateMany({ where: { transferId: issue.transferId }, data: { quantity: 0, freeQuantity: 0 } });
      await tx.lorryTransfer.update({ where: { id: issue.transferId }, data: { notes: 'Cancelled before it was received' } });
    }
    await D.roundQtyNoise(tx);
    return { status: 'CANCELLED' };
  }, TX);
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const dayRange = (d: Date) => {
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return { gte: from, lt: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) };
};

/** The day's attendance row follows the day's shifts: first in, last out, hours worked. */
async function attendanceFromShifts(employeeId: string | null, day: Date) {
  if (!employeeId) return;
  const shifts = await D.prisma.shift.findMany({ where: { employeeId, startedAt: dayRange(day) }, orderBy: { startedAt: 'asc' } });
  if (!shifts.length) return;
  const ymd = D.localYmd(day);
  const [y, m, d] = ymd.split('-').map(Number);
  const before = await D.prisma.attendance.findFirst({ where: { employeeId, date: { in: [new Date(y, m - 1, d), new Date(Date.UTC(y, m - 1, d))] } } });
  const ended = shifts.filter((s: any) => s.endedAt);
  const hours = Math.round(ended.reduce((a: number, s: any) => a + s.minutes, 0) / 60 * 100) / 100;
  const { normalHours } = await getRules();
  await D.saveAttendance(employeeId, ymd, {
    status: before?.status === 'HALF_DAY' ? 'HALF_DAY' : 'PRESENT',
    checkInTime: hhmm(shifts[0].startedAt),
    checkOutTime: ended.length === shifts.length ? hhmm(ended.reduce((a: any, s: any) => (s.endedAt > a.endedAt ? s : a)).endedAt) : null,
    workedHours: hours,
    ...(normalHours > 0 ? { otHours: Math.max(0, Math.round((hours - normalHours) * 4) / 4) } : {})
  });
}

const endShift = (tx: any, s: any, at: Date, by: string, dayCloseId: string | null = null) =>
  tx.shift.update({ where: { id: s.id }, data: { status: 'CLOSED', endedAt: at, endedByName: by, dayCloseId, minutes: Math.max(0, Math.round((at.getTime() - new Date(s.startedAt).getTime()) / 60000)) } });

const lastClose = (db: any, lorryId: string) => db.dayClose.findFirst({ where: { lorryId }, orderBy: { closedAt: 'desc' } });
const shiftsSinceClose = (db: any, lorryId: string, close: any) =>
  db.shift.findMany({ where: { lorryId, dayCloseId: null, ...(close ? { startedAt: { gte: close.closedAt } } : {}) }, orderBy: { startedAt: 'asc' } });

async function startShift(user: SessionUser, body: any) {
  const clientRef = text(body?.clientRef, 64) || null;
  if (clientRef) {
    const same = await D.prisma.shift.findFirst({ where: { clientRef } });
    if (same) return same;
  }
  const running = await D.prisma.shift.findFirst({ where: { userId: user.id, status: 'OPEN' } });
  if (running) return running;
  const startedAt = D.clientMoment(body?.startedAt) || new Date();
  const employee = await D.prisma.employee.findFirst({ where: { userId: user.id } });
  const shift = await D.prisma.$transaction(async (tx: any) => {
    const lorry = user.role === 'REP' && user.lorryId ? await tx.lorry.findUnique({ where: { id: user.lorryId } }) : null;
    let openingCash = 0;
    if (lorry) {
      const close = await lastClose(tx, lorry.id);
      // The drawer is counted once per day: by the first cashier after the last day close
      if (!(await shiftsSinceClose(tx, lorry.id, close)).length) {
        openingCash = D.roundMoney(Math.max(0, Number(body?.openingCash) || 0));
        const gap = close ? D.roundMoney(openingCash - close.cashLeft) : 0;
        if (Math.abs(gap) >= 0.01) {
          await openProblem(tx, {
            kind: 'CASH', title: 'Opening cash does not match', place: lorry.vehicleNumber, lorryId: lorry.id, amount: gap, userId: user.id, userName: who(user).name,
            staffReason: `${close.closedByName || 'The last close'} left ${close.cashLeft.toFixed(2)}, ${openingCash.toFixed(2)} was counted.${text(body?.reason) ? ` ${text(body.reason)}` : ''}`
          });
        }
      }
      await openSheet(tx, lorry.id, 'Opened at shift start');
    }
    return tx.shift.create({ data: { clientRef, userId: user.id, userName: who(user).name, employeeId: employee?.id || null, lorryId: lorry?.id || null, lorryName: lorry?.vehicleNumber || null, startedAt, openingCash } });
  }, TX);
  await attendanceFromShifts(shift.employeeId, new Date(shift.startedAt));
  return shift;
}

// ---------------------------------------------------------------------------
// Day close: count the shelves, count the drawer
// ---------------------------------------------------------------------------
async function closeFigures(tx: any, lorryId: string, openingGiven?: any) {
  const lorry = await tx.lorry.findUniqueOrThrow({ where: { id: lorryId } });
  const { sheet } = await openSheet(tx, lorryId, 'Opened for day close');
  await D.syncLoadingTotals(tx, sheet.id);
  const [loading, stocks, gaps, close, totals] = [
    await tx.lorryLoading.findUniqueOrThrow({ where: { id: sheet.id }, include: { items: { include: { product: true } }, expenses: true } }),
    await tx.lorryStock.findMany({ where: { lorryId }, include: { product: true } }),
    await tx.problem.findMany({ where: { lorryId, kind: 'STOCK', status: 'OPEN' } }),
    await lastClose(tx, lorryId),
    await D.computeLoadingTotals(tx, sheet.id)
  ];
  const products = new Map<string, any>();
  for (const s of stocks) if (Math.abs(s.quantity) > EPS || Math.abs(s.freeQuantity) > EPS) products.set(s.productId, s.product);
  for (const i of loading.items) {
    if (i.loadedQty + i.loadedFreeQty + i.carriedInQty + i.carriedInFreeQty + i.transferredInQty + i.transferredInFreeQty > EPS) products.set(i.productId, i.product);
  }
  const items = [...products.values()].sort((a, b) => a.name.localeCompare(b.name)).map(p => {
    const s = stocks.find((x: any) => x.productId === p.id);
    const l: any = loading.items.find((x: any) => x.productId === p.id) || {};
    const sum = (...k: string[]) => D.roundQty(k.reduce((a, x) => a + (l[x] || 0), 0));
    // Gaps already reported and not settled yet are left out, so the same loaf is not reported twice
    const reported = gaps.filter((g: any) => g.productId === p.id).reduce((a: number, g: any) => a + g.quantity, 0);
    return {
      product: p,
      openingQty: sum('carriedInQty', 'carriedInFreeQty'), addedQty: sum('loadedQty', 'loadedFreeQty'),
      transferInQty: sum('transferredInQty', 'transferredInFreeQty'), transferOutQty: sum('transferredOutQty', 'transferredOutFreeQty'),
      soldQty: sum('soldQty'), freeQty: sum('freeQty'), returnedQty: sum('returnedQty', 'returnedFreeQty'),
      reported: D.roundQty(reported),
      expectedQty: D.roundQty((s?.quantity || 0) + (s?.freeQuantity || 0) + reported)
    };
  });
  const shifts = await shiftsSinceClose(tx, lorryId, close);
  const openingCash = shifts.length
    ? D.roundMoney(shifts.reduce((a: number, s: any) => a + s.openingCash, 0))
    : D.roundMoney(openingGiven !== undefined && openingGiven !== null && openingGiven !== '' ? Number(openingGiven) || 0 : close?.cashLeft || 0);
  const expenses = D.roundMoney(loading.expenses.reduce((a: number, e: any) => a + e.amount, 0));
  const cash = {
    openingCash, cashSales: totals?.cashOnBills || 0, cashCollections: totals?.cashDues || 0, cashExpenses: expenses,
    expectedCash: D.roundMoney(openingCash + (totals?.cashCollected || 0) - expenses)
  };
  const sales = { bills: totals?.bills || 0, totalSales: totals?.totalSalesAmount || 0, creditSales: totals?.creditGiven || 0, chequeSales: totals?.chequeOnBills || 0 };
  return { lorry, loading, items, shifts, cash, sales };
}

const deliveriesFor = (db: any, lorryId: string, status: string) =>
  db.stockIssue.findMany({ where: { lorryId, status }, select: { id: true, issueNumber: true } });

async function closeDay(user: SessionUser, body: any, save: boolean) {
  const lorryId = user.role === 'REP' ? user.lorryId : text(body?.lorryId);
  if (!lorryId) throw new Error('Choose an outlet.');
  const waiting = await deliveriesFor(D.prisma, lorryId, 'WAITING');
  if (waiting.length) throw new Error(`First count the delivery that is waiting (${waiting.map((w: any) => w.issueNumber).join(', ')}).`);

  const result = await D.prisma.$transaction(async (tx: any) => {
    const f = await closeFigures(tx, lorryId, body?.openingCash);
    if (user.role === 'REP' && !f.shifts.some((s: any) => s.userId === user.id && s.status === 'OPEN')) throw new Error('Your shift is not open. The day may already be closed.');
    const given = new Map<string, any>((body?.counts || []).map((c: any) => [c.productId, c]));
    const lines = f.items.map(i => {
      const g = given.get(i.product.id);
      const n = Number(g?.quantity);
      if (!g || g.quantity === '' || g.quantity === null || !Number.isFinite(n) || n < 0) throw new Error(`Please count "${i.product.name}".`);
      D.assertQtyAllowed(i.product, D.roundQty(n));
      return { ...i, countedQty: D.roundQty(n), difference: D.roundQty(n - i.expectedQty), reason: text(g.reason) };
    });
    const countedCash = D.roundMoney(Number(body?.countedCash));
    if (body?.countedCash === undefined || body?.countedCash === '' || !(countedCash >= 0)) throw new Error('Please count the cash.');
    const cashDifference = D.roundMoney(countedCash - f.cash.expectedCash);
    const wrong = lines.filter(l => Math.abs(l.difference) > EPS);

    if (!save) {
      return {
        cash: { ...f.cash, countedCash, cashDifference }, sales: f.sales,
        differences: wrong.map(l => ({ productId: l.product.id, name: l.product.name, unit: l.product.unit, expected: l.expectedQty, counted: l.countedQty, difference: l.difference }))
      };
    }

    const handover = D.roundMoney(Number(body?.cashHandover));
    if (body?.cashHandover === undefined || body?.cashHandover === '' || !(handover >= 0)) throw new Error('Enter the cash you are handing over.');
    if (handover > countedCash + 0.009) throw new Error('The cash handed over cannot be more than the cash counted.');
    const noReason = wrong.find(l => l.reason.length < 3);
    if (noReason) throw new Error(`Please give a reason for "${noReason.product.name}".`);
    const cashReason = text(body?.cashReason);
    if (Math.abs(cashDifference) >= 0.01 && cashReason.length < 3) throw new Error('Please give a reason for the cash difference.');

    const closedAt = new Date();
    const close = await tx.dayClose.create({
      data: {
        closeNumber: await nextNumber(tx, 'dayClose', 'closeNumber', 'DAY'), lorryId, lorryName: f.lorry.vehicleNumber,
        loadingId: f.loading.id, loadingNumber: f.loading.loadingNumber, closedById: user.id, closedByName: who(user).name,
        startedAt: f.shifts[0]?.startedAt || f.loading.date, closedAt, ...f.sales, ...f.cash, countedCash, cashHandover: handover,
        cashLeft: D.roundMoney(countedCash - handover), cashDifference, cashReason: cashReason || null, notes: text(body?.notes) || null,
        items: {
          create: lines.map(({ product, reported, reason, ...l }) => ({ ...l, productId: product.id, productName: product.name, unit: product.unit, unitPrice: product.unitPrice, reason: reason || null }))
        }
      }
    });
    const common = { place: f.lorry.vehicleNumber, lorryId, closeId: close.id, userId: user.id, userName: who(user).name };
    for (const l of wrong) {
      await openProblem(tx, { ...common, kind: 'STOCK', title: l.difference < 0 ? 'Stock is missing' : 'More stock than expected', productId: l.product.id, productName: l.product.name, unit: l.product.unit, quantity: l.difference, amount: D.roundMoney(l.difference * l.product.unitPrice), staffReason: l.reason });
    }
    if (Math.abs(cashDifference) >= 0.01) {
      await openProblem(tx, { ...common, kind: 'CASH', title: cashDifference < 0 ? 'Cash is missing' : 'More cash than expected', amount: cashDifference, staffReason: cashReason });
    }
    // Close the gate pass. Its cash is what the day brought in, without the money that was already in the drawer.
    const settled = await D.settleCashOnly(tx, f.lorry, f.loading.id, D.roundMoney(countedCash - f.cash.openingCash), `Day close ${close.closeNumber} by ${who(user).name}`);
    for (const s of f.shifts) {
      if (s.status === 'OPEN') await endShift(tx, s, closedAt, who(user).name, close.id);
      else await tx.shift.update({ where: { id: s.id }, data: { dayCloseId: close.id } });
    }
    return { id: close.id, closeNumber: close.closeNumber, problems: wrong.length + (Math.abs(cashDifference) >= 0.01 ? 1 : 0), cashLeft: close.cashLeft, nextGatePass: settled.nextLoadingNumber, shifts: f.shifts };
  }, TX);

  if (save) for (const s of (result as any).shifts) await attendanceFromShifts(s.employeeId, new Date(s.startedAt)).catch(e => console.error('[Attendance]', e));
  return result;
}

// ---------------------------------------------------------------------------
// Manager's decisions
// ---------------------------------------------------------------------------
/** Change an outlet's stock after a day close, and carry the change through the gate passes opened since. */
async function correctOutlet(tx: any, p: any, delta: number, onClosed: Record<string, number>) {
  const close = await tx.dayClose.findUniqueOrThrow({ where: { id: p.closeId } });
  const stock = await tx.lorryStock.findUnique({ where: { lorryId_productId: { lorryId: p.lorryId, productId: p.productId } } });
  const reg = stock?.quantity || 0, free = stock?.freeQuantity || 0;
  if (delta < 0 && reg + free + delta < -EPS) {
    throw new Error(`The system now shows only ${D.roundQty(reg + free)} ${p.unit || ''} of "${p.productName}" at ${p.place}, so ${Math.abs(delta)} cannot be taken off. Choose "Counted wrong" or ask for a new count.`);
  }
  // Regular units first, then free ones
  const dReg = delta > 0 ? delta : -Math.min(reg, -delta);
  const dFree = D.roundQty(delta - dReg);
  await bumpOutlet(tx, p.lorryId, p.productId, dReg, dFree);

  const first = await tx.lorryLoading.findUniqueOrThrow({ where: { id: close.loadingId } });
  await bumpLine(tx, first, p.productId, { carriedOutQty: dReg, carriedOutFreeQty: dFree, ...onClosed });
  const later = await tx.lorryLoading.findMany({ where: { lorryId: p.lorryId, date: { gt: first.date } }, orderBy: { date: 'asc' } });
  for (const l of later) {
    const open = l.status !== 'SETTLED';
    await bumpLine(tx, l, p.productId, { carriedInQty: dReg, carriedInFreeQty: dFree, ...(open ? {} : { carriedOutQty: dReg, carriedOutFreeQty: dFree }) });
    if (open) break;
  }
  return { close, dReg, dFree };
}

/** The missing goods were sold without a bill: make the bill now, on the day it belongs to. */
async function billMissing(tx: any, p: any, qty: number) {
  const close = await tx.dayClose.findUniqueOrThrow({ where: { id: p.closeId } });
  const product = await tx.product.findUniqueOrThrow({ where: { id: p.productId } });
  const customer = await D.walkInCustomer(tx);
  const total = D.roundMoney(qty * product.unitPrice);
  const at = new Date(new Date(close.closedAt).getTime() - 1000);
  const series = `ORD-${D.localYmd(at).replace(/-/g, '')}-LATE-`;
  const taken = await tx.order.count({ where: { orderNumber: { startsWith: series } } });
  const order = await tx.order.create({
    data: {
      orderNumber: series + String(taken + 1).padStart(3, '0'), customerId: customer.id, lorryId: p.lorryId, repId: close.closedById,
      status: 'DELIVERED', paymentStatus: 'PAID', paymentMethod: 'CASH', subtotal: total, netTotal: total, cashReceived: total, paidAmount: total, balanceAmount: 0,
      notes: `Sale found missing at ${close.closeNumber} (${p.problemNumber})`, createdAt: at, deliveredAt: at, dispatchedAt: at,
      items: { create: [{ productId: product.id, quantity: qty, freeQuantity: 0, unitPrice: product.unitPrice, lineTotal: total }] }
    }
  });
  await D.syncLoadingTotals(tx, close.loadingId);

  // The drawer should have held this money too
  const expected = D.roundMoney(close.expectedCash + total), gap = D.roundMoney(close.countedCash - expected);
  await tx.dayClose.update({ where: { id: close.id }, data: { bills: { increment: 1 }, totalSales: { increment: total }, cashSales: { increment: total }, expectedCash: expected, cashDifference: gap } });
  const cash = await tx.problem.findFirst({ where: { closeId: close.id, kind: 'CASH', status: 'OPEN' } });
  if (cash) {
    await tx.problem.update({
      where: { id: cash.id },
      data: Math.abs(gap) < 0.01
        ? { amount: 0, status: 'CLOSED', resolution: 'EXPLAINED', managerNote: `Explained by bill ${order.orderNumber}`, resolvedAt: new Date(), resolvedByName: 'System' }
        : { amount: gap, title: gap < 0 ? 'Cash is missing' : 'More cash than expected' }
    });
  } else if (Math.abs(gap) >= 0.01) {
    await openProblem(tx, { kind: 'CASH', title: 'Cash is missing', place: p.place, lorryId: p.lorryId, closeId: close.id, userId: p.userId, userName: p.userName, amount: gap, staffReason: `Bill ${order.orderNumber} was added by the manager, but its money was not in the drawer.` });
  }
  return order;
}

/** Finished goods enter main stock. Fillings stay in production, where the next batch uses them. */
async function finishBatch(tx: any, run: any, qty: number) {
  if (!run.materialsIssued) {
    // Batches started before issue notes existed: their ingredients leave main stock now
    for (const i of run.items) {
      await tx.product.update({ where: { id: i.productId }, data: { currentStock: { decrement: D.roundQty(i.actualQuantity) } } });
      await move(tx, i.productId, 'MANUFACTURING_CONSUMPTION', -i.actualQuantity, run.batchNumber, `Consumed in batch ${run.batchNumber}`);
    }
  }
  const unitCost = qty > 0 ? run.totalProductionCost / qty : 0;
  await tx.product.update({ where: { id: run.recipe.productId }, data: { [staysInProduction(run.recipe.product) ? 'productionStock' : 'currentStock']: { increment: qty }, costPrice: unitCost > 0 ? parseFloat(unitCost.toFixed(4)) : undefined } });
  if (qty > 0) await move(tx, run.recipe.productId, 'MANUFACTURING_OUTPUT', qty, run.batchNumber, `Made ${qty} in batch ${run.batchNumber}`);
  return tx.productionRun.update({ where: { id: run.id }, data: { status: 'COMPLETED', actualQuantity: qty, unitCost, completedAt: new Date() }, include: RUN_INCLUDE });
}
const staysInProduction = (p: any) => !!(p.isFilling || p.isRawMaterial);
const RUN_INCLUDE = { recipe: { include: { product: true } }, items: { include: { product: true } } };

const ACTIONS: Record<string, string[]> = {
  DELIVERY: ['RECOUNT', 'BACK', 'LOST'],
  OUTPUT: ['APPROVE', 'RECOUNT'],
  STOCK_SHORT: ['SALE', 'BACK', 'WRONG_COUNT', 'LOST'],
  STOCK_EXTRA: ['WRONG_COUNT', 'FROM_MAIN', 'FOUND'],
  CASH_SHORT: ['PAID', 'NOTE'],
  CASH_EXTRA: ['NOTE'],
  PRODUCTION: ['ACCEPT', 'RECOUNT']
};

async function resolveProblem(user: SessionUser, id: string, body: any) {
  const action = text(body?.action, 20), note = text(body?.note);
  if (note.length < 3) throw new Error('Please write a short note about your decision.');
  return D.prisma.$transaction(async (tx: any) => {
    const p = await tx.problem.findUniqueOrThrow({ where: { id } });
    const group = p.kind === 'STOCK' ? (p.quantity < 0 ? 'STOCK_SHORT' : 'STOCK_EXTRA') : p.kind === 'CASH' ? (p.amount < 0 ? 'CASH_SHORT' : 'CASH_EXTRA') : p.kind;
    if (!(ACTIONS[group] || []).includes(action)) throw new Error('Choose how to close this.');
    const claimed = await tx.problem.updateMany({
      where: { id, status: 'OPEN' },
      data: { status: 'CLOSED', resolution: action, managerNote: note, resolvedById: user.id, resolvedByName: who(user).name, resolvedAt: new Date() }
    });
    if (!claimed.count) throw new Error('This was already settled by someone else.');
    const qty = Math.abs(p.quantity);
    let lossCost = 0;

    if (p.kind === 'DELIVERY') {
      const issue = await tx.stockIssue.findUniqueOrThrow({ where: { id: p.issueId }, include: { items: true } });
      if (action === 'RECOUNT') {
        if (issue.status !== 'BLOCKED') throw new Error('This one is already in use, so it cannot be counted again. Choose another answer.');
        await tx.stockIssueItem.updateMany({ where: { issueId: issue.id }, data: { receivedQty: null, receivedFreeQty: null } });
        await tx.stockIssue.update({ where: { id: issue.id }, data: { status: 'WAITING', receivedAt: null, receivedById: null, receivedByName: null, receivedNote: `Manager asked for a new count: ${note}` } });
        if (issue.runId) await tx.productionRun.update({ where: { id: issue.runId }, data: { status: 'WAITING_MATERIALS' } });
      } else {
        for (const i of issue.items) {
          const d = itemDiff(i);
          const extra = { qty: Math.max(0, d.qty), free: Math.max(0, d.free) }, short = { qty: Math.max(0, -d.qty), free: Math.max(0, -d.free) };
          await adjustSource(tx, issue, i, -extra.qty, -extra.free, `${issue.issueNumber}: more was received than sent`);
          if (action === 'BACK') await adjustSource(tx, issue, i, short.qty, short.free, `${issue.issueNumber}: missing goods are still at ${issue.sourceName}`);
          else lossCost += short.qty * i.unitCost;
          if (issue.transferId) await tx.lorryTransferItem.updateMany({ where: { transferId: issue.transferId, productId: i.productId }, data: { quantity: i.receivedQty || 0, freeQuantity: i.receivedFreeQty || 0 } });
        }
        if (issue.status === 'BLOCKED') {
          await tx.stockIssue.update({ where: { id: issue.id }, data: { status: 'RECEIVED' } });
          await deliver(tx, issue);
        }
      }
    } else if (p.kind === 'OUTPUT') {
      const run = await tx.productionRun.findUniqueOrThrow({ where: { id: p.runId }, include: RUN_INCLUDE });
      if (action === 'APPROVE') await finishBatch(tx, run, run.reportedQuantity || 0);
      else await tx.productionRun.update({ where: { id: run.id }, data: { status: 'IN_PROGRESS', reportedQuantity: null } });
    } else if (p.kind === 'PRODUCTION') {
      const count = await tx.stockIssue.findUniqueOrThrow({ where: { id: p.issueId }, include: { items: true } });
      await tx.stockIssue.update({ where: { id: count.id }, data: { status: action === 'ACCEPT' ? 'RECEIVED' : 'CANCELLED' } });
      if (action === 'ACCEPT') {
        for (const i of count.items) {
          const { qty: d } = itemDiff(i);
          if (Math.abs(d) < EPS) continue;
          const done = await tx.product.updateMany({ where: { id: i.productId, productionStock: { gte: -d - EPS } }, data: { productionStock: { increment: d } } });
          if (!done.count) throw new Error(`"${i.productName}" was used after this count, so the difference no longer fits. Choose "Count again".`);
          await move(tx, i.productId, 'PRODUCTION_COUNT', d, count.issueNumber, d < 0 ? 'Missing in production' : 'Extra found in production');
          lossCost -= d * i.unitCost;
        }
      }
    } else if (p.kind === 'STOCK' && action !== 'WRONG_COUNT') {
      const product = await tx.product.findUniqueOrThrow({ where: { id: p.productId } });
      if (action === 'SALE') {
        await correctOutlet(tx, p, -qty, { soldQty: qty });
        const order = await billMissing(tx, p, qty);
        await tx.problem.update({ where: { id }, data: { orderId: order.id } });
      } else if (action === 'BACK') {
        const { dReg, dFree } = await correctOutlet(tx, p, -qty, { returnedQty: qty });
        await tx.product.update({ where: { id: p.productId }, data: { currentStock: { increment: -dReg }, freeStock: { increment: -dFree } } });
        await move(tx, p.productId, 'LORRY_RETURN', qty, p.problemNumber, `Went back to main stock from ${p.place}`);
      } else if (action === 'LOST') {
        const { dReg } = await correctOutlet(tx, p, -qty, { discrepancyQty: qty });
        lossCost = -dReg * product.costPrice; // free units cost nothing
        await move(tx, p.productId, 'OUTLET_LOSS', -qty, p.problemNumber, `Lost or damaged at ${p.place}`);
      } else if (action === 'FROM_MAIN') {
        await takeFromMain(tx, p.productId, qty, 0);
        await correctOutlet(tx, p, qty, { loadedQty: qty });
        await move(tx, p.productId, 'LORRY_LOAD', -qty, p.problemNumber, `Was sent to ${p.place} without an issue note`);
      } else if (action === 'FOUND') {
        await correctOutlet(tx, p, qty, { discrepancyQty: -qty });
        await move(tx, p.productId, 'OUTLET_FOUND', qty, p.problemNumber, `Extra stock found at ${p.place}`);
      }
    } else if (p.kind === 'CASH' && action === 'PAID' && p.closeId) {
      const back = D.roundMoney(Math.abs(p.amount));
      const close = await tx.dayClose.update({ where: { id: p.closeId }, data: { countedCash: { increment: back }, cashHandover: { increment: back }, cashDifference: { increment: back } } });
      await tx.lorryLoading.update({ where: { id: close.loadingId }, data: { cashCollected: { increment: back } } });
    }
    if (lossCost > 0) await tx.problem.update({ where: { id }, data: { lossCost: D.roundMoney(lossCost) } });
    if (body?.staffAction?.type) await proposeAction(tx, user, { ...body.staffAction, problemId: id });
    await D.roundQtyNoise(tx);
    return tx.problem.findUnique({ where: { id } });
  }, TX);
}

// ---------------------------------------------------------------------------
// Warnings and deductions
// ---------------------------------------------------------------------------
async function proposeAction(tx: any, user: SessionUser, input: any) {
  const type = input?.type === 'DEDUCTION' ? 'DEDUCTION' : 'WARNING';
  const reason = text(input?.reason);
  const amount = type === 'DEDUCTION' ? D.roundMoney(Number(input?.amount)) : 0;
  if (type === 'DEDUCTION' && !(await getRules(tx)).deductionsAllowed) throw new Error('Salary deductions are turned off. The owner can turn them on in Outlets & Settings.');
  if (type === 'DEDUCTION' && !(amount > 0)) throw new Error('Enter the amount to deduct.');
  if (reason.length < 3) throw new Error('Write the reason for the warning or deduction.');
  const e = await tx.employee.findUnique({ where: { id: text(input?.employeeId) } });
  if (!e) throw new Error('Choose the staff member.');
  return tx.staffAction.create({
    data: { actionNumber: await nextNumber(tx, 'staffAction', 'actionNumber', 'ACT'), employeeId: e.id, employeeName: e.fullName, type, amount, reason, problemId: input?.problemId || null, createdById: user.id, createdByName: who(user).name }
  });
}

async function decideAction(user: SessionUser, id: string, approve: boolean) {
  const a = await D.prisma.staffAction.findUniqueOrThrow({ where: { id } });
  const e = await D.prisma.employee.findUnique({ where: { id: a.employeeId } });
  if (e?.userId && e.userId === user.id) throw new Error('You cannot decide about yourself. Ask the owner.');
  const done = await D.prisma.staffAction.updateMany({ where: { id, status: 'WAITING' }, data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: user.id, decidedByName: who(user).name, decidedAt: new Date() } });
  if (!done.count) throw new Error('This was already decided.');
  return D.prisma.staffAction.findUnique({ where: { id } });
}

/** Approved deductions a payslip has to take. */
export const dueDeductions = (db: any, employeeId: string, upTo: Date) =>
  db.staffAction.findMany({ where: { employeeId, type: 'DEDUCTION', status: 'APPROVED', createdAt: { lte: upTo } }, orderBy: { createdAt: 'asc' } });

// ---------------------------------------------------------------------------
// Costs for Profit & Loss: cost-only items used, and stock written off
// ---------------------------------------------------------------------------
export async function controlCosts(from: Date, to: Date) {
  const range = { gte: from, lte: to };
  const [used, lost, spoiled, lorries] = await Promise.all([
    D.prisma.stockIssue.findMany({ where: { kind: 'SECTION', status: 'RECEIVED', receivedAt: range }, include: { items: true } }),
    D.prisma.problem.findMany({ where: { lossCost: { gt: 0 }, resolvedAt: range } }),
    D.prisma.stockMovement.findMany({ where: { type: 'DAMAGE_RETURN', isFreeIssue: false, createdAt: range, notes: { startsWith: 'Spoiled stock' } }, include: { product: true } }),
    D.prisma.lorry.findMany({ select: { id: true, vehicleNumber: true } })
  ]);
  const row = (category: string, date: Date, amount: number, lorryId: string | null = null) => ({ category, date, amount: D.roundMoney(amount), lorryId });
  return [
    ...used.map((i: any) => row('CONSUMABLES', i.receivedAt, i.items.reduce((a: number, x: any) => a + (x.receivedQty || 0) * x.unitCost, 0))),
    ...lost.map((p: any) => row('STOCK_LOSSES', p.resolvedAt, p.lossCost, p.lorryId)),
    ...spoiled.map((m: any) => row('STOCK_LOSSES', m.createdAt, m.quantity * m.product.costPrice, lorries.find((l: any) => (m.notes || '').startsWith(`Spoiled stock returned from ${l.vehicleNumber}`))?.id || null))
  ].filter(r => r.amount > 0);
}

// ---------------------------------------------------------------------------
// Backup, restore, wipe
// ---------------------------------------------------------------------------
// Transfers, purchases and stock movements were missing from older backups, and a leftover transfer
// stopped a restore halfway, so they are handled here too.
const PARENTS = ['stockIssue', 'shift', 'dayClose', 'problem', 'staffAction', 'lorryTransfer', 'purchaseOrder', 'stockMovement'];
const WITH_ITEMS = ['stockIssue', 'dayClose', 'lorryTransfer', 'purchaseOrder'];
export async function exportControls() {
  const out: any = { rules: await getRules() };
  for (const m of PARENTS) out[m] = await D.prisma[m].findMany(WITH_ITEMS.includes(m) ? { include: { items: true } } : undefined);
  return out;
}
export async function wipeControls() {
  await D.prisma.lorryTransferItem.deleteMany();
  await D.prisma.purchaseOrderItem.deleteMany();
  for (const m of PARENTS) await D.prisma[m].deleteMany();
}
export async function importControls(data: any) {
  if (!data) return;
  if (data.rules) await saveRules(data.rules);
  for (const m of PARENTS) {
    const rows: any[] = data[m] || [];
    if (WITH_ITEMS.includes(m)) {
      for (const { items, ...row } of rows) {
        await D.prisma[m].create({ data: { ...row, items: { create: (items || []).map(({ issueId, closeId, transferId, purchaseOrderId, ...i }: any) => i) } } });
      }
    } else for (let i = 0; i < rows.length; i += 200) await D.prisma[m].createMany({ data: rows.slice(i, i + 200) });
  }
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------
export function registerControls(app: Express, deps: Deps) {
  D = deps;
  const { prisma } = D;
  const run = (fn: (req: Request) => Promise<any>, status = 200) => async (req: Request, res: Response) => {
    try {
      res.status(status).json(await fn(req));
    } catch (err: any) {
      // Prisma's own messages are for programmers
      const plain = err?.code === 'P2025' ? 'This record no longer exists. Please refresh.' : /prisma|invocation/i.test(err?.message || '') ? 'Something went wrong. Please refresh and try again.' : err?.message;
      if (plain !== err?.message) console.error('[Controls]', err);
      res.status(400).json({ error: plain || 'Something went wrong.' });
    }
  };

  app.get('/api/controls/rules', run(() => getRules()));
  app.put('/api/controls/rules', run(req => saveRules(req.body)));

  /** What the logged-in person has to do now. */
  app.get('/api/controls/me', run(async req => {
    const u = sessionUser(req);
    const shift = await prisma.shift.findFirst({ where: { userId: u.id, status: 'OPEN' } });
    if (isManagement(u)) {
      const [problems, actions, deliveries] = await Promise.all([
        prisma.problem.count({ where: { status: 'OPEN' } }), prisma.staffAction.count({ where: { status: 'WAITING' } }), prisma.stockIssue.count({ where: { status: 'WAITING' } })
      ]);
      return { shift, problems, actions, deliveries };
    }
    if (u.role === 'STORE') return { shift, deliveries: await prisma.stockIssue.count({ where: { status: 'WAITING', kind: { in: ['SECTION', 'RETURN'] } } }) };
    if (u.role === 'PRODUCTION') return { shift, deliveries: await prisma.stockIssue.count({ where: { status: 'WAITING', OR: [{ kind: 'PRODUCTION' }, { kind: 'SECTION', section: PRODUCTION }] } }) };
    if (!u.lorryId) return { shift, noOutlet: true, deliveries: 0 };
    const close = await lastClose(prisma, u.lorryId);
    const since = await shiftsSinceClose(prisma, u.lorryId, close);
    const [waiting, blocked] = [await deliveriesFor(prisma, u.lorryId, 'WAITING'), await deliveriesFor(prisma, u.lorryId, 'BLOCKED')];
    return {
      shift, deliveries: waiting.length, blocked: blocked.length, countDrawer: !since.length, lastCashLeft: close ? close.cashLeft : null,
      othersWorking: since.filter((s: any) => s.status === 'OPEN' && s.userId !== u.id).map((s: any) => s.userName)
    };
  }));

  // ---- Issue notes ----
  app.get('/api/controls/issues', run(async req => {
    const u = sessionUser(req);
    const status = text(req.query.status, 20);
    const where: any = status === 'OPEN' ? { status: { in: ['WAITING', 'BLOCKED'] } } : status === 'DONE' ? { status: { in: ['RECEIVED', 'CANCELLED'] } } : {};
    where.kind = { not: 'COUNT' };
    if (u.role === 'PRODUCTION') where.OR = [{ kind: { in: ['PRODUCTION', 'RETURN'] } }, { kind: 'SECTION', section: PRODUCTION }];
    if (u.role === 'REP') Object.assign(where, { lorryId: u.lorryId || 'none', kind: { in: ['OUTLET', 'TRANSFER'] } });
    return prisma.stockIssue.findMany({ where, include: { items: { orderBy: { productName: 'asc' } } }, orderBy: { issuedAt: 'desc' }, take: 200 });
  }));
  app.post('/api/controls/issues/:id/receive', run(req => receiveIssue(sessionUser(req), req.params.id, req.body)));
  app.post('/api/controls/issues/:id/cancel', run(req => cancelIssue(sessionUser(req), req.params.id)));

  // Cost-only items (cleaning supplies and so on) to a section
  app.post('/api/controls/issues', run(async req => {
    const u = sessionUser(req), section = text(req.body?.section, 40);
    if (!section) throw new Error('Choose the section.');
    return prisma.$transaction(async (tx: any) => {
      const rows = await mergeRows(tx, req.body?.items);
      const sellable = rows.find(r => !r.product.isConsumable);
      if (sellable) throw new Error(`"${sellable.product.name}" is not a cost-only item. Send it to an outlet, or use it in a batch.`);
      const issue = await createIssue(tx, u, { kind: 'SECTION', destName: section, section, notes: text(req.body?.notes) || null }, rows);
      for (const r of rows) {
        await takeFromMain(tx, r.product.id, r.qty, 0);
        await move(tx, r.product.id, 'SECTION_ISSUE', -r.qty, issue.issueNumber, `Issued to ${section}`);
      }
      return issue;
    }, TX);
  }, 201));

  // ---- Production stock: ingredients sent to the production area ----
  app.get('/api/controls/production', run(async req => {
    const u = sessionUser(req), producer = u.role === 'PRODUCTION';
    const [products, waiting, blocked, last, counting] = await Promise.all([
      prisma.product.findMany({
        where: producer ? { productionStock: { gt: 0 } } : { OR: [{ productionStock: { gt: 0 } }, { isRawMaterial: true, isConsumable: false }, { isFilling: true }, { recipeItems: { some: {} } }] },
        orderBy: { name: 'asc' }
      }),
      prisma.stockIssue.count({ where: { kind: 'PRODUCTION', status: 'WAITING' } }),
      prisma.stockIssue.count({ where: { kind: 'PRODUCTION', status: 'BLOCKED' } }),
      prisma.stockIssue.findFirst({ where: { kind: 'COUNT', status: { not: 'CANCELLED' } }, orderBy: { issuedAt: 'desc' } }),
      prisma.stockIssue.count({ where: { kind: 'COUNT', status: 'BLOCKED' } })
    ]);
    return {
      // Production never learns what is in main stock
      items: products.map((p: any) => ({
        id: p.id, name: p.name, unit: p.unit, inProduction: D.roundQty(p.productionStock),
        ...(producer ? {} : { inMain: D.roundQty(p.currentStock) }), ...(isManagement(u) ? { value: D.roundMoney(p.productionStock * p.costPrice) } : {})
      })),
      waiting, blocked, countOnHold: counting > 0, lastCount: last ? { at: last.issuedAt, by: last.issuedByName } : null
    };
  }));
  app.post('/api/controls/production/send', run(async req => {
    const u = sessionUser(req);
    return prisma.$transaction(async (tx: any) => {
      const stuck = await tx.stockIssue.findFirst({ where: { kind: 'PRODUCTION', runId: null, status: 'BLOCKED' } });
      if (stuck) throw new Error(`Stopped: delivery ${stuck.issueNumber} to production did not match and is waiting for a manager. Clear it in "Needs Attention" first.`);
      const rows = (await mergeRows(tx, req.body?.items)).map(r => ({ ...r, free: 0 })).filter(r => r.qty > 0);
      if (!rows.length) throw new Error('Enter a quantity for at least one item.');
      const issue = await createIssue(tx, u, { kind: 'PRODUCTION', destName: PRODUCTION, section: PRODUCTION, notes: text(req.body?.notes) || null }, rows);
      for (const r of rows) {
        await takeFromMain(tx, r.product.id, r.qty, 0);
        await move(tx, r.product.id, 'PRODUCTION_ISSUE', -r.qty, issue.issueNumber, 'Sent to production');
      }
      await D.roundQtyNoise(tx);
      return issue;
    }, TX);
  }, 201));
  app.post('/api/controls/production/back', run(async req => {
    const u = sessionUser(req);
    return prisma.$transaction(async (tx: any) => {
      const rows = (await mergeRows(tx, req.body?.items)).map(r => ({ ...r, free: 0 })).filter(r => r.qty > 0);
      if (!rows.length) throw new Error('Enter a quantity for at least one item.');
      const issue = await createIssue(tx, u, { kind: 'RETURN', sourceName: PRODUCTION, destName: 'Main Stock', notes: text(req.body?.notes) || null }, rows);
      for (const r of rows) await takeFromProduction(tx, r.product.id, r.qty);
      await D.roundQtyNoise(tx);
      return issue;
    }, TX);
  }, 201));
  // Production counts what is left. A difference changes nothing until a manager accepts it.
  app.post('/api/controls/production/count', run(async req => {
    const u = sessionUser(req), note = text(req.body?.note);
    const counts = new Map<string, any>((req.body?.counts || []).map((c: any) => [c.productId, c.quantity]));
    return prisma.$transaction(async (tx: any) => {
      const products = await tx.product.findMany({ where: { OR: [{ productionStock: { gt: EPS } }, { id: { in: [...counts.keys()] } }] }, orderBy: { name: 'asc' } });
      if (!products.length) throw new Error('There is nothing in production to count.');
      let wrong = 0, value = 0;
      const items = products.map((p: any) => {
        const raw = counts.get(p.id), n = Number(raw);
        if (raw === undefined || raw === null || raw === '' || !Number.isFinite(n) || n < 0) throw new Error(`Please count "${p.name}".`);
        const issuedQty = D.roundQty(p.productionStock), receivedQty = D.roundQty(n);
        if (Math.abs(receivedQty - issuedQty) > EPS) { wrong++; value += (receivedQty - issuedQty) * (p.costPrice || 0); }
        return { productId: p.id, productName: p.name, unit: p.unit, issuedQty, receivedQty, receivedFreeQty: 0, unitCost: p.costPrice || 0 };
      });
      if (wrong && note.length < 3) throw new Error('The count does not match. Please write what happened.');
      // A newer count replaces one that is still waiting for a decision
      const old = await tx.stockIssue.findMany({ where: { kind: 'COUNT', status: 'BLOCKED' }, select: { id: true } });
      if (old.length) {
        const ids = old.map((o: any) => o.id);
        await tx.stockIssue.updateMany({ where: { id: { in: ids } }, data: { status: 'CANCELLED' } });
        await tx.problem.updateMany({ where: { issueId: { in: ids }, status: 'OPEN' }, data: { status: 'CLOSED', resolution: 'RECOUNT', managerNote: 'Production was counted again', resolvedAt: new Date(), resolvedByName: who(u).name } });
      }
      const count = await tx.stockIssue.create({
        data: {
          issueNumber: await nextNumber(tx, 'stockIssue', 'issueNumber', 'CNT'), kind: 'COUNT', status: wrong ? 'BLOCKED' : 'RECEIVED', sourceName: PRODUCTION, destName: PRODUCTION, section: PRODUCTION,
          issuedById: u.id, issuedByName: who(u).name, receivedById: u.id, receivedByName: who(u).name, receivedAt: new Date(), receivedNote: note || null, items: { create: items }
        }
      });
      if (wrong) {
        await openProblem(tx, { kind: 'PRODUCTION', title: 'Production count does not match', place: PRODUCTION, issueId: count.id, quantity: 0, amount: D.roundMoney(value), userId: u.id, userName: who(u).name, staffReason: note });
      }
      return { matched: !wrong, wrong };
    }, TX);
  }));

  // Main stock to an outlet
  app.post('/api/lorries/:id/load', run(async req => {
    const u = sessionUser(req);
    return prisma.$transaction(async (tx: any) => {
      const lorry = await tx.lorry.findUniqueOrThrow({ where: { id: req.params.id } });
      await assertOutletClear(tx, lorry.id);
      const rows = await mergeRows(tx, req.body?.items);
      const costOnly = rows.find(r => r.product.isConsumable);
      if (costOnly) throw new Error(`"${costOnly.product.name}" is a cost-only item. Issue it to a section instead.`);
      const issue = await createIssue(tx, u, { kind: 'OUTLET', destName: lorry.vehicleNumber, lorryId: lorry.id, notes: text(req.body?.notes) || null }, rows);
      for (const r of rows) {
        await takeFromMain(tx, r.product.id, r.qty, r.free);
        if (r.qty > 0) await move(tx, r.product.id, 'LORRY_LOAD', -r.qty, issue.issueNumber, `Sent to ${lorry.vehicleNumber}`);
        if (r.free > 0) await move(tx, r.product.id, 'LORRY_LOAD', -r.free, issue.issueNumber, `Free issue stock sent to ${lorry.vehicleNumber}`, true);
      }
      await D.roundQtyNoise(tx);
      return issue;
    }, TX);
  }, 201));

  // ---- Batches: made only from Production Stock, which was counted when it arrived ----
  app.post('/api/manufacturing/production-runs', run(async req => {
    const u = sessionUser(req), b = req.body || {};
    const target = Math.floor(Number(b.targetQuantity));
    if (!(target > 0)) throw new Error('Enter how many you want to make.');
    const recipe = await prisma.recipe.findUniqueOrThrow({ where: { id: text(b.recipeId) }, include: { product: true, items: { include: { componentProduct: true } } } });
    const batches = target / (recipe.outputYield || 1);
    const need = new Map<string, { product: any; qty: number; free: number }>();
    for (const i of recipe.items) {
      const n = need.get(i.componentProductId) || { product: i.componentProduct, qty: 0, free: 0 };
      n.qty = D.roundQty(n.qty + i.quantity * batches);
      need.set(i.componentProductId, n);
    }
    const rows = [...need.values()].filter(r => r.qty > 0);
    const material = rows.reduce((a, r) => a + r.qty * (r.product.costPrice || 0), 0);
    const overhead = Math.max(0, Number(b.overheadCost ?? recipe.estimatedOverheadCost * batches) || 0);
    return prisma.$transaction(async (tx: any) => {
      const batchNumber = await nextNumber(tx, 'productionRun', 'batchNumber', 'BATCH');
      const created = await tx.productionRun.create({
        data: {
          batchNumber, recipeId: recipe.id, targetQuantity: target, actualQuantity: 0, status: 'IN_PROGRESS', materialsIssued: true,
          totalRawMaterialCost: material, overheadCost: overhead, totalProductionCost: material + overhead, unitCost: (material + overhead) / target,
          producedBy: text(b.producedBy, 100) || who(u).name, notes: text(b.notes) || null,
          items: { create: rows.map(r => ({ productId: r.product.id, plannedQuantity: r.qty, actualQuantity: r.qty, unitCost: r.product.costPrice || 0, lineCost: r.qty * (r.product.costPrice || 0) })) }
        },
        include: RUN_INCLUDE
      });
      for (const r of rows) {
        await takeFromProduction(tx, r.product.id, r.qty);
        await move(tx, r.product.id, 'MANUFACTURING_CONSUMPTION', -r.qty, batchNumber, `Used from Production Stock for ${recipe.product.name}`);
      }
      await D.roundQtyNoise(tx);
      return created;
    }, TX);
  }, 201));

  app.post('/api/manufacturing/production-runs/:id/complete', run(async req => {
    const u = sessionUser(req), b = req.body || {};
    const rules = await getRules();
    return prisma.$transaction(async (tx: any) => {
      const r = await tx.productionRun.findUniqueOrThrow({ where: { id: req.params.id }, include: RUN_INCLUDE });
      if (r.status !== 'IN_PROGRESS') {
        throw new Error(({ COMPLETED: 'This batch is already finished.', CANCELLED: 'This batch was cancelled.', WAITING_MATERIALS: 'First count the ingredients for this batch.' } as any)[r.status] || 'This batch is waiting for a manager. See "Needs Attention".');
      }
      const made = Number(b.actualQuantity ?? r.targetQuantity);
      if (!Number.isInteger(made) || made < 0) throw new Error('Enter how many were made, as a whole number.');
      if (Math.abs(made - r.targetQuantity) <= r.targetQuantity * rules.outputTolerance / 100) return finishBatch(tx, r, made);

      const note = text(b.notes);
      if (note.length < 3) throw new Error(`The plan was ${r.targetQuantity}, but ${made} were made. Please write what happened.`);
      await openProblem(tx, {
        kind: 'OUTPUT', title: 'Finished quantity does not match the plan', place: 'Production', runId: r.id, productId: r.recipe.productId, productName: r.recipe.product.name, unit: r.recipe.product.unit,
        quantity: made - r.targetQuantity, amount: D.roundMoney((made - r.targetQuantity) * r.unitCost), userId: u.id, userName: who(u).name, staffReason: note
      });
      return tx.productionRun.update({ where: { id: r.id }, data: { status: 'OUTPUT_BLOCKED', reportedQuantity: made }, include: RUN_INCLUDE });
    }, TX);
  }));

  app.post('/api/manufacturing/production-runs/:id/cancel', run(async req => {
    const r = await prisma.productionRun.findUniqueOrThrow({ where: { id: req.params.id } });
    const issue = await prisma.stockIssue.findFirst({ where: { runId: r.id, status: 'WAITING' } });
    if (issue) await cancelIssue(sessionUser(req), issue.id);
    else if (r.status === 'IN_PROGRESS' && r.materialsIssued) {
      // Started by mistake: the ingredients are still in production
      await prisma.$transaction(async (tx: any) => {
        const claimed = await tx.productionRun.updateMany({ where: { id: r.id, status: 'IN_PROGRESS' }, data: { status: 'CANCELLED' } });
        if (!claimed.count) throw new Error('This batch was already finished or cancelled.');
        for (const i of await tx.productionRunItem.findMany({ where: { productionRunId: r.id } })) {
          await tx.product.update({ where: { id: i.productId }, data: { productionStock: { increment: i.actualQuantity } } });
          await move(tx, i.productId, 'MANUFACTURING_CONSUMPTION', i.actualQuantity, r.batchNumber, 'Batch cancelled, ingredients back in Production Stock');
        }
        await D.roundQtyNoise(tx);
      }, TX);
    } else if (r.status === 'IN_PROGRESS' && !r.materialsIssued) await prisma.productionRun.update({ where: { id: r.id }, data: { status: 'CANCELLED' } });
    else throw new Error('This batch cannot be cancelled now. If it is waiting for a manager, decide it in "Needs Attention".');
    return prisma.productionRun.findUnique({ where: { id: r.id }, include: RUN_INCLUDE });
  }));

  // ---- Shifts ----
  app.post('/api/controls/shifts/start', run(req => startShift(sessionUser(req), req.body), 201));
  app.post('/api/controls/shifts/end', run(async req => {
    const u = sessionUser(req);
    const s = await prisma.shift.findFirst({ where: { userId: u.id, status: 'OPEN' } });
    if (!s) throw new Error('You have no open shift.');
    if (s.lorryId && !(await prisma.shift.count({ where: { lorryId: s.lorryId, status: 'OPEN', id: { not: s.id } } }))) throw new Error('You are the last cashier here, so please close the day: count the stock and the cash.');
    const done = await endShift(prisma, s, new Date(), who(u).name);
    await attendanceFromShifts(s.employeeId, new Date(s.startedAt));
    return done;
  }));
  app.get('/api/controls/shifts', run(async req => {
    const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 7 * 86400000);
    const to = req.query.to ? new Date(String(req.query.to)) : new Date();
    return prisma.shift.findMany({ where: { OR: [{ status: 'OPEN' }, { startedAt: { gte: from, lte: to } }] }, orderBy: { startedAt: 'desc' }, take: 500 });
  }));
  // A forgotten shift, ended by a manager at the time the person really left
  app.post('/api/controls/shifts/:id/end', run(async req => {
    const s = await prisma.shift.findUniqueOrThrow({ where: { id: req.params.id } });
    if (s.status !== 'OPEN') throw new Error('This shift has already ended.');
    const at = req.body?.endedAt ? new Date(req.body.endedAt) : new Date();
    if (!(at.getTime() > new Date(s.startedAt).getTime()) || at.getTime() > Date.now() + 60000) throw new Error('The end time must be after the start, and not in the future.');
    const done = await endShift(prisma, s, at, who(sessionUser(req)).name);
    await attendanceFromShifts(s.employeeId, new Date(s.startedAt));
    return done;
  }));

  // ---- Day close ----
  app.get('/api/controls/closes/prepare', run(async req => {
    const u = sessionUser(req);
    const lorryId = u.role === 'REP' ? u.lorryId : text(req.query.lorryId);
    if (!lorryId) throw new Error('Choose an outlet.');
    const f = await prisma.$transaction((tx: any) => closeFigures(tx, lorryId), TX);
    // The system's own figures are not shown here, so the count is a real count
    return {
      lorryName: f.lorry.vehicleNumber, sales: f.sales, askOpening: !f.shifts.length && u.role !== 'REP', openingCash: f.cash.openingCash,
      waiting: await deliveriesFor(prisma, lorryId, 'WAITING'), blocked: await deliveriesFor(prisma, lorryId, 'BLOCKED'),
      items: f.items.map((i: any) => ({ productId: i.product.id, name: i.product.name, unit: i.product.unit }))
    };
  }));
  app.post('/api/controls/closes', run(req => closeDay(sessionUser(req), req.body, !req.body?.check)));

  /** Everything about one day: closes, people, problems. */
  app.get('/api/controls/daily', run(async req => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) ? new Date(`${req.query.date}T00:00:00`) : new Date();
    const range = dayRange(day);
    const [closes, problems, shifts, lorries] = await Promise.all([
      prisma.dayClose.findMany({ where: { closedAt: range }, include: { items: { orderBy: { productName: 'asc' } } }, orderBy: { closedAt: 'asc' } }),
      prisma.problem.findMany({ where: { createdAt: range }, orderBy: { createdAt: 'asc' } }),
      prisma.shift.findMany({ where: { startedAt: range }, orderBy: { startedAt: 'asc' } }),
      prisma.lorry.findMany({ where: { status: 'ACTIVE' }, orderBy: { vehicleNumber: 'asc' } })
    ]);
    const notClosed: any[] = [];
    for (const l of lorries) {
      const open = await prisma.lorryLoading.findFirst({ where: { lorryId: l.id, status: { in: ['LOADED', 'IN_TRANSIT'] } }, orderBy: { date: 'desc' } });
      const t = open && D.localYmd(day) === D.localYmd(new Date()) ? await D.computeLoadingTotals(prisma, open.id) : null;
      if (t?.bills) notClosed.push({ lorryId: l.id, lorryName: l.vehicleNumber, bills: t.bills, totalSales: t.totalSalesAmount, cashSales: t.cashOnBills });
    }
    return { date: D.localYmd(day), closes, problems, shifts, notClosed };
  }));

  // ---- Problems, warnings, deductions ----
  app.get('/api/controls/problems', run(async req => {
    const closed = req.query.status === 'CLOSED';
    const list = await prisma.problem.findMany({ where: { status: closed ? 'CLOSED' : 'OPEN' }, orderBy: closed ? { resolvedAt: 'desc' } : { createdAt: 'asc' }, take: 200 });
    const ids = (k: string) => [...new Set(list.map((p: any) => p[k]).filter(Boolean))] as string[];
    const [issues, runs, closes, people] = await Promise.all([
      prisma.stockIssue.findMany({ where: { id: { in: ids('issueId') } }, include: { items: true } }),
      prisma.productionRun.findMany({ where: { id: { in: ids('runId') } } }),
      prisma.dayClose.findMany({ where: { id: { in: ids('closeId') } } }),
      prisma.employee.findMany({ where: { userId: { in: ids('userId') } }, select: { id: true, userId: true } })
    ]);
    const by = (rows: any[], id: any) => rows.find(r => r.id === id) || null;
    return list.map((p: any) => ({ ...p, issue: by(issues, p.issueId), run: by(runs, p.runId), close: by(closes, p.closeId), employeeId: people.find((e: any) => e.userId === p.userId)?.id || null }));
  }));
  app.post('/api/controls/problems/:id/resolve', run(req => resolveProblem(sessionUser(req), req.params.id, req.body)));
  app.get('/api/controls/staff-actions', run(() => prisma.staffAction.findMany({ orderBy: { createdAt: 'desc' }, take: 300 })));
  app.post('/api/controls/staff-actions', run(req => prisma.$transaction((tx: any) => proposeAction(tx, sessionUser(req), req.body), TX), 201));
  app.post('/api/controls/staff-actions/:id/decide', run(req => decideAction(sessionUser(req), req.params.id, !!req.body?.approve)));
}
