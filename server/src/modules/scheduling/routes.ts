import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';

export const schedulingRouter = Router();

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const STATUSES = ['scheduled', 'arrived', 'completed', 'no_show', 'cancelled'];
const TYPES = ['evaluation', 'followup', 'reassessment', 'discharge'];
// Statuses that still occupy the practitioner's time.
const BUSY = `('scheduled','arrived')`;

// An appointment overlaps another when each starts before the other ends.
export function findConflicts(clinicId: number, practitionerId: number, start: string, end: string, ignoreId = 0) {
  return db.prepare(`
    SELECT a.id, a.starts_at, a.ends_at, p.given_name || ' ' || p.family_name AS patient
    FROM appointment a JOIN patient p ON p.id = a.patient_id
    WHERE a.clinic_id = ? AND a.practitioner_id = ? AND a.status IN ${BUSY}
      AND a.id != ? AND a.starts_at < ? AND a.ends_at > ?
    ORDER BY a.starts_at
  `).all(clinicId, practitionerId, ignoreId, end, start);
}

schedulingRouter.get('/practitioners', (req, res) => {
  const rows = db.prepare(`
    SELECT id, full_name, role FROM user_account
    WHERE clinic_id = ? AND active = 1 AND role IN ('owner','doctor') ORDER BY full_name
  `).all(req.user!.clinic_id);
  res.json({ practitioners: rows });
});

// Calendar window. from/to are YYYY-MM-DD, inclusive of both days.
schedulingRouter.get('/appointments', (req, res) => {
  const from = String(req.query.from ?? '');
  const to = String(req.query.to ?? from);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return badRequest(res, 'from and to must be YYYY-MM-DD');
  const pract = asInt(req.query.practitioner_id);
  const rows = db.prepare(`
    SELECT a.*, p.given_name, p.family_name, p.mrn, p.is_synthetic, u.full_name AS practitioner
    FROM appointment a
    JOIN patient p ON p.id = a.patient_id
    JOIN user_account u ON u.id = a.practitioner_id
    WHERE a.clinic_id = ? AND a.starts_at >= ? AND a.starts_at < ?
      AND (? IS NULL OR a.practitioner_id = ?)
    ORDER BY a.starts_at
  `).all(req.user!.clinic_id, from + 'T00:00', to + 'T23:59:59', pract, pract);
  audit(req, 'read', 'appointment', 0, `${from}..${to}`);
  res.json({ appointments: rows });
});

