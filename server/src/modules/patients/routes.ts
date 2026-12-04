import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';

export const patientsRouter = Router();

function nextMrn(clinicId: number): string {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM patient WHERE clinic_id = ?`).get(clinicId) as any;
  return `PT-${String(row.n + 1).padStart(5, '0')}`;
}

// List + search patients. q matches name, phone, MRN or national ID.
patientsRouter.get('/', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const like = `%${q}%`;
  const rows = db.prepare(`
    SELECT p.id, p.mrn, p.given_name, p.family_name, p.arabic_name, p.dob, p.sex, p.phone,
           p.alerts, p.is_synthetic, p.status,
           (SELECT COUNT(*) FROM episode_of_care e WHERE e.patient_id = p.id AND e.status = 'active') AS active_episodes,
           (SELECT MAX(encounter_date) FROM encounter en WHERE en.patient_id = p.id) AS last_visit
    FROM patient p
    WHERE p.clinic_id = ? AND p.status != 'merged'
      AND (? = '' OR p.given_name || ' ' || p.family_name LIKE ? OR p.arabic_name LIKE ?
           OR p.phone LIKE ? OR p.mrn LIKE ? OR p.national_id LIKE ?)
    ORDER BY p.family_name, p.given_name
    LIMIT 200
  `).all(req.user!.clinic_id, q, like, like, like, like, like);
  res.json({ patients: rows });
});

patientsRouter.post('/', (req, res) => {
  const b = req.body ?? {};
  if (!b.given_name || !b.family_name) return badRequest(res, 'Given and family name are required');
  if (b.sex && !['male', 'female'].includes(b.sex)) return badRequest(res, 'sex must be male or female');
  const info = db.prepare(`
    INSERT INTO patient (clinic_id, mrn, given_name, family_name, arabic_name, dob, sex, phone, email,
                         national_id, address, emergency_contact, alerts, preferred_language, is_synthetic)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)
  `).run(req.user!.clinic_id, nextMrn(req.user!.clinic_id), b.given_name.trim(), b.family_name.trim(),
    b.arabic_name ?? null, b.dob ?? null, b.sex ?? null, b.phone ?? null, b.email ?? null,
    b.national_id ?? null, b.address ?? null, b.emergency_contact ?? null, b.alerts ?? null,
    b.preferred_language ?? 'en');
  audit(req, 'create', 'patient', info.lastInsertRowid);
  res.status(201).json({ id: info.lastInsertRowid });
});

// Full patient chart: header facts, episodes, diagnoses, visits.
patientsRouter.get('/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const patient = db.prepare(`SELECT * FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id) as any;
  if (!patient) return notFound(res, 'Patient not found');
  audit(req, 'read', 'patient', id);
  // Front desk sees demographics only; the clinical record stays with clinicians.
  if (req.user!.role === 'frontdesk') return res.json({ patient, episodes: [], diagnoses: [], encounters: [], restricted: true });
  const episodes = db.prepare(`SELECT * FROM episode_of_care WHERE patient_id = ? ORDER BY start_date DESC`).all(id);
  const diagnoses = db.prepare(`
    SELECT c.id, c.laterality, c.onset_date, c.status, c.is_primary, c.episode_id,
           cd.code, cd.display, cd.chapter
    FROM condition c JOIN code cd ON cd.id = c.code_id
    WHERE c.patient_id = ?
    ORDER BY c.is_primary DESC, c.created_at DESC
  `).all(id);
  const encounters = db.prepare(`
    SELECT e.id, e.encounter_date, e.type, e.status, u.full_name AS practitioner, e.episode_id,
           (SELECT COUNT(*) FROM encounter_diagnosis ed WHERE ed.encounter_id = e.id) AS diagnosis_count
    FROM encounter e LEFT JOIN user_account u ON u.id = e.practitioner_id
    WHERE e.patient_id = ? ORDER BY e.encounter_date DESC LIMIT 100
  `).all(id);
  res.json({ patient, episodes, diagnoses, encounters });
});

patientsRouter.patch('/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const fields = ['given_name','family_name','arabic_name','dob','sex','phone','email','national_id',
                  'address','emergency_contact','alerts','preferred_language','status'] as const;
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const f of fields) {
    if (f in (req.body ?? {})) { sets.push(`${f} = ?`); vals.push(req.body[f]); }
  }
  if (!sets.length) return badRequest(res, 'Nothing to update');
  const info = db.prepare(`UPDATE patient SET ${sets.join(', ')} WHERE id = ? AND clinic_id = ?`)
    .run(...vals, id, req.user!.clinic_id);
  if (!info.changes) return notFound(res, 'Patient not found');
  audit(req, 'update', 'patient', id);
  res.json({ ok: true });
});

