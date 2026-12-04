import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';

export const outcomesRouter = Router();

// The measure catalog: ranges, direction, MCID/MDC and license notes.
outcomesRouter.get('/outcomes/measures', (_req, res) => {
  const rows = db.prepare(`SELECT * FROM outcome_measure_definition ORDER BY type, code`).all();
  res.json({ measures: rows });
});

// One patient's series for charts: every result, grouped by measure.
outcomesRouter.get('/patients/:id/outcomes', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const rows = db.prepare(`
    SELECT r.id, r.encounter_id, r.value, r.side, r.joint, r.notes, r.recorded_at,
           m.id AS measure_id, m.code, m.name, m.unit, m.direction, m.mcid, m.min_value, m.max_value
    FROM outcome_result r JOIN outcome_measure_definition m ON m.id = r.measure_id
    WHERE r.patient_id = ?
    ORDER BY r.recorded_at
  `).all(id);
  res.json({ results: rows });
});

// Record a measure result at a visit (or outside one).
outcomesRouter.post('/patients/:id/outcomes', (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  const measureId = asInt(b.measure_id);
  if (!measureId) return badRequest(res, 'measure_id is required');
  const value = Number(b.value);
  if (!Number.isFinite(value)) return badRequest(res, 'value must be a number');
  const measure = db.prepare(`SELECT * FROM outcome_measure_definition WHERE id = ?`).get(measureId) as any;
  if (!measure) return badRequest(res, 'Unknown measure');
  if (measure.min_value != null && value < measure.min_value) return badRequest(res, `${measure.code} cannot be below ${measure.min_value}`);
  if (measure.max_value != null && value > measure.max_value) return badRequest(res, `${measure.code} cannot be above ${measure.max_value}`);
  const info = db.prepare(`
    INSERT INTO outcome_result (patient_id, episode_id, encounter_id, measure_id, value, side, joint, notes, recorded_by, recorded_at)
    VALUES (?,?,?,?,?,?,?,?,?, COALESCE(?, datetime('now')))
  `).run(id, b.episode_id ?? null, b.encounter_id ?? null, measureId, value,
    b.side ?? null, b.joint ?? null, b.notes ?? null, req.user!.id, b.recorded_at ?? null);
  audit(req, 'create', 'outcome_result', info.lastInsertRowid, `patient ${id}`);
  res.status(201).json({ id: info.lastInsertRowid });
});

outcomesRouter.delete('/outcomes/results/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const info = db.prepare(`DELETE FROM outcome_result WHERE id = ?`).run(id);
  if (!info.changes) return notFound(res);
  audit(req, 'delete', 'outcome_result', id);
  res.json({ ok: true });
});

// Clinic-wide comparison for one measure: per patient, first score, latest score,
// change, visits used, and whether the change reached MCID. This is the screen
// doctors use to compare across the whole caseload.
outcomesRouter.get('/outcomes/compare', (req, res) => {
  const measureCode = String(req.query.measure ?? '').trim();
  if (!measureCode) return badRequest(res, 'measure is required');
  const measure = db.prepare(`SELECT * FROM outcome_measure_definition WHERE code = ?`).get(measureCode) as any;
  if (!measure) return notFound(res, 'Unknown measure');
  const rows = db.prepare(`
    SELECT p.id AS patient_id, p.mrn, p.given_name, p.family_name, p.is_synthetic,
           COUNT(*) AS readings,
           MIN(r.recorded_at) AS first_at, MAX(r.recorded_at) AS last_at
    FROM outcome_result r JOIN patient p ON p.id = r.patient_id
    WHERE p.clinic_id = ? AND r.measure_id = ?
    GROUP BY p.id HAVING COUNT(*) >= 1
    ORDER BY p.family_name
  `).all(req.user!.clinic_id, measure.id) as any[];
  const firstStmt = db.prepare(`SELECT value FROM outcome_result WHERE patient_id = ? AND measure_id = ? ORDER BY recorded_at ASC LIMIT 1`);
  const lastStmt = db.prepare(`SELECT value FROM outcome_result WHERE patient_id = ? AND measure_id = ? ORDER BY recorded_at DESC LIMIT 1`);
  const dxStmt = db.prepare(`
    SELECT cd.code FROM condition c JOIN code cd ON cd.id = c.code_id
    WHERE c.patient_id = ? AND c.status = 'active' ORDER BY c.is_primary DESC LIMIT 1
  `);
  const out = rows.map((r) => {
    const first = (firstStmt.get(r.patient_id, measure.id) as any)?.value ?? null;
    const last = (lastStmt.get(r.patient_id, measure.id) as any)?.value ?? null;
    const rawChange = first != null && last != null ? last - first : null;
    // Improvement is sign-adjusted so positive always means "better".
    const improvement = rawChange == null ? null : (measure.direction === 'higher_better' ? rawChange : -rawChange);
    return {
      patient_id: r.patient_id, mrn: r.mrn,
      name: `${r.given_name} ${r.family_name}`, is_synthetic: !!r.is_synthetic,
      primary_diagnosis: (dxStmt.get(r.patient_id) as any)?.code ?? null,
      readings: r.readings, first, last, improvement,
      mcid_reached: measure.mcid != null && improvement != null ? improvement >= measure.mcid : null,
    };
  });
  const withChange = out.filter((o) => o.improvement != null);
  const avg = withChange.length
    ? Math.round((withChange.reduce((s, o) => s + (o.improvement ?? 0), 0) / withChange.length) * 10) / 10
    : null;
  const mcidShare = measure.mcid != null && withChange.length
    ? Math.round((withChange.filter((o) => o.mcid_reached).length / withChange.length) * 100)
    : null;
  res.json({ measure, patients: out, summary: { patients: out.length, avg_improvement: avg, mcid_share: mcidShare } });
});

