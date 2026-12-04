import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';
import { minutesToUnits, UNIT_RULES, type UnitRule } from '../../lib/units.js';

export const codingRouter = Router();

function payerRule(payerId: number | null, clinicId: number): UnitRule {
  if (!payerId) return 'eight_minute';
  const p = db.prepare(`SELECT unit_rule FROM payer WHERE id = ? AND clinic_id = ?`).get(payerId, clinicId) as any;
  return (p?.unit_rule as UnitRule) ?? 'eight_minute';
}

// --- Payers: who pays, and how their minutes turn into units -------------------
codingRouter.get('/payers', (req, res) => {
  const rows = db.prepare(`SELECT * FROM payer WHERE clinic_id = ? ORDER BY name`).all(req.user!.clinic_id);
  res.json({ payers: rows });
});

codingRouter.post('/payers', (req, res) => {
  const b = req.body ?? {};
  if (!b.name) return badRequest(res, 'name is required');
  if (b.unit_rule && !UNIT_RULES.includes(b.unit_rule)) return badRequest(res, `unit_rule must be one of ${UNIT_RULES.join(', ')}`);
  if (b.kind && !['self_pay', 'insurer', 'corporate'].includes(b.kind)) return badRequest(res, 'Bad kind');
  const info = db.prepare(`INSERT INTO payer (clinic_id, name, kind, unit_rule, notes) VALUES (?,?,?,?,?)`)
    .run(req.user!.clinic_id, b.name.trim(), b.kind ?? 'self_pay', b.unit_rule ?? 'eight_minute', b.notes ?? null);
  audit(req, 'create', 'payer', info.lastInsertRowid);
  res.status(201).json({ id: info.lastInsertRowid });
});

// --- Intervention list: neutral names, plus whatever codes the clinic owns -----
codingRouter.get('/interventions', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const like = `%${q}%`;
  const rows = db.prepare(`
    SELECT * FROM intervention
    WHERE (clinic_id = ? OR clinic_id IS NULL)
      AND (? = '' OR name LIKE ? OR COALESCE(name_ar,'') LIKE ? OR COALESCE(code,'') LIKE ?)
    ORDER BY (clinic_id IS NULL) DESC, category, name
  `).all(req.user!.clinic_id, q, like, like, like);
  res.json({ interventions: rows });
});

codingRouter.post('/interventions', (req, res) => {
  const b = req.body ?? {};
  if (!b.name) return badRequest(res, 'name is required');
  const info = db.prepare(`INSERT INTO intervention (clinic_id, code, name, name_ar, category, default_minutes, timed, source)
                           VALUES (?,?,?,?,?,?,?,?)`)
    .run(req.user!.clinic_id, b.code ?? null, b.name.trim(), b.name_ar ?? null,
      b.category ?? 'other', b.default_minutes ?? null, b.timed === false ? 0 : 1, 'clinic');
  audit(req, 'create', 'intervention', info.lastInsertRowid);
  res.status(201).json({ id: info.lastInsertRowid });
});

// Import a code list the clinic owns (CPT or any other set). This endpoint never ships
// codes; it accepts rows the clinic is licensed to use.
codingRouter.post('/interventions/import', (req, res) => {
  const b = req.body ?? {};
  const rows = Array.isArray(b.rows) ? b.rows : null;
  if (!rows?.length) return badRequest(res, 'rows[] is required');
  const source = b.source === 'cpt' ? 'cpt' : 'clinic';
  const insert = db.prepare(`INSERT INTO intervention (clinic_id, code, name, name_ar, category, default_minutes, timed, source)
                             VALUES (?,?,?,?,?,?,?,?)`);
  let ok = 0; const errors: string[] = [];
  db.transaction(() => {
    rows.forEach((r: any, i: number) => {
      if (!r?.code || !r?.name) { errors.push(`row ${i + 1}: code and name are required`); return; }
      insert.run(req.user!.clinic_id, String(r.code), String(r.name), r.name_ar ?? null,
        r.category ?? 'other', r.default_minutes ?? null, r.timed === false ? 0 : 1, source);
      ok++;
    });
    db.prepare(`INSERT INTO import_batch (kind, filename, rows_total, rows_ok, rows_error, errors, created_by)
                VALUES ('interventions', ?, ?, ?, ?, ?, ?)`)
      .run(b.filename ?? null, rows.length, ok, errors.length, errors.slice(0, 50).join('\n'), req.user!.id);
  })();
  audit(req, 'create', 'intervention_import', 0, `${ok}/${rows.length} rows`);
  res.status(201).json({ rows_total: rows.length, rows_ok: ok, errors });
});