schedulingRouter.post('/appointments', (req, res) => {
  const b = req.body ?? {};
  const patientId = asInt(b.patient_id);
  const practId = asInt(b.practitioner_id) ?? req.user!.id;
  if (!patientId) return badRequest(res, 'patient_id is required');
  if (!TIME.test(b.starts_at ?? '') || !TIME.test(b.ends_at ?? '')) return badRequest(res, 'starts_at and ends_at must be YYYY-MM-DDTHH:MM');
  if (b.ends_at <= b.starts_at) return badRequest(res, 'ends_at must be after starts_at');
  if (b.visit_type && !TYPES.includes(b.visit_type)) return badRequest(res, 'Bad visit type');
  const clinic = req.user!.clinic_id;
  if (!db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(patientId, clinic)) return notFound(res, 'Patient not found');
  if (!db.prepare(`SELECT id FROM user_account WHERE id = ? AND clinic_id = ? AND active = 1`).get(practId, clinic)) return badRequest(res, 'Unknown practitioner');
  const conflicts = findConflicts(clinic, practId, b.starts_at, b.ends_at);
  if (conflicts.length && !b.allow_overlap) {
    return res.status(409).json({ error: 'Practitioner is already booked in that time', conflicts });
  }
  const info = db.prepare(`
    INSERT INTO appointment (clinic_id, patient_id, practitioner_id, starts_at, ends_at, visit_type, room, notes, created_by)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(clinic, patientId, practId, b.starts_at, b.ends_at, b.visit_type ?? 'followup', b.room ?? null, b.notes ?? null, req.user!.id);
  audit(req, 'create', 'appointment', info.lastInsertRowid, `patient ${patientId}`);
  res.status(201).json({ id: info.lastInsertRowid });
});

schedulingRouter.patch('/appointments/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const clinic = req.user!.clinic_id;
  const cur = db.prepare(`SELECT * FROM appointment WHERE id = ? AND clinic_id = ?`).get(id, clinic) as any;
  if (!cur) return notFound(res, 'Appointment not found');
  const b = req.body ?? {};
  const next = {
    starts_at: b.starts_at ?? cur.starts_at,
    ends_at: b.ends_at ?? cur.ends_at,
    practitioner_id: asInt(b.practitioner_id) ?? cur.practitioner_id,
    status: b.status ?? cur.status,
    visit_type: b.visit_type ?? cur.visit_type,
    room: b.room ?? cur.room,
    notes: b.notes ?? cur.notes,
  };
  if (!TIME.test(next.starts_at) || !TIME.test(next.ends_at)) return badRequest(res, 'Bad time format');
  if (next.ends_at <= next.starts_at) return badRequest(res, 'ends_at must be after starts_at');
  if (!STATUSES.includes(next.status)) return badRequest(res, 'Bad status');
  if (!TYPES.includes(next.visit_type)) return badRequest(res, 'Bad visit type');
  if (['scheduled', 'arrived'].includes(next.status)) {
    const conflicts = findConflicts(clinic, next.practitioner_id, next.starts_at, next.ends_at, id);
    if (conflicts.length && !b.allow_overlap) return res.status(409).json({ error: 'Practitioner is already booked in that time', conflicts });
  }
  db.prepare(`UPDATE appointment SET starts_at=?, ends_at=?, practitioner_id=?, status=?, visit_type=?, room=?, notes=? WHERE id=?`)
    .run(next.starts_at, next.ends_at, next.practitioner_id, next.status, next.visit_type, next.room, next.notes, id);
  audit(req, 'update', 'appointment', id, next.status);
  res.json({ ok: true });
});

// Check-in opens the visit note (a draft encounter) and links it to the appointment.
schedulingRouter.post('/appointments/:id/check-in', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const a = db.prepare(`SELECT * FROM appointment WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id) as any;
  if (!a) return notFound(res, 'Appointment not found');
  if (a.encounter_id) return res.json({ encounter_id: a.encounter_id, already: true });
  if (['cancelled', 'no_show'].includes(a.status)) return badRequest(res, `Cannot check in a ${a.status} appointment`);
  const ep = db.prepare(`SELECT id FROM episode_of_care WHERE patient_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`).get(a.patient_id) as any;
  const tx = db.transaction(() => {
    const enc = db.prepare(`
      INSERT INTO encounter (patient_id, episode_id, practitioner_id, encounter_date, type, status)
      VALUES (?,?,?,?,?, 'draft')
    `).run(a.patient_id, ep?.id ?? null, a.practitioner_id, a.starts_at, a.visit_type).lastInsertRowid as number;
    db.prepare(`UPDATE appointment SET status='arrived', encounter_id=? WHERE id=?`).run(enc, id);
    return enc;
  });
  const encId = tx();
  audit(req, 'create', 'encounter', encId, `check-in appointment ${id}`);
  res.status(201).json({ encounter_id: encId });
});

// Patients with an active episode and no future appointment: the follow-up gap list.
schedulingRouter.get('/appointments/unbooked', (req, res) => {
  const rows = db.prepare(`
    SELECT p.id, p.given_name, p.family_name, p.mrn,
           (SELECT MAX(encounter_date) FROM encounter e WHERE e.patient_id = p.id) AS last_visit
    FROM patient p
    WHERE p.clinic_id = ?
      AND EXISTS (SELECT 1 FROM episode_of_care ep WHERE ep.patient_id = p.id AND ep.status = 'active')
      AND NOT EXISTS (SELECT 1 FROM appointment a WHERE a.patient_id = p.id AND a.status IN ${BUSY} AND a.starts_at >= strftime('%Y-%m-%dT%H:%M','now'))
    ORDER BY last_visit
  `).all(req.user!.clinic_id);
  res.json({ patients: rows });
});
