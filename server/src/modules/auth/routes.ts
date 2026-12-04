import { Router, type Request, type Response, type NextFunction } from 'express';
import { randomBytes } from 'node:crypto';
import { db } from '../../db/connection.js';
import { verifyPassword } from '../../lib/password.js';

export interface AuthedUser {
  id: number;
  clinic_id: number;
  email: string;
  full_name: string;
  role: 'owner' | 'doctor' | 'frontdesk' | 'readonly';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthedUser;
    }
  }
}

const SESSION_DAYS = 7;

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = readCookie(req, 'pf_session');
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  const row = db.prepare(`
    SELECT u.id, u.clinic_id, u.email, u.full_name, u.role
    FROM session s JOIN user_account u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now') AND u.active = 1
  `).get(token) as AuthedUser | undefined;
  if (!row) return res.status(401).json({ error: 'Session expired' });
  req.user = row;
  next();
}

export function requireRole(...roles: AuthedUser['role'][]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Not signed in' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Insufficient role' });
    next();
  };
}

export function audit(req: Request, action: string, entity: string, entityId: string | number | bigint, detail?: string) {
  db.prepare(`INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)`)
    .run(req.user?.id ?? null, action, entity, String(entityId), detail ?? null);
}

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const user = db.prepare(`SELECT * FROM user_account WHERE email = ? AND active = 1`)
    .get(email.trim().toLowerCase()) as any;
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  const token = randomBytes(32).toString('hex');
  db.prepare(`INSERT INTO session (token, user_id, expires_at) VALUES (?,?, datetime('now', ?))`)
    .run(token, user.id, `+${SESSION_DAYS} days`);
  req.user = { id: user.id, clinic_id: user.clinic_id, email: user.email, full_name: user.full_name, role: user.role };
  audit(req, 'login', 'user_account', user.id);
  res.setHeader('Set-Cookie',
    `pf_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`);
  res.json({ user: req.user });
});

authRouter.post('/logout', (req, res) => {
  const token = readCookie(req, 'pf_session');
  if (token) db.prepare(`DELETE FROM session WHERE token = ?`).run(token);
  res.setHeader('Set-Cookie', 'pf_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