// --- Interventions performed on a visit, with units ---------------------------
codingRouter.post('/encounters/:id/interventions', (req, res) => {
  const encounterId = asInt(req.params.id);
  const b = req.body ?? {};
  if (!encounterId) return badRequest(res, 'Bad id');
  const interventionId = asInt(b.intervention_id);
  if (!interventionId) return badRequest(res, 'intervention_id is required');
  const enc = db.prepare(`
    SELECT e.id, e.patient_id, e.status, p.clinic_id
    FROM encounter e JOIN patient p ON p.id = e.patient_id WHERE e.id = ?
  `).get(encounterId) as any;
  if (!enc || enc.clinic_id !== req.user!.clinic_id) return notFound(res, 'Visit not found');
  if (enc.status === 'signed') return badRequest(res, 'This note is signed and locked.');
  const iv = db.prepare(`SELECT * FROM intervention WHERE id = ? AND (clinic_id = ? OR clinic_id IS NULL)`)
    .get(interventionId, req.user!.clinic_id) as any;
  if (!iv) return badRequest(res, 'Unknown intervention');
  const minutes = b.minutes == null ? iv.default_minutes : Number(b.minutes);
  if (minutes != null && (!Number.isFinite(minutes) || minutes < 0)) return badRequest(res, 'minutes must be a positive number');
  const payerId = b.payer_id ? asInt(b.payer_id) : null;
  const units = iv.timed ? minutesToUnits(minutes, payerRule(payerId, req.user!.clinic_id)) : 0;
  const info = db.prepare(`INSERT INTO intervention_performed (encounter_id, patient_id, intervention_id, minutes, units, payer_id, note, created_by)
                           VALUES (?,?,?,?,?,?,?,?)`)
    .run(encounterId, enc.patient_id, interventionId, minutes ?? null, units, payerId, b.note ?? null, req.user!.id);
  audit(req, 'create', 'intervention_performed', info.lastInsertRowid, `visit ${encounterId}`);
  res.status(201).json({ id: info.lastInsertRowid, units });
});

codingRouter.delete('/interventions/performed/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const row = db.prepare(`
    SELECT ip.id, e.status FROM intervention_performed ip
    JOIN encounter e ON e.id = ip.encounter_id JOIN patient p ON p.id = e.patient_id
    WHERE ip.id = ? AND p.clinic_id = ?
  `).get(id, req.user!.clinic_id) as any;
  if (!row) return notFound(res);
  if (row.status === 'signed') return badRequest(res, 'This note is signed and locked.');
  db.prepare(`DELETE FROM intervention_performed WHERE id = ?`).run(id);
  audit(req, 'delete', 'intervention_performed', id);
  res.json({ ok: true });
});

// --- Coding quality: the list a clinic actually works from --------------------
codingRouter.get('/coding/quality', (req, res) => {
  const c = req.user!.clinic_id;
  const one = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as any)?.n ?? 0;
  res.json({
    visits_without_diagnosis: one(`
      SELECT COUNT(*) n FROM encounter e JOIN patient p ON p.id = e.patient_id
      WHERE p.clinic_id = ? AND e.status = 'signed'
        AND NOT EXISTS (SELECT 1 FROM encounter_diagnosis ed WHERE ed.encounter_id = e.id)`, c),
    visits_without_interventions: one(`
      SELECT COUNT(*) n FROM encounter e JOIN patient p ON p.id = e.patient_id
      WHERE p.clinic_id = ? AND e.status = 'signed'
        AND NOT EXISTS (SELECT 1 FROM intervention_performed ip WHERE ip.encounter_id = e.id)`, c),
    unsigned_notes_24h: one(`
      SELECT COUNT(*) n FROM encounter e JOIN patient p ON p.id = e.patient_id
      WHERE p.clinic_id = ? AND e.status = 'draft' AND e.encounter_date < datetime('now', '-1 day')`, c),
    timed_interventions_without_minutes: one(`
      SELECT COUNT(*) n FROM intervention_performed ip
      JOIN intervention i ON i.id = ip.intervention_id
      JOIN patient p ON p.id = ip.patient_id
      WHERE p.clinic_id = ? AND i.timed = 1 AND (ip.minutes IS NULL OR ip.minutes = 0)`, c),
    units_by_payer: db.prepare(`
      SELECT COALESCE(pa.name, 'No payer set') AS payer, COALESCE(pa.unit_rule, 'eight_minute') AS rule,
             COUNT(*) AS lines, SUM(ip.units) AS units, SUM(COALESCE(ip.minutes,0)) AS minutes
      FROM intervention_performed ip
      JOIN patient p ON p.id = ip.patient_id
      LEFT JOIN payer pa ON pa.id = ip.payer_id
      WHERE p.clinic_id = ?
      GROUP BY pa.id ORDER BY units DESC`).all(c),
    visits_missing_measures: one(`
      SELECT COUNT(*) n FROM encounter e JOIN patient p ON p.id = e.patient_id
      WHERE p.clinic_id = ? AND e.status = 'signed'
        AND NOT EXISTS (SELECT 1 FROM outcome_result r WHERE r.encounter_id = e.id)`, c),
  });
});

// --- Starter physiotherapy condition lists, per body region -------------------
codingRouter.get('/coding/picks', (req, res) => {
  const region = String(req.query.region ?? '').trim();
  const rows = db.prepare(`
    SELECT cp.id, cp.body_region, cp.label, c.id AS code_id, c.code, c.display
    FROM code_pick cp JOIN code c ON c.id = cp.code_id
    WHERE (? = '' OR cp.body_region = ?)
    ORDER BY cp.body_region, cp.sort, c.code
  `).all(region, region);
  res.json({ picks: rows });
});

codingRouter.get('/coding/picks/regions', (_req, res) => {
  const rows = db.prepare(`SELECT body_region AS region, COUNT(*) AS n FROM code_pick GROUP BY body_region ORDER BY body_region`).all();
  res.json({ regions: rows });
});
