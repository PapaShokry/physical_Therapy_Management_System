import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';

export const encountersRouter = Router();

// Create a visit for a patient.
encountersRouter.post('/patients/:id/encounters', (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  if (!b.encounter_date) return badRequest(res, 'encounter_date is required');
  if (b.type && !['evaluation','followup','reassessment','discharge'].includes(b.type)) {
    return badRequest(res, 'Bad visit type');
  }
  const patient = db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id);
  if (!patient) return notFound(res, 'Patient not found');
  const info = db.prepare(`
    INSERT INTO encounter (patient_id, episode_id, practitioner_id, encounter_date, type, status)
    VALUES (?,?,?,?,?, 'draft')
  `).run(id, b.episode_id ?? null, req.user!.id, b.encounter_date, b.type ?? 'followup');
  audit(req, 'create', 'encounter', info.lastInsertRowid, `patient ${id}`);
  res.status(201).json({ id: info.lastInsertRowid });
});

// One visit: SOAP sections, diagnoses addressed, outcome results recorded.
encountersRouter.get('/encounters/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const encounter = db.prepare(`
    SELECT e.*, u.full_name AS practitioner
    FROM encounter e LEFT JOIN user_account u ON u.id = e.practitioner_id
    JOIN patient p ON p.id = e.patient_id
    WHERE e.id = ? AND p.clinic_id = ?
  `).get(id, req.user!.clinic_id) as any;
  if (!encounter) return notFound(res, 'Visit not found');
  audit(req, 'read', 'encounter', id);
  const diagnoses = db.prepare(`
    SELECT c.id AS condition_id, cd.code, cd.display, c.laterality, ed.is_primary
    FROM encounter_diagnosis ed
    JOIN condition c ON c.id = ed.condition_id
    JOIN code cd ON cd.id = c.code_id
    WHERE ed.encounter_id = ? ORDER BY ed.is_primary DESC
  `).all(id);
  const outcomes = db.prepare(`
    SELECT r.id, m.code AS measure, m.name AS measure_name, r.value, m.unit, r.side, r.joint, r.notes
    FROM outcome_result r JOIN outcome_measure_definition m ON m.id = r.measure_id
    WHERE r.encounter_id = ? ORDER BY m.code
  `).all(id);
  const interventions = db.prepare(`
    SELECT ip.id, ip.minutes, ip.units, i.name, i.code, i.category,
           (SELECT name FROM payer WHERE id = ip.payer_id) AS payer
    FROM intervention_performed ip JOIN intervention i ON i.id = ip.intervention_id
    WHERE ip.encounter_id = ? ORDER BY ip.id
  `).all(id);
  res.json({ encounter, diagnoses, outcomes, interventions });
});

encountersRouter.patch('/encounters/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const b = req.body ?? {};
  const sets: string[] = []; const vals: unknown[] = [];
  for (const f of ['encounter_date','type','episode_id','note_subjective','note_objective','note_assessment','note_plan'] as const) {
    if (f in b) { sets.push(`${f} = ?`); vals.push(b[f]); }
  }
  if ('status' in b) {
    if (!['draft','signed','cancelled'].includes(b.status)) return badRequest(res, 'Bad status');
    sets.push('status = ?'); vals.push(b.status);
  }
  if (!sets.length) return badRequest(res, 'Nothing to update');
  // Signed notes are locked; edits after signing happen through addenda (later module).
  const current = db.prepare(`SELECT status FROM encounter WHERE id = ?`).get(id) as any;
  if (!current) return notFound(res, 'Visit not found');
  if (current.status === 'signed' && sets.some((s) => s.startsWith('note_'))) {
    return badRequest(res, 'This note is signed and locked. Corrections are addenda.');
  }
  db.prepare(`UPDATE encounter SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
  audit(req, 'update', 'encounter', id);
  res.json({ ok: true });
});

// Link / unlink a diagnosis on a visit.
encountersRouter.post('/encounters/:id/diagnoses', (req, res) => {
  const id = asInt(req.params.id);
  const conditionId = asInt(req.body?.condition_id);
  if (!id || !conditionId) return badRequest(res, 'condition_id is required');
  const enc = db.prepare(`SELECT patient_id FROM encounter WHERE id = ?`).get(id) as any;
  if (!enc) return notFound(res, 'Visit not found');
  const cond = db.prepare(`SELECT id FROM condition WHERE id = ? AND patient_id = ?`).get(conditionId, enc.patient_id);
  if (!cond) return badRequest(res, 'Diagnosis does not belong to this patient');
  db.prepare(`INSERT OR REPLACE INTO encounter_diagnosis (encounter_id, condition_id, is_primary) VALUES (?,?,?)`)
    .run(id, conditionId, req.body?.is_primary ? 1 : 0);
  audit(req, 'create', 'encounter_diagnosis', `${id}/${conditionId}`);
  res.status(201).json({ ok: true });
});

encountersRouter.delete('/encounters/:id/diagnoses/:conditionId', (req, res) => {
  const id = asInt(req.params.id);
  const conditionId = asInt(req.params.conditionId);
  if (!id || !conditionId) return badRequest(res, 'Bad id');
  db.prepare(`DELETE FROM encounter_diagnosis WHERE encounter_id = ? AND condition_id = ?`).run(id, conditionId);
  audit(req, 'delete', 'encounter_diagnosis', `${id}/${conditionId}`);
  res.json({ ok: true });
});
