import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit, requireRole } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';

export const moneyRouter = Router();
const readers = requireRole('owner', 'doctor', 'frontdesk');
const writers = requireRole('owner', 'frontdesk');
const METHODS = ['cash', 'card', 'transfer', 'prepaid'];

// Amounts are integer minor units. Reject anything else instead of rounding.
const isMoney = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

export function balanceOf(patientId: number): number {
  return (db.prepare(`SELECT COALESCE(SUM(amount),0) AS b FROM ledger_entry WHERE patient_id = ?`).get(patientId) as any).b;
}
function ownPatient(req: any, id: number) {
  return db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user.clinic_id);
}
function nextNumber(clinicId: number): string {
  const year = new Date().getFullYear();
  const n = (db.prepare(`SELECT COUNT(*) AS n FROM invoice WHERE clinic_id = ? AND number LIKE ?`).get(clinicId, `INV-${year}-%`) as any).n;
  return `INV-${year}-${String(n + 1).padStart(4, '0')}`;
}
function paidSum(invoiceId: number): number {
  return (db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM payment WHERE invoice_id = ?`).get(invoiceId) as any).s;
}

// ---- Package catalog ----
moneyRouter.get('/packages', readers, (req, res) => {
  res.json({ packages: db.prepare(`SELECT * FROM package_def WHERE clinic_id = ? AND active = 1 ORDER BY sessions`).all(req.user!.clinic_id) });
});
moneyRouter.post('/packages', requireRole('owner'), (req, res) => {
  const b = req.body ?? {};
  if (!b.name || !Number.isInteger(b.sessions) || b.sessions < 1 || !isMoney(b.price)) return badRequest(res, 'name, sessions (>=1) and price (integer minor units) are required');
  const id = db.prepare(`INSERT INTO package_def (clinic_id, name, sessions, price, valid_days) VALUES (?,?,?,?,?)`)
    .run(req.user!.clinic_id, b.name, b.sessions, b.price, b.valid_days ?? null).lastInsertRowid;
  audit(req, 'create', 'package_def', id);
  res.status(201).json({ id });
});

// ---- Prepaid balance ----
moneyRouter.get('/patients/:id/money', readers, (req, res) => {
  const id = asInt(req.params.id);
  if (!id || !ownPatient(req, id)) return notFound(res, 'Patient not found');
  const packages = db.prepare(`
    SELECT pp.*, d.name, (pp.sessions_total - pp.sessions_used) AS remaining
    FROM patient_package pp JOIN package_def d ON d.id = pp.package_def_id WHERE pp.patient_id = ? ORDER BY pp.id DESC
  `).all(id);
  const ledger = db.prepare(`SELECT * FROM ledger_entry WHERE patient_id = ? ORDER BY id DESC LIMIT 100`).all(id);
  const invoices = db.prepare(`
    SELECT i.id, i.number, i.status, i.total, i.created_at, i.kind, COALESCE((SELECT SUM(amount) FROM payment WHERE invoice_id = i.id),0) AS paid
    FROM invoice i WHERE i.patient_id = ? ORDER BY i.id DESC
  `).all(id);
  audit(req, 'read', 'patient_money', id);
  res.json({ balance: balanceOf(id), packages, ledger, invoices, currency: 'EGP' });
});

moneyRouter.post('/patients/:id/deposits', writers, (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id || !ownPatient(req, id)) return notFound(res, 'Patient not found');
  if (!isMoney(b.amount) || b.amount === 0) return badRequest(res, 'amount must be a positive integer in minor units');
  if (!METHODS.includes(b.method) || b.method === 'prepaid') return badRequest(res, 'method must be cash, card or transfer');
  const eid = db.prepare(`INSERT INTO ledger_entry (patient_id, amount, kind, method, note, created_by) VALUES (?,?, 'deposit', ?,?,?)`)
    .run(id, b.amount, b.method, b.note ?? null, req.user!.id).lastInsertRowid;
  audit(req, 'create', 'ledger_entry', eid, `deposit ${b.amount}`);
  res.status(201).json({ id: eid, balance: balanceOf(id) });
});

// ---- Packages sold to a patient ----
moneyRouter.post('/patients/:id/packages', writers, (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id || !ownPatient(req, id)) return notFound(res, 'Patient not found');
  const def = db.prepare(`SELECT * FROM package_def WHERE id = ? AND clinic_id = ? AND active = 1`).get(asInt(b.package_def_id), req.user!.clinic_id) as any;
  if (!def) return badRequest(res, 'Unknown package');
  if (!METHODS.includes(b.method)) return badRequest(res, 'method is required');
  if (b.method === 'prepaid' && balanceOf(id) < def.price) return res.status(402).json({ error: 'Prepaid balance is too low', balance: balanceOf(id), needed: def.price });
  const clinic = req.user!.clinic_id;
  const out = db.transaction(() => {
    const inv = db.prepare(`INSERT INTO invoice (clinic_id, number, patient_id, kind, status, total, paid_at, created_by) VALUES (?,?,?, 'package_sale','paid',?, datetime('now'), ?)`)
      .run(clinic, nextNumber(clinic), id, def.price, req.user!.id).lastInsertRowid as number;
    db.prepare(`INSERT INTO invoice_line (invoice_id, description, quantity, unit_price) VALUES (?,?,1,?)`).run(inv, `${def.name} (${def.sessions} sessions)`, def.price);
    if (def.price > 0) {
      db.prepare(`INSERT INTO payment (invoice_id, amount, method, created_by) VALUES (?,?,?,?)`).run(inv, def.price, b.method, req.user!.id);
      if (b.method === 'prepaid') db.prepare(`INSERT INTO ledger_entry (patient_id, amount, kind, invoice_id, created_by) VALUES (?,?, 'invoice_payment', ?,?)`).run(id, -def.price, inv, req.user!.id);
    }
    const expires = def.valid_days ? (db.prepare(`SELECT date('now', ?) AS d`).get(`+${def.valid_days} days`) as any).d : null;
    const pid = db.prepare(`INSERT INTO patient_package (patient_id, package_def_id, sessions_total, price_paid, expires_on, invoice_id) VALUES (?,?,?,?,?,?)`)
      .run(id, def.id, def.sessions, def.price, expires, inv).lastInsertRowid as number;
    return { id: pid, invoice_id: inv };
  })();
  audit(req, 'create', 'patient_package', out.id, `patient ${id}`);
  res.status(201).json(out);
});

// Use one session. Refuses an empty or expired package; a visit can use only one session.
moneyRouter.post('/patient-packages/:id/use', requireRole('owner', 'doctor', 'frontdesk'), (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  const pp = db.prepare(`
    SELECT pp.* FROM patient_package pp JOIN patient p ON p.id = pp.patient_id WHERE pp.id = ? AND p.clinic_id = ?
  `).get(id, req.user!.clinic_id) as any;
  if (!pp) return notFound(res, 'Package not found');
  if (pp.sessions_used >= pp.sessions_total) return res.status(409).json({ error: 'No sessions left on this package' });
  if (pp.expires_on && pp.expires_on < new Date().toISOString().slice(0, 10)) return res.status(409).json({ error: 'Package has expired' });
  const enc = b.encounter_id ? asInt(b.encounter_id) : null;
  if (enc) {
    const e = db.prepare(`SELECT patient_id, practitioner_id FROM encounter WHERE id = ?`).get(enc) as any;
    if (!e || e.patient_id !== pp.patient_id) return badRequest(res, 'Visit does not belong to this patient');
    if (db.prepare(`SELECT 1 FROM package_use WHERE encounter_id = ?`).get(enc)) return res.status(409).json({ error: 'This visit already used a package session' });
  }
  const value = Math.round(pp.price_paid / pp.sessions_total);
  const practitioner = (enc ? (db.prepare(`SELECT practitioner_id FROM encounter WHERE id = ?`).get(enc) as any)?.practitioner_id : null) ?? asInt(b.practitioner_id) ?? req.user!.id;
  db.transaction(() => {
    db.prepare(`UPDATE patient_package SET sessions_used = sessions_used + 1 WHERE id = ?`).run(id);
    db.prepare(`INSERT INTO package_use (patient_package_id, encounter_id, practitioner_id, value) VALUES (?,?,?,?)`).run(id, enc, practitioner, value);
  })();
  audit(req, 'update', 'patient_package', id, 'session used');
  res.json({ remaining: pp.sessions_total - pp.sessions_used - 1 });
});

// ---- Invoices ----
moneyRouter.post('/invoices', writers, (req, res) => {
  const b = req.body ?? {};
  const pid = asInt(b.patient_id);
  if (!pid || !ownPatient(req, pid)) return notFound(res, 'Patient not found');
  const lines = Array.isArray(b.lines) ? b.lines : [];
  if (!lines.length) return badRequest(res, 'At least one line is required');
  for (const l of lines) {
    if (!l.description || !Number.isInteger(l.quantity) || l.quantity < 1 || !isMoney(l.unit_price)) return badRequest(res, 'Each line needs description, integer quantity >= 1 and integer unit_price');
  }
  const total = lines.reduce((s: number, l: any) => s + l.quantity * l.unit_price, 0);
  const enc = b.encounter_id ? asInt(b.encounter_id) : null;
  let practitioner = asInt(b.practitioner_id);
  if (enc) {
    const e = db.prepare(`SELECT patient_id, practitioner_id FROM encounter WHERE id = ?`).get(enc) as any;
    if (!e || e.patient_id !== pid) return badRequest(res, 'Visit does not belong to this patient');
    practitioner = practitioner ?? e.practitioner_id;
  }
  const clinic = req.user!.clinic_id;
  const id = db.transaction(() => {
    const inv = db.prepare(`INSERT INTO invoice (clinic_id, number, patient_id, encounter_id, practitioner_id, total, created_by) VALUES (?,?,?,?,?,?,?)`)
      .run(clinic, nextNumber(clinic), pid, enc, practitioner, total, req.user!.id).lastInsertRowid as number;
    for (const l of lines) db.prepare(`INSERT INTO invoice_line (invoice_id, description, quantity, unit_price) VALUES (?,?,?,?)`).run(inv, l.description, l.quantity, l.unit_price);
    if (total === 0) db.prepare(`UPDATE invoice SET status='paid', paid_at=datetime('now') WHERE id=?`).run(inv);
    return inv;
  })();
  audit(req, 'create', 'invoice', id, `total ${total}`);
  res.status(201).json({ id, total });
});

moneyRouter.get('/invoices', readers, (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const rows = db.prepare(`
    SELECT i.id, i.number, i.status, i.total, i.kind, i.created_at, p.given_name, p.family_name,
           COALESCE((SELECT SUM(amount) FROM payment WHERE invoice_id = i.id),0) AS paid
    FROM invoice i JOIN patient p ON p.id = i.patient_id
    WHERE i.clinic_id = ? AND (? IS NULL OR i.status = ?) ORDER BY i.id DESC LIMIT 200
  `).all(req.user!.clinic_id, status, status);
  res.json({ invoices: rows });
});

moneyRouter.get('/invoices/:id', readers, (req, res) => {
  const id = asInt(req.params.id);
  const inv = id && db.prepare(`SELECT * FROM invoice WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id) as any;
  if (!inv) return notFound(res, 'Invoice not found');
  res.json({
    invoice: inv,
    lines: db.prepare(`SELECT * FROM invoice_line WHERE invoice_id = ?`).all(inv.id),
    payments: db.prepare(`SELECT * FROM payment WHERE invoice_id = ? ORDER BY id`).all(inv.id),
    outstanding: inv.status === 'void' ? 0 : inv.total - paidSum(inv.id),
  });
});

