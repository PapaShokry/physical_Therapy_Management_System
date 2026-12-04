import { Router } from 'express';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, dataDir } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';

export const documentsRouter = Router();

const storeDir = path.join(dataDir, 'documents');
const DOC_TYPES = ['imaging','lab','referral','letter','consent','report','photo','insurance','invoice','other'];
const TARGET_TYPES = ['episode','encounter','condition','goal'];
const MAX_BYTES = 20 * 1024 * 1024;

function storePath(key: string) { return path.join(storeDir, key); }

// Upload one document. The body carries base64 bytes so the flow works without a
// multipart dependency; the original is stored untouched under its SHA-256.
// `text` may carry text extracted by the uploader (a PDF text layer, or OCR run
// elsewhere); it is indexed for search and never replaces the original.
documentsRouter.post('/', (req, res) => {
  const b = req.body ?? {};
  const patientId = asInt(b.patient_id);
  if (!patientId) return badRequest(res, 'patient_id is required');
  if (!b.title || !b.filename) return badRequest(res, 'title and filename are required');
  if (b.type && !DOC_TYPES.includes(b.type)) return badRequest(res, `type must be one of ${DOC_TYPES.join(', ')}`);
  if (typeof b.content_base64 !== 'string' || !b.content_base64.length) return badRequest(res, 'content_base64 is required');
  const patient = db.prepare(`SELECT id FROM patient WHERE id = ? AND clinic_id = ?`).get(patientId, req.user!.clinic_id);
  if (!patient) return notFound(res, 'Patient not found');
  const bytes = Buffer.from(b.content_base64, 'base64');
  if (bytes.length === 0) return badRequest(res, 'Empty file');
  if (bytes.length > MAX_BYTES) return badRequest(res, 'File is larger than 20 MB');

  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const ext = (path.extname(String(b.filename)) || '').toLowerCase().replace(/[^.a-z0-9]/g, '');
  const key = `${sha256}${ext}`;
  fs.mkdirSync(storeDir, { recursive: true });
  if (!fs.existsSync(storePath(key))) fs.writeFileSync(storePath(key), bytes, { mode: 0o600 });

  const info = db.prepare(`
    INSERT INTO document (clinic_id, patient_id, type, title, doc_date, source, filename, mime_type,
                          byte_size, sha256, storage_key, pages, language, uploaded_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(req.user!.clinic_id, patientId, b.type ?? 'other', String(b.title).trim(),
    b.doc_date ?? null, b.source ?? null, String(b.filename), String(b.mime_type ?? 'application/octet-stream'),
    bytes.length, sha256, key, b.pages ?? null, b.language ?? null, req.user!.id);

  if (typeof b.text === 'string' && b.text.trim()) {
    const addText = db.prepare(`INSERT INTO document_text (document_id, page, text, confidence) VALUES (?,?,?,?)`);
    addText.run(info.lastInsertRowid, 1, b.text, b.confidence ?? null);
    db.exec(`INSERT INTO document_text_fts(document_text_fts) VALUES('rebuild')`);
  }
  audit(req, 'create', 'document', info.lastInsertRowid, `patient ${patientId}`);
  res.status(201).json({ id: info.lastInsertRowid, sha256, byte_size: bytes.length });
});

// Documents for a patient, newest first.
documentsRouter.get('/', (req, res) => {
  const patientId = asInt(req.query.patient_id);
  if (!patientId) return badRequest(res, 'patient_id is required');
  const type = String(req.query.type ?? '').trim();
  const rows = db.prepare(`
    SELECT d.id, d.type, d.title, d.doc_date, d.source, d.filename, d.mime_type, d.byte_size,
           d.review_status, d.created_at,
           (SELECT GROUP_CONCAT(cd.code || ' ' || cd.display, '; ')
              FROM document_link dl JOIN condition c ON c.id = dl.target_id JOIN code cd ON cd.id = c.code_id
             WHERE dl.document_id = d.id AND dl.target_type = 'condition') AS linked_diagnoses,
           (SELECT COUNT(*) FROM document_link dl WHERE dl.document_id = d.id AND dl.target_type = 'encounter') AS linked_visits,
           (SELECT COUNT(*) FROM document_text dt WHERE dt.document_id = d.id) AS text_pages
    FROM document d
    WHERE d.patient_id = ? AND d.deleted_at IS NULL AND (? = '' OR d.type = ?)
    ORDER BY COALESCE(d.doc_date, d.created_at) DESC
  `).all(patientId, type, type);
  res.json({ documents: rows });
});

// Full-text search across document text, clinic-wide.
documentsRouter.get('/search', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (!q) return res.json({ results: [] });
  const match = q.split(/\s+/).map((t) => `"${t.replace(/"/g, '')}"*`).join(' ');
  const rows = db.prepare(`
    SELECT d.id, d.patient_id, d.title, d.type, d.doc_date, p.given_name, p.family_name, p.mrn,
           dt.page,
           snippet(document_text_fts, 0, '[', ']', '...', 12) AS snippet
    FROM document_text_fts f
    JOIN document_text dt ON dt.id = f.rowid
    JOIN document d ON d.id = dt.document_id
    JOIN patient p ON p.id = d.patient_id
    WHERE document_text_fts MATCH ? AND d.clinic_id = ? AND d.deleted_at IS NULL
    ORDER BY rank LIMIT 50
  `).all(match, req.user!.clinic_id);
  res.json({ results: rows });
});

