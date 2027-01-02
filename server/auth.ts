import type { Express, Request, Response, NextFunction } from 'express';
import * as crypto from 'crypto';

/**
 * Logins, roles and access rules.
 *
 * ADMIN   = owner: everything
 * MANAGER = everything except logins, company settings, backups and wiping data
 * STORE   = store keeper: main stock (view), sending stock to outlets and ingredients to production
 * PRODUCTION = producer: production stock and batches only; main stock, costs and prices stay hidden
 * REP     = outlet cashier: selling, collections, expenses, deliveries and day end of their own outlet
 */
export type Role = 'ADMIN' | 'MANAGER' | 'STORE' | 'PRODUCTION' | 'REP';
export const ROLES: Role[] = ['ADMIN', 'MANAGER', 'STORE', 'PRODUCTION', 'REP'];
export const cleanRole = (r: any): Role => (ROLES.includes(r) ? r : 'REP');

export interface SessionUser { id: string; fullName: string; username: string; role: Role; lorryId: string | null }
export const sessionUser = (req: Request): SessionUser => (req as any).user;
export const isManagement = (u?: { role?: string } | null) => u?.role === 'ADMIN' || u?.role === 'MANAGER';

// ---- Passwords: stored scrambled (scrypt), never in plain text ----
const isHashed = (v: string) => v.startsWith('s1$');
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  return `s1$${salt}$${crypto.scryptSync(plain, salt, 32).toString('hex')}`;
}
export function checkPassword(plain: string, stored: string): boolean {
  if (!isHashed(stored)) return stored === plain;
  const [, salt, hash] = stored.split('$');
  const a = Buffer.from(hash || '', 'hex');
  const b = crypto.scryptSync(plain, salt || '', 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/** Scramble any password still saved in plain text (older versions, restored backups). */
export async function protectPasswords(prisma: any) {
  for (const u of await prisma.user.findMany({ select: { id: true, password: true } })) {
    if (!isHashed(u.password)) await prisma.user.update({ where: { id: u.id }, data: { password: hashPassword(u.password) } });
  }
}

// ---- Login tokens: signed by the server, tied to the current password ----
const TOKEN_DAYS: Record<Role, number> = { ADMIN: 7, MANAGER: 7, STORE: 30, PRODUCTION: 30, REP: 60 };
let secret: string | null = null;
async function getSecret(prisma: any): Promise<string> {
  if (secret) return secret;
  const row = await prisma.appSetting.upsert({
    where: { key: 'authSecret' }, update: {}, create: { key: 'authSecret', value: crypto.randomBytes(32).toString('hex') }
  });
  secret = row.value as string;
  return secret;
}
const sign = (body: string, key: string) => crypto.createHmac('sha256', key).update(body).digest('base64url');
const passwordMark = (stored: string) => crypto.createHash('sha256').update(stored).digest('base64url').slice(0, 12);

export async function makeToken(prisma: any, user: { id: string; role: string; password: string }) {
  const exp = Date.now() + TOKEN_DAYS[cleanRole(user.role)] * 86400000;
  const body = Buffer.from(JSON.stringify({ id: user.id, exp, p: passwordMark(user.password) })).toString('base64url');
  return `${body}.${sign(body, await getSecret(prisma))}`;
}
async function readToken(prisma: any, token: string) {
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const good = Buffer.from(sign(body, await getSecret(prisma)));
  const given = Buffer.from(mac);
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;
  let data: any;
  try { data = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
  if (!data?.id || !(data.exp > Date.now())) return null;
  const u = await prisma.user.findUnique({ where: { id: data.id } });
  if (!u || u.status !== 'ACTIVE' || passwordMark(u.password) !== data.p) return null;
  return { id: u.id, fullName: u.fullName, username: u.username, role: cleanRole(u.role), lorryId: u.lorryId } as SessionUser;
}

// ---- Too many wrong passwords: wait 10 minutes ----
const misses = new Map<string, { n: number; until: number }>();
const MAX_MISSES = 10, WAIT_MS = 10 * 60 * 1000;
const missKey = (req: Request, username: string) => `${req.ip}|${username.toLowerCase()}`;
export const loginBlocked = (req: Request, username: string) => {
  const m = misses.get(missKey(req, username));
  return !!m && m.n >= MAX_MISSES && m.until > Date.now();
};
export const noteLogin = (req: Request, username: string, ok: boolean) => {
  const k = missKey(req, username);
  if (ok) { misses.delete(k); return; }
  if (misses.size > 5000) misses.clear();
  const m = misses.get(k);
  misses.set(k, { n: m && m.until > Date.now() ? m.n + 1 : 1, until: Date.now() + WAIT_MS });
};

// ---- What each role may call ----
type Rule = [string, RegExp];
const CASHIER_RULES: Rule[] = [
  ['GET', /^\/(products|lorries|routes|settings|orders|customers|customer-payments|expenses)(\/|$)/],
  ['POST', /^\/(orders|customers|expenses)$/],
  ['POST', /^\/customers\/[^/]+\/payments$/],
  ['DELETE', /^\/expenses\/[^/]+$/],
  ['GET', /^\/controls\/(me|issues|closes\/prepare)$/],
  ['POST', /^\/controls\/(shifts\/start|shifts\/end|closes)$/],
  ['POST', /^\/controls\/issues\/[^/]+\/receive$/]
];
const STORE_RULES: Rule[] = [
  ['GET', /^\/(products|lorries|routes|settings)(\/|$)/],
  ['POST', /^\/lorries\/[^/]+\/load$/],
  ['POST', /^\/lorries\/transfers$/],
  ['GET', /^\/controls\/(me|issues|rules|production)$/],
  ['POST', /^\/controls\/(shifts\/start|shifts\/end|issues|production\/send)$/],
  ['POST', /^\/controls\/issues\/[^/]+\/(receive|cancel)$/]
];
const PRODUCER_RULES: Rule[] = [
  ['GET', /^\/settings$/],
  ['GET', /^\/manufacturing\/(recipes|production-runs)$/],
  ['POST', /^\/manufacturing\/production-runs$/],
  ['POST', /^\/manufacturing\/production-runs\/[^/]+\/complete$/],
  ['GET', /^\/controls\/(me|issues|production)$/],
  ['POST', /^\/controls\/(shifts\/start|shifts\/end|production\/back|production\/count)$/],
  ['POST', /^\/controls\/issues\/[^/]+\/(receive|cancel)$/]
];
// What the production area never sees: main stock, outlet stock, costs and prices
const HIDDEN_FROM_PRODUCER = new Set(['password', 'currentStock', 'freeStock', 'damageStock', 'minStockAlert', 'lorryStocks', 'costPrice', 'unitPrice', 'unitCost', 'lineCost',
  'overheadCost', 'estimatedOverheadCost', 'totalRawMaterialCost', 'totalProductionCost']);
const OWNER_ONLY: Rule[] = [
  ['POST', /^\/users/], ['PUT', /^\/users/], ['DELETE', /^\/users/],
  ['PUT', /^\/settings/], ['PUT', /^\/controls\/rules/],
  ['GET', /^\/backup/], ['POST', /^\/backup/], ['POST', /^\/database/]
];
const hit = (rules: Rule[], method: string, path: string) => rules.some(([m, re]) => m === method && re.test(path));

export function registerAuth(app: Express, prisma: any) {
  app.set('trust proxy', 1);
  // A password (even scrambled) never leaves the server, whichever page asks
  app.set('json replacer', (key: string, value: any) => (key === 'password' ? undefined : value));

  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    // Old habits of Express: /api/Users and /api/users/ are the same page, so compare one plain form
    const path = req.path.toLowerCase().replace(/\/+$/, '') || '/';
    if (req.method === 'OPTIONS' || path === '/health' || path === '/auth/login') return next();
    try {
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const user = token ? await readToken(prisma, token) : null;
      if (!user) return res.status(401).json({ error: 'Please log in again.', code: 'LOGIN' });
      (req as any).user = user;
      const no = (error = 'Your login is not allowed to do this. Ask the owner or a manager.') => res.status(403).json({ error });
      if (path.startsWith('/auth/')) return next();
      if (user.role === 'ADMIN') return next();
      if (user.role === 'MANAGER') return hit(OWNER_ONLY, req.method, path) ? no('Only the owner can do this.') : next();
      if (user.role === 'STORE') return hit(STORE_RULES, req.method, path) ? next() : no();
      if (user.role === 'PRODUCTION') {
        if (!hit(PRODUCER_RULES, req.method, path)) return no();
        const plain = res.json.bind(res);
        res.json = ((data: any) => plain(JSON.parse(JSON.stringify(data ?? null, (k, v) => (HIDDEN_FROM_PRODUCER.has(k) ? undefined : v))))) as any;
        return next();
      }
      if (user.role !== 'REP') return no();

      // Cashier: own outlet only
      const own = user.lorryId;
      const lorryCall = path.match(/^\/lorries\/([^/]+)\/(bills|current-loading)$/);
      if (lorryCall) {
        if (!own || lorryCall[1] !== own.toLowerCase()) return no('You can only work in your own outlet.');
      } else if (!hit(CASHIER_RULES, req.method, path)) return no();
      const body = req.body || {};
      if (req.method === 'POST' && body.lorryId && body.lorryId !== own) return no('You can only work in your own outlet.');
      if (req.method === 'POST' && path === '/expenses') body.lorryId = own;
      if (req.method === 'POST' && path === '/orders' && !body.lorryId) return no('Your login has no outlet yet. Ask the owner to set it.');
      if (req.method === 'GET' && ['/orders', '/expenses', '/customer-payments'].includes(path)) (req.query as any).lorryId = own || 'none';
      if (req.method === 'POST' && path === '/customers') { delete body.creditLimit; delete body.discountPercentage; delete body.outstandingBalance; }
      if (req.method === 'POST' && /\/bills$/.test(path)) {
        // A bill made offline by another cashier on the same device keeps that cashier's name
        const other = body.repId && body.repId !== user.id
          ? await prisma.user.findFirst({ where: { id: body.repId, role: 'REP', lorryId: own }, select: { id: true } }) : null;
        body.repId = other ? other.id : user.id;
      }
      if (req.method === 'DELETE') {
        const ex = await prisma.expense.findUnique({ where: { id: req.params.id || req.path.split('/').pop() }, include: { loading: { select: { status: true } } } });
        if (ex && (ex.lorryId !== own || ex.loading?.status === 'SETTLED')) return no('This expense is already closed. Ask a manager to change it.');
      }
      // Cashiers never see what goods cost
      const send = res.json.bind(res);
      res.json = ((data: any) => send(JSON.parse(JSON.stringify(data ?? null, (k, v) => (k === 'password' ? undefined : k === 'costPrice' || k === 'unitCost' ? 0 : v))))) as any;
      next();
    } catch (err: any) {
      console.error('[Auth]', err);
      res.status(500).json({ error: 'Could not check your login. Please try again.' });
    }
  });

  app.post('/api/auth/change-password', async (req: Request, res: Response) => {
    try {
      const me = await prisma.user.findUniqueOrThrow({ where: { id: sessionUser(req).id } });
      const next = String(req.body?.newPassword || '').trim();
      if (!checkPassword(String(req.body?.currentPassword || '').trim(), me.password)) return res.status(400).json({ error: 'The current password is not correct.' });
      if (next.length < 6) return res.status(400).json({ error: 'Use at least 6 letters or numbers.' });
      if (next === 'admin123') return res.status(400).json({ error: 'Please choose a different password.' });
      const saved = await prisma.user.update({ where: { id: me.id }, data: { password: hashPassword(next) } });
      res.json({ token: await makeToken(prisma, saved) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });
}