moneyRouter.post('/invoices/:id/payments', writers, (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  const inv = id && db.prepare(`SELECT * FROM invoice WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id) as any;
  if (!inv) return notFound(res, 'Invoice not found');
  if (inv.status !== 'issued') return res.status(409).json({ error: `Invoice is ${inv.status}` });
  if (!isMoney(b.amount) || b.amount === 0) return badRequest(res, 'amount must be a positive integer in minor units');
  if (!METHODS.includes(b.method)) return badRequest(res, 'Bad payment method');
  const outstanding = inv.total - paidSum(inv.id);
  if (b.amount > outstanding) return res.status(409).json({ error: 'Payment is more than the outstanding amount', outstanding });
  if (b.method === 'prepaid' && balanceOf(inv.patient_id) < b.amount) return res.status(402).json({ error: 'Prepaid balance is too low', balance: balanceOf(inv.patient_id) });
  db.transaction(() => {
    db.prepare(`INSERT INTO payment (invoice_id, amount, method, created_by) VALUES (?,?,?,?)`).run(inv.id, b.amount, b.method, req.user!.id);
    if (b.method === 'prepaid') db.prepare(`INSERT INTO ledger_entry (patient_id, amount, kind, invoice_id, created_by) VALUES (?,?, 'invoice_payment', ?,?)`).run(inv.patient_id, -b.amount, inv.id, req.user!.id);
    if (b.amount === outstanding) db.prepare(`UPDATE invoice SET status='paid', paid_at=datetime('now') WHERE id=?`).run(inv.id);
  })();
  audit(req, 'create', 'payment', inv.id, `${b.method} ${b.amount}`);
  res.status(201).json({ outstanding: outstanding - b.amount, status: b.amount === outstanding ? 'paid' : 'issued' });
});

// Void only an invoice with no money on it. Anything paid needs a refund, not a delete.
moneyRouter.post('/invoices/:id/void', writers, (req, res) => {
  const id = asInt(req.params.id);
  const inv = id && db.prepare(`SELECT * FROM invoice WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id) as any;
  if (!inv) return notFound(res, 'Invoice not found');
  if (inv.status === 'void') return res.json({ ok: true });
  if (paidSum(inv.id) > 0) return res.status(409).json({ error: 'Invoice has payments; refund them first' });
  db.prepare(`UPDATE invoice SET status='void' WHERE id=?`).run(inv.id);
  audit(req, 'update', 'invoice', inv.id, 'void');
  res.json({ ok: true });
});

