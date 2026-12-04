import { Router } from 'express';
import { db } from '../../db/connection.js';
import { asInt } from '../../lib/http.js';

export const codesRouter = Router();

// Search codes by code fragment or term. Exact and prefix code matches rank first,
// then codes common in physiotherapy, then the rest. q='' lists the PT quick set.
codesRouter.get('/search', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const limit = Math.min(Number(req.query.limit ?? 25) || 25, 100);
  const system = String(req.query.system ?? 'ICD-10-CM');
  if (!q) {
    const rows = db.prepare(`
      SELECT c.id, c.code, c.display, c.chapter FROM code c
      JOIN code_system s ON s.id = c.system_id
      WHERE s.name = ? AND c.pt_common >= 2
      ORDER BY c.code LIMIT ?
    `).all(system, limit);
    return res.json({ codes: rows });
  }
  const norm = q.replace(/[.\s]/g, '').toUpperCase();
  const isCodeLike = /^[A-Z0-9]{2,7}$/.test(norm);
  let rows;
  if (isCodeLike) {
    rows = db.prepare(`
      SELECT c.id, c.code, c.display, c.chapter,
             (CASE WHEN c.code = ? THEN 0
                   WHEN c.code LIKE ? THEN 1
                   ELSE 2 END) AS code_rank
      FROM code c JOIN code_system s ON s.id = c.system_id
      WHERE s.name = ? AND (c.code LIKE ? OR c.id IN (
        SELECT rowid FROM code_fts WHERE code_fts MATCH ?
      ))
      ORDER BY code_rank, c.pt_common DESC, length(c.code), c.code
      LIMIT ?
    `).all(norm, `${norm}%`, system, `${norm}%`, `"${q.replace(/"/g, '')}"*`, limit);
  } else {
    rows = db.prepare(`
      SELECT c.id, c.code, c.display, c.chapter, rank
      FROM code_fts f JOIN code c ON c.id = f.rowid
      JOIN code_system s ON s.id = c.system_id
      WHERE code_fts MATCH ? AND s.name = ?
      ORDER BY c.pt_common DESC, (c.code GLOB '*[DS]') ASC, rank
      LIMIT ?
    `).all(q.split(/\s+/).map((t) => `"${t.replace(/"/g, '')}"*`).join(' '), system, limit);
  }
  res.json({ codes: rows });
});

// Code systems installed and their sizes.
codesRouter.get('/systems', (_req, res) => {
  const rows = db.prepare(`
    SELECT s.id, s.name, s.version, s.effective_from, COUNT(c.id) AS codes
    FROM code_system s LEFT JOIN code c ON c.system_id = s.id
    GROUP BY s.id ORDER BY s.name
  `).all();
  res.json({ systems: rows });
});

// Clinic-wide code query: every diagnosis code in use, with patient and visit counts.
codesRouter.get('/usage', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const like = `%${q}%`;
  const rows = db.prepare(`
    SELECT cd.code, cd.display, cd.chapter,
           COUNT(DISTINCT c.patient_id) AS patients,
           COUNT(DISTINCT c.id) AS diagnoses,
           (SELECT COUNT(*) FROM encounter_diagnosis ed
              JOIN condition c2 ON c2.id = ed.condition_id
             WHERE c2.code_id = c.code_id) AS visits_linked
    FROM condition c JOIN code cd ON cd.id = c.code_id
    JOIN patient p ON p.id = c.patient_id
    WHERE p.clinic_id = ? AND (? = '' OR cd.code LIKE ? OR cd.display LIKE ?)
    GROUP BY c.code_id
    ORDER BY patients DESC, cd.code
    LIMIT 300
  `).all(req.user!.clinic_id, q, like, like);
  res.json({ usage: rows });
});

// One code: which patients carry it and on which visits it was addressed.
codesRouter.get('/usage/:code', (req, res) => {
  const rows = db.prepare(`
    SELECT p.id AS patient_id, p.mrn, p.given_name, p.family_name,
           c.id AS condition_id, c.status, c.laterality, c.onset_date,
           (SELECT COUNT(*) FROM encounter_diagnosis ed WHERE ed.condition_id = c.id) AS visits_linked
    FROM condition c
    JOIN code cd ON cd.id = c.code_id
    JOIN patient p ON p.id = c.patient_id
    WHERE p.clinic_id = ? AND cd.code = ?
    ORDER BY p.family_name
  `).all(req.user!.clinic_id, req.params.code);
  res.json({ patients: rows });
});