// Episodes
patientsRouter.post('/:id/episodes', (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  if (!b.title || !b.start_date) return badRequest(res, 'title and start_date are required');
  const patient = db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id);
  if (!patient) return notFound(res, 'Patient not found');
  const info = db.prepare(`
    INSERT INTO episode_of_care (patient_id, title, referring_doctor, start_date, status)
    VALUES (?,?,?,?, 'active')
  `).run(id, b.title.trim(), b.referring_doctor ?? null, b.start_date);
  audit(req, 'create', 'episode_of_care', info.lastInsertRowid, `patient ${id}`);
  res.status(201).json({ id: info.lastInsertRowid });
});

// Diagnoses (conditions) on the patient problem list.
patientsRouter.post('/:id/diagnoses', (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  const codeId = asInt(b.code_id);
  if (!codeId) return badRequest(res, 'code_id is required');
  if (b.laterality && !['left','right','bilateral'].includes(b.laterality)) return badRequest(res, 'Bad laterality');
  const code = db.prepare(`SELECT id FROM code WHERE id = ?`).get(codeId);
  if (!code) return badRequest(res, 'Unknown code');
  const patient = db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id);
  if (!patient) return notFound(res, 'Patient not found');
  const dup = db.prepare(`SELECT id FROM condition WHERE patient_id = ? AND code_id = ? AND status = 'active' AND laterality IS NOT DISTINCT FROM ?`)
    .get(id, codeId, b.laterality ?? null);
  if (dup) return badRequest(res, 'That diagnosis is already on the list');
  const info = db.prepare(`
    INSERT INTO condition (patient_id, episode_id, code_id, laterality, onset_date, status, is_primary, recorded_by)
    VALUES (?,?,?,?,?, 'active', ?, ?)
  `).run(id, b.episode_id ?? null, codeId, b.laterality ?? null, b.onset_date ?? null,
    b.is_primary ? 1 : 0, req.user!.id);
  audit(req, 'create', 'condition', info.lastInsertRowid, `patient ${id}`);
  res.status(201).json({ id: info.lastInsertRowid });
});

patientsRouter.delete('/:id/diagnoses/:conditionId', (req, res) => {
  const id = asInt(req.params.id);
  const cid = asInt(req.params.conditionId);
  if (!id || !cid) return badRequest(res, 'Bad id');
  const info = db.prepare(`DELETE FROM condition WHERE id = ? AND patient_id = ?`).run(cid, id);
  if (!info.changes) return notFound(res, 'Diagnosis not found');
  audit(req, 'delete', 'condition', cid, `patient ${id}`);
  res.json({ ok: true });
});

patientsRouter.patch('/:id/diagnoses/:conditionId', (req, res) => {
  const id = asInt(req.params.id);
  const cid = asInt(req.params.conditionId);
  if (!id || !cid) return badRequest(res, 'Bad id');
  const b = req.body ?? {};
  const sets: string[] = []; const vals: unknown[] = [];
  for (const f of ['laterality','onset_date','status','episode_id'] as const) {
    if (f in b) { sets.push(`${f} = ?`); vals.push(b[f]); }
  }
  if ('is_primary' in b) { sets.push('is_primary = ?'); vals.push(b.is_primary ? 1 : 0); }
  if (!sets.length) return badRequest(res, 'Nothing to update');
  const info = db.prepare(`UPDATE condition SET ${sets.join(', ')} WHERE id = ? AND patient_id = ?`).run(...vals, cid, id);
  if (!info.changes) return notFound(res, 'Diagnosis not found');
  audit(req, 'update', 'condition', cid);
  res.json({ ok: true });
});

// --- Per-visit patient feedback (1 to 5); a low score is flagged for follow-up ---
patientsRouter.get('/:id/feedback', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const rows = db.prepare(`
    SELECT f.*, e.encounter_date FROM feedback f
    LEFT JOIN encounter e ON e.id = f.encounter_id
    WHERE f.patient_id = ? ORDER BY f.created_at DESC
  `).all(id);
  res.json({ feedback: rows });
});

patientsRouter.post('/:id/feedback', (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  const score = Number(b.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) return badRequest(res, 'score must be a whole number from 1 to 5');
  const patient = db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id);
  if (!patient) return notFound(res, 'Patient not found');
  const info = db.prepare(`INSERT INTO feedback (patient_id, encounter_id, score, comment, needs_follow_up, created_by)
                           VALUES (?,?,?,?,?,?)`)
    .run(id, b.encounter_id ?? null, score, b.comment ?? null, score <= 3 ? 1 : 0, req.user!.id);
  audit(req, 'create', 'feedback', info.lastInsertRowid, `patient ${id}`);
  res.status(201).json({ id: info.lastInsertRowid, needs_follow_up: score <= 3 });
});

// Clinic-wide: feedback that needs a person to act on it.
patientsRouter.get('/-/feedback/open', (req, res) => {
  const rows = db.prepare(`
    SELECT f.id, f.score, f.comment, f.created_at, p.id AS patient_id, p.given_name, p.family_name
    FROM feedback f JOIN patient p ON p.id = f.patient_id
    WHERE p.clinic_id = ? AND f.needs_follow_up = 1
    ORDER BY f.created_at DESC LIMIT 100
  `).all(req.user!.clinic_id);
  res.json({ feedback: rows });
});
