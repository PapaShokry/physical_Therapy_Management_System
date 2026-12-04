import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit, requireRole } from '../auth/routes.js';
import { badRequest } from '../../lib/http.js';

export const reportsRouter = Router();
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function range(req: any, res: any): { from: string; to: string } | null {
  const from = String(req.query.from ?? ''); const to = String(req.query.to ?? '');
  if (!DAY.test(from) || !DAY.test(to) || to < from) { badRequest(res, 'from and to must be YYYY-MM-DD, to not before from'); return null; }
  return { from, to };
}

// Spreadsheet formula injection: a cell that starts with = + - @ is read as a formula by Excel.
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: Record<string, unknown>[], cols: string[]): string {
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
}

reportsRouter.get('/reports/overview', requireRole('owner', 'doctor'), (req, res) => {
  const r = range(req, res); if (!r) return;
  const c = req.user!.clinic_id;
  const p = { c, f: r.from, t: r.to };
  const visits = db.prepare(`
    SELECT e.type, COUNT(*) AS n FROM encounter e JOIN patient pt ON pt.id = e.patient_id
    WHERE pt.clinic_id = @c AND e.status != 'cancelled' AND date(e.encounter_date) BETWEEN @f AND @t GROUP BY e.type
  `).all(p);
  const byPractitioner = db.prepare(`
    SELECT u.full_name, COUNT(*) AS visits, COUNT(DISTINCT e.patient_id) AS patients,
           SUM(e.status = 'draft') AS unsigned
    FROM encounter e JOIN patient pt ON pt.id = e.patient_id LEFT JOIN user_account u ON u.id = e.practitioner_id
    WHERE pt.clinic_id = @c AND e.status != 'cancelled' AND date(e.encounter_date) BETWEEN @f AND @t GROUP BY u.id ORDER BY visits DESC
  `).all(p);
  const appts = db.prepare(`
    SELECT status, COUNT(*) AS n FROM appointment
    WHERE clinic_id = @c AND date(starts_at) BETWEEN @f AND @t GROUP BY status
  `).all(p) as any[];
  const count = (s: string) => appts.find((a) => a.status === s)?.n ?? 0;
  // No-show rate is measured against appointments that were meant to happen (not cancelled in advance).
  const expected = appts.filter((a) => a.status !== 'cancelled').reduce((s, a) => s + a.n, 0);
  const newPatients = (db.prepare(`SELECT COUNT(*) AS n FROM patient WHERE clinic_id = @c AND date(created_at) BETWEEN @f AND @t`).get(p) as any).n;
  const topDx = db.prepare(`
    SELECT cd.code, cd.display, COUNT(DISTINCT e.id) AS visits, COUNT(DISTINCT e.patient_id) AS patients
    FROM encounter_diagnosis ed JOIN encounter e ON e.id = ed.encounter_id JOIN patient pt ON pt.id = e.patient_id
    JOIN condition cn ON cn.id = ed.condition_id JOIN code cd ON cd.id = cn.code_id
    WHERE pt.clinic_id = @c AND e.status != 'cancelled' AND date(e.encounter_date) BETWEEN @f AND @t
    GROUP BY cd.id ORDER BY visits DESC, cd.code LIMIT 10
  `).all(p);
  const out: any = {
    from: r.from, to: r.to, visits_by_type: visits, by_practitioner: byPractitioner, new_patients: newPatients, top_diagnoses: topDx,
    appointments: { by_status: appts, no_show_rate: expected ? Math.round((count('no_show') / expected) * 1000) / 10 : null },
  };
  // Money figures are not shown to roles that cannot see money elsewhere.
  if (req.user!.role === 'owner') {
    const inv = db.prepare(`SELECT COALESCE(SUM(total),0) AS s FROM invoice WHERE clinic_id=@c AND kind='service' AND status='paid' AND date(paid_at) BETWEEN @f AND @t`).get(p) as any;
    const pk = db.prepare(`SELECT COALESCE(SUM(u.value),0) AS s FROM package_use u JOIN patient_package pp ON pp.id=u.patient_package_id JOIN patient pt ON pt.id=pp.patient_id WHERE pt.clinic_id=@c AND date(u.used_at) BETWEEN @f AND @t`).get(p) as any;
    out.revenue = { invoices: inv.s, packages: pk.s, total: inv.s + pk.s, currency: 'EGP' };
  }
  audit(req, 'read', 'report', 0, `overview ${r.from}..${r.to}`);
  res.json(out);
});

const CSV: Record<string, { roles: any[]; sql: string; cols: string[] }> = {
  visits: {
    roles: ['owner', 'doctor'],
    sql: `SELECT e.id, date(e.encounter_date) AS date, pt.mrn, e.type, e.status, u.full_name AS practitioner,
            (SELECT GROUP_CONCAT(cd.code, ' ') FROM encounter_diagnosis ed JOIN condition cn ON cn.id=ed.condition_id JOIN code cd ON cd.id=cn.code_id WHERE ed.encounter_id=e.id) AS diagnoses
          FROM encounter e JOIN patient pt ON pt.id=e.patient_id LEFT JOIN user_account u ON u.id=e.practitioner_id
          WHERE pt.clinic_id=@c AND date(e.encounter_date) BETWEEN @f AND @t ORDER BY e.encounter_date`,
    cols: ['id', 'date', 'mrn', 'type', 'status', 'practitioner', 'diagnoses'],
  },
  appointments: {
    roles: ['owner', 'doctor', 'frontdesk'],
    sql: `SELECT a.id, a.starts_at, a.ends_at, pt.mrn, u.full_name AS practitioner, a.visit_type, a.status, a.room
          FROM appointment a JOIN patient pt ON pt.id=a.patient_id JOIN user_account u ON u.id=a.practitioner_id
          WHERE a.clinic_id=@c AND date(a.starts_at) BETWEEN @f AND @t ORDER BY a.starts_at`,
    cols: ['id', 'starts_at', 'ends_at', 'mrn', 'practitioner', 'visit_type', 'status', 'room'],
  },
  invoices: {
    roles: ['owner', 'frontdesk'],
    sql: `SELECT i.number, date(i.created_at) AS date, pt.mrn, i.kind, i.status, i.total / 100.0 AS total_egp,
            COALESCE((SELECT SUM(amount) FROM payment WHERE invoice_id=i.id),0) / 100.0 AS paid_egp
          FROM invoice i JOIN patient pt ON pt.id=i.patient_id
          WHERE i.clinic_id=@c AND date(i.created_at) BETWEEN @f AND @t ORDER BY i.id`,
    cols: ['number', 'date', 'mrn', 'kind', 'status', 'total_egp', 'paid_egp'],
  },
};

// CSV exports use the MRN, not names, so a file that leaves the app carries less identity.
reportsRouter.get('/reports/export/:name', (req, res, next) => {
  const def = CSV[req.params.name];
  if (!def) return res.status(404).json({ error: 'Unknown report' });
  return requireRole(...def.roles)(req, res, () => {
    const r = range(req, res); if (!r) return;
    const rows = db.prepare(def.sql).all({ c: req.user!.clinic_id, f: r.from, t: r.to }) as any[];
    audit(req, 'export', 'report', req.params.name, `${r.from}..${r.to} rows ${rows.length}`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}-${r.from}-${r.to}.csv"`);
    res.send(toCsv(rows, def.cols));
  });
});