// --- Goals: a measure, a baseline and a target, so progress is computable ------
outcomesRouter.get('/patients/:id/goals', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const rows = db.prepare(`
    SELECT g.*, m.code AS measure_code, m.name AS measure_name, m.unit, m.direction,
           (SELECT r.value FROM outcome_result r
             WHERE r.patient_id = g.patient_id AND r.measure_id = g.measure_id
             ORDER BY r.recorded_at DESC LIMIT 1) AS latest
    FROM goal g LEFT JOIN outcome_measure_definition m ON m.id = g.measure_id
    WHERE g.patient_id = ? ORDER BY (g.status = 'open') DESC, g.created_at DESC
  `).all(id);
  res.json({ goals: rows });
});

outcomesRouter.post('/patients/:id/goals', (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  if (!b.title) return badRequest(res, 'title is required');
  const patient = db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id);
  if (!patient) return notFound(res, 'Patient not found');
  if (b.measure_id && !asInt(b.measure_id)) return badRequest(res, 'Bad measure_id');
  const info = db.prepare(`
    INSERT INTO goal (patient_id, episode_id, measure_id, title, baseline, target, due_date, note)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(id, b.episode_id ?? null, b.measure_id ?? null, String(b.title).trim(),
    b.baseline ?? null, b.target ?? null, b.due_date ?? null, b.note ?? null);
  audit(req, 'create', 'goal', info.lastInsertRowid, `patient ${id}`);
  res.status(201).json({ id: info.lastInsertRowid });
});

outcomesRouter.patch('/goals/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const b = req.body ?? {};
  const sets: string[] = []; const vals: unknown[] = [];
  for (const f of ['title','baseline','target','due_date','note','episode_id','measure_id'] as const) {
    if (f in b) { sets.push(`${f} = ?`); vals.push(b[f]); }
  }
  if ('status' in b) {
    if (!['open','met','not_met','cancelled'].includes(b.status)) return badRequest(res, 'Bad status');
    sets.push('status = ?'); vals.push(b.status);
  }
  if (!sets.length) return badRequest(res, 'Nothing to update');
  const info = db.prepare(`
    UPDATE goal SET ${sets.join(', ')} WHERE id = ?
      AND patient_id IN (SELECT id FROM patient WHERE clinic_id = ?)
  `).run(...vals, id, req.user!.clinic_id);
  if (!info.changes) return notFound(res);
  audit(req, 'update', 'goal', id);
  res.json({ ok: true });
});

// --- Re-assessment cadence: which measures are due at this visit --------------
// A measure counts as part of this patient's plan once it has a reading. From then on
// the cadence applies. A measure with no reading yet is only suggested at the first
// visit, when the baseline is set.
outcomesRouter.get('/patients/:id/reassessment-due', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const visits = (db.prepare(`SELECT COUNT(*) AS n FROM encounter WHERE patient_id = ? AND status = 'signed'`)
    .get(id) as any).n as number;
  const rows = db.prepare(`
    SELECT m.code, m.name, r.every_n_visits, r.at_discharge,
           (SELECT COUNT(*) FROM outcome_result o WHERE o.patient_id = ? AND o.measure_id = m.id) AS readings,
           (SELECT MAX(o.recorded_at) FROM outcome_result o WHERE o.patient_id = ? AND o.measure_id = m.id) AS last_at
    FROM reassessment_rule r JOIN outcome_measure_definition m ON m.id = r.measure_id
  `).all(id, id) as any[];
  const due = rows.filter((r) => {
    if (r.readings === 0) return false;
    if (!r.every_n_visits) return false;
    return visits >= (r.readings + 1) * r.every_n_visits;
  });
  const baseline_missing = visits <= 1 ? rows.filter((r) => r.readings === 0).map((r) => r.code) : [];
  res.json({ visits, due, baseline_missing, all: rows });
});
