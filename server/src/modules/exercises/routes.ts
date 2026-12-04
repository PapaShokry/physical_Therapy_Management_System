import { Router } from 'express';
import { db } from '../../db/connection.js';
import { asInt, notFound } from '../../lib/http.js';

export const exercisesRouter = Router();

// Library grid: filter by region, category or free text.
exercisesRouter.get('/', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const region = String(req.query.region ?? '').trim();
  const category = String(req.query.category ?? '').trim();
  const like = `%${q}%`;
  const rows = db.prepare(`
    SELECT id, name, category, body_region, difficulty, equipment, description, default_dose, svg
    FROM exercise
    WHERE (? = '' OR name LIKE ? OR description LIKE ?)
      AND (? = '' OR body_region = ?)
      AND (? = '' OR category = ?)
    ORDER BY body_region, name
  `).all(q, like, like, region, region, category, category);
  res.json({ exercises: rows });
});

exercisesRouter.get('/filters', (_req, res) => {
  const regions = db.prepare(`SELECT DISTINCT body_region AS v FROM exercise ORDER BY v`).all().map((r: any) => r.v);
  const categories = db.prepare(`SELECT DISTINCT category AS v FROM exercise ORDER BY v`).all().map((r: any) => r.v);
  res.json({ regions, categories });
});

// Full detail for patient education (includes steps, precautions, illustration).
exercisesRouter.get('/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return notFound(res);
  const row = db.prepare(`SELECT * FROM exercise WHERE id = ?`).get(id);
  if (!row) return notFound(res);
  res.json({ exercise: row });
});