// ---- Commission ----
moneyRouter.put('/practitioners/:id/commission', requireRole('owner'), (req, res) => {
  const id = asInt(req.params.id);
  const pct = Number(req.body?.percent);
  if (!id || !Number.isFinite(pct) || pct < 0 || pct > 100) return badRequest(res, 'percent must be 0 to 100');
  if (!db.prepare(`SELECT 1 FROM user_account WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id)) return notFound(res, 'Practitioner not found');
  db.prepare(`INSERT INTO commission_rule (practitioner_id, percent) VALUES (?,?) ON CONFLICT(practitioner_id) DO UPDATE SET percent = excluded.percent`).run(id, pct);
  audit(req, 'update', 'commission_rule', id, String(pct));
  res.json({ ok: true });
});

// Earned revenue per practitioner in a date range (YYYY-MM-DD, inclusive):
//  - service invoices fully paid in the range, credited to the invoice practitioner
//  - package sessions used in the range, at price_paid / sessions_total each
// Package sale invoices are excluded so a package is counted once, when its sessions are delivered.
moneyRouter.get('/money/commissions', requireRole('owner'), (req, res) => {
  const from = String(req.query.from ?? ''); const to = String(req.query.to ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return badRequest(res, 'from and to must be YYYY-MM-DD');
  const rows = db.prepare(`
    WITH earned AS (
      SELECT practitioner_id, total AS amount, 'invoice' AS src FROM invoice
        WHERE clinic_id = @c AND kind = 'service' AND status = 'paid' AND practitioner_id IS NOT NULL
          AND date(paid_at) >= @f AND date(paid_at) <= @t
      UNION ALL
      SELECT u.practitioner_id, u.value, 'package' FROM package_use u
        JOIN patient_package pp ON pp.id = u.patient_package_id JOIN patient p ON p.id = pp.patient_id
        WHERE p.clinic_id = @c AND u.practitioner_id IS NOT NULL AND date(u.used_at) >= @f AND date(u.used_at) <= @t
    )
    SELECT a.id AS practitioner_id, a.full_name,
           COALESCE(SUM(CASE WHEN e.src='invoice' THEN e.amount END),0) AS invoice_revenue,
           COALESCE(SUM(CASE WHEN e.src='package' THEN e.amount END),0) AS package_revenue,
           COALESCE(SUM(e.amount),0) AS revenue,
           COALESCE(r.percent, 0) AS percent
    FROM user_account a
    LEFT JOIN earned e ON e.practitioner_id = a.id
    LEFT JOIN commission_rule r ON r.practitioner_id = a.id
    WHERE a.clinic_id = @c AND a.role IN ('owner','doctor')
    GROUP BY a.id ORDER BY a.full_name
  `).all({ c: req.user!.clinic_id, f: from, t: to }) as any[];
  res.json({ from, to, currency: 'EGP', practitioners: rows.map((r) => ({ ...r, commission: Math.round(r.revenue * r.percent / 100) })) });
});

// Cash view: what actually came in, by method (prepaid spending excluded, since the deposit was counted when received).
moneyRouter.get('/money/summary', requireRole('owner', 'frontdesk'), (req, res) => {
  const from = String(req.query.from ?? ''); const to = String(req.query.to ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return badRequest(res, 'from and to must be YYYY-MM-DD');
  const c = req.user!.clinic_id;
  const payments = db.prepare(`
    SELECT pay.method, COALESCE(SUM(pay.amount),0) AS amount FROM payment pay JOIN invoice i ON i.id = pay.invoice_id
    WHERE i.clinic_id = ? AND pay.method != 'prepaid' AND date(pay.created_at) >= ? AND date(pay.created_at) <= ? GROUP BY pay.method
  `).all(c, from, to) as any[];
  const deposits = db.prepare(`
    SELECT COALESCE(SUM(l.amount),0) AS amount FROM ledger_entry l JOIN patient p ON p.id = l.patient_id
    WHERE p.clinic_id = ? AND l.kind = 'deposit' AND date(l.created_at) >= ? AND date(l.created_at) <= ?
  `).get(c, from, to) as any;
  const outstanding = db.prepare(`
    SELECT COALESCE(SUM(i.total - COALESCE((SELECT SUM(amount) FROM payment WHERE invoice_id = i.id),0)),0) AS amount
    FROM invoice i WHERE i.clinic_id = ? AND i.status = 'issued'
  `).get(c) as any;
  const liability = db.prepare(`
    SELECT COALESCE(SUM(l.amount),0) AS amount FROM ledger_entry l JOIN patient p ON p.id = l.patient_id WHERE p.clinic_id = ?
  `).get(c) as any;
  const received = payments.reduce((s, r) => s + r.amount, 0) + deposits.amount;
  res.json({ from, to, currency: 'EGP', received, by_method: payments, deposits: deposits.amount, outstanding_invoices: outstanding.amount, prepaid_liability: liability.amount });
});
