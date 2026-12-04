import { Router } from 'express';
import { db } from '../../db/connection.js';

export const dashboardRouter = Router();

dashboardRouter.get('/', (req, res) => {
  const c = req.user!.clinic_id;
  const one = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as any)?.n ?? 0;
  const clinical = req.user!.role !== 'frontdesk';
  res.json({
    active_patients: one(`SELECT COUNT(*) n FROM patient WHERE clinic_id = ? AND status = 'active'`, c),
    active_episodes: one(`SELECT COUNT(*) n FROM episode_of_care e JOIN patient p ON p.id = e.patient_id WHERE p.clinic_id = ? AND e.status = 'active'`, c),
    visits_this_week: one(`SELECT COUNT(*) n FROM encounter e JOIN patient p ON p.id = e.patient_id WHERE p.clinic_id = ? AND e.encounter_date >= datetime('now', '-7 days')`, c),
    unsigned_notes: !clinical ? 0 : one(`SELECT COUNT(*) n FROM encounter e JOIN patient p ON p.id = e.patient_id WHERE p.clinic_id = ? AND e.status = 'draft'`, c),
    recent_patients: db.prepare(`
      SELECT id, mrn, given_name, family_name, is_synthetic, created_at
      FROM patient WHERE clinic_id = ? ORDER BY created_at DESC LIMIT 5`).all(c),
    outcome_coverage: !clinical ? [] : db.prepare(`
      SELECT m.code, COUNT(r.id) AS readings, COUNT(DISTINCT r.patient_id) AS patients
      FROM outcome_measure_definition m
      LEFT JOIN outcome_result r ON r.measure_id = m.id
        AND r.patient_id IN (SELECT id FROM patient WHERE clinic_id = ?)
      GROUP BY m.id ORDER BY readings DESC LIMIT 8`).all(c),
  });
});