// One document with its links and a text preview.
documentsRouter.get('/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const doc = db.prepare(`SELECT * FROM document WHERE id = ? AND clinic_id = ? AND deleted_at IS NULL`)
    .get(id, req.user!.clinic_id) as any;
  if (!doc) return notFound(res, 'Document not found');
  audit(req, 'read', 'document', id);
  const links = db.prepare(`
    SELECT dl.target_type, dl.target_id, dl.note,
           CASE dl.target_type
             WHEN 'condition' THEN (SELECT cd.code || ' ' || cd.display FROM condition c JOIN code cd ON cd.id = c.code_id WHERE c.id = dl.target_id)
             WHEN 'encounter' THEN (SELECT encounter_date FROM encounter WHERE id = dl.target_id)
             WHEN 'goal' THEN (SELECT title FROM goal WHERE id = dl.target_id)
             WHEN 'episode' THEN (SELECT title FROM episode_of_care WHERE id = dl.target_id)
           END AS target_label
    FROM document_link dl WHERE dl.document_id = ? ORDER BY dl.target_type
  `).all(id);
  const text = db.prepare(`SELECT page, substr(text, 1, 4000) AS text FROM document_text WHERE document_id = ? ORDER BY page`).all(id);
  res.json({ document: doc, links, text });
});

documentsRouter.patch('/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const b = req.body ?? {};
  const sets: string[] = []; const vals: unknown[] = [];
  for (const f of ['title','type','doc_date','source','language'] as const) {
    if (f in b) { sets.push(`${f} = ?`); vals.push(b[f]); }
  }
  if ('review_status' in b) {
    if (!['new','reviewed'].includes(b.review_status)) return badRequest(res, 'Bad review_status');
    sets.push('review_status = ?'); vals.push(b.review_status);
  }
  if (!sets.length) return badRequest(res, 'Nothing to update');
  const info = db.prepare(`UPDATE document SET ${sets.join(', ')} WHERE id = ? AND clinic_id = ?`)
    .run(...vals, id, req.user!.clinic_id);
  if (!info.changes) return notFound(res);
  audit(req, 'update', 'document', id);
  res.json({ ok: true });
});

// Link or unlink a document to an episode, visit, diagnosis, order or goal.
documentsRouter.post('/:id/links', (req, res) => {
  const id = asInt(req.params.id);
  const targetType = String(req.body?.target_type ?? '');
  const targetId = asInt(req.body?.target_id);
  if (!id || !targetId) return badRequest(res, 'target_id is required');
  if (!TARGET_TYPES.includes(targetType)) return badRequest(res, `target_type must be one of ${TARGET_TYPES.join(', ')}`);
  const doc = db.prepare(`SELECT patient_id FROM document WHERE id = ? AND clinic_id = ? AND deleted_at IS NULL`)
    .get(id, req.user!.clinic_id) as any;
  if (!doc) return notFound(res, 'Document not found');
  // The link target must belong to the same patient.
  const ownerSql: Record<string, string> = {
    episode: `SELECT patient_id FROM episode_of_care WHERE id = ?`,
    encounter: `SELECT patient_id FROM encounter WHERE id = ?`,
    condition: `SELECT patient_id FROM condition WHERE id = ?`,
    goal: `SELECT patient_id FROM goal WHERE id = ?`,
  };
  const owner = (db.prepare(ownerSql[targetType]).get(targetId) as any)?.patient_id;
  if (owner == null) return badRequest(res, 'Link target not found');
  if (owner !== doc.patient_id) return badRequest(res, 'That item belongs to another patient');
  db.prepare(`INSERT OR REPLACE INTO document_link (document_id, target_type, target_id, note) VALUES (?,?,?,?)`)
    .run(id, targetType, targetId, req.body?.note ?? null);
  audit(req, 'create', 'document_link', `${id}/${targetType}/${targetId}`);
  res.status(201).json({ ok: true });
});

documentsRouter.delete('/:id/links/:targetType/:targetId', (req, res) => {
  const id = asInt(req.params.id); const targetId = asInt(req.params.targetId);
  if (!id || !targetId) return badRequest(res, 'Bad id');
  db.prepare(`DELETE FROM document_link WHERE document_id = ? AND target_type = ? AND target_id = ?`)
    .run(id, req.params.targetType, targetId);
  audit(req, 'delete', 'document_link', `${id}/${req.params.targetType}/${targetId}`);
  res.json({ ok: true });
});

documentsRouter.delete('/:id', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const info = db.prepare(`UPDATE document SET deleted_at = datetime('now') WHERE id = ? AND clinic_id = ? AND deleted_at IS NULL`)
    .run(id, req.user!.clinic_id);
  if (!info.changes) return notFound(res);
  audit(req, 'delete', 'document', id, 'soft delete');
  res.json({ ok: true });
});

// Serve the original bytes. Uploaded PDFs are untrusted: send a sandboxing CSP and a
// download disposition, never let the file run in the app's origin.
documentsRouter.get('/:id/file', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  const doc = db.prepare(`SELECT * FROM document WHERE id = ? AND clinic_id = ? AND deleted_at IS NULL`)
    .get(id, req.user!.clinic_id) as any;
  if (!doc) return notFound(res, 'Document not found');
  const file = storePath(doc.storage_key);
  if (!fs.existsSync(file)) return notFound(res, 'Stored file is missing');
  audit(req, 'read', 'document_file', id);
  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${doc.filename.replace(/"/g, '')}"`);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(file).pipe(res);
});
