import { Router } from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { asInt, badRequest, notFound } from '../../lib/http.js';

// Staff side: needs a session. Mounted under /api.
export const consentRouter = Router();
// Patient side: no session, only the token. Mounted under /api/public.
export const publicConsentRouter = Router();

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const EXPIRY_DAYS = 7;

function publicBase(req: any): string {
  return (process.env.PHYSIOFLOW_PUBLIC_URL ?? `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}

consentRouter.get('/consent-templates', (req, res) => {
  res.json({ templates: db.prepare(`SELECT id, code, title_en, title_ar, version FROM consent_template WHERE clinic_id = ? AND active = 1 ORDER BY code`).all(req.user!.clinic_id) });
});

// Create a request. The token appears once, in this response, inside the link and QR.
consentRouter.post('/patients/:id/consents', async (req, res) => {
  const id = asInt(req.params.id);
  const b = req.body ?? {};
  if (!id) return badRequest(res, 'Bad id');
  const clinic = req.user!.clinic_id;
  const patient = db.prepare(`SELECT id, preferred_language FROM patient WHERE id = ? AND clinic_id = ?`).get(id, clinic) as any;
  if (!patient) return notFound(res, 'Patient not found');
  const tpl = db.prepare(`SELECT * FROM consent_template WHERE id = ? AND clinic_id = ? AND active = 1`).get(asInt(b.template_id), clinic) as any;
  if (!tpl) return badRequest(res, 'Unknown consent template');
  const lang = b.language === 'ar' || b.language === 'en' ? b.language : (patient.preferred_language === 'ar' ? 'ar' : 'en');
  const title = lang === 'ar' ? tpl.title_ar : tpl.title_en;
  const body = lang === 'ar' ? tpl.body_ar : tpl.body_en;
  const token = crypto.randomBytes(32).toString('base64url');
  const rid = db.prepare(`
    INSERT INTO consent_request (clinic_id, patient_id, template_id, token_hash, language, title, body, body_sha256, expires_at, created_by)
    VALUES (?,?,?,?,?,?,?,?, datetime('now', ?), ?)
  `).run(clinic, id, tpl.id, sha(token), lang, title, body, sha(title + '\n' + body), `+${EXPIRY_DAYS} days`, req.user!.id).lastInsertRowid;
  const url = `${publicBase(req)}/consent/${token}`;
  const qr_svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  audit(req, 'create', 'consent_request', rid, `patient ${id} template ${tpl.code}`);
  res.status(201).json({ id: rid, url, qr_svg, expires_in_days: EXPIRY_DAYS });
});

consentRouter.get('/patients/:id/consents', (req, res) => {
  const id = asInt(req.params.id);
  if (!id) return badRequest(res, 'Bad id');
  if (!db.prepare(`SELECT 1 FROM patient WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id)) return notFound(res, 'Patient not found');
  // Expire stale pending rows on read so the list never shows a dead link as pending.
  db.prepare(`UPDATE consent_request SET status = 'expired' WHERE patient_id = ? AND status = 'pending' AND expires_at < datetime('now')`).run(id);
  const rows = db.prepare(`
    SELECT id, title, language, status, expires_at, signed_at, signer_name, signer_relation, body_sha256, created_at,
           (signature_png IS NOT NULL) AS has_signature
    FROM consent_request WHERE patient_id = ? ORDER BY id DESC
  `).all(id);
  res.json({ consents: rows });
});

// The signed record as the patient saw it: exact text, who signed, when, and its hash.
consentRouter.get('/consents/:id', (req, res) => {
  const id = asInt(req.params.id);
  const row = id && db.prepare(`
    SELECT c.id, c.patient_id, c.title, c.body, c.body_sha256, c.language, c.status, c.signed_at, c.signer_name, c.signer_relation, c.signature_png, c.expires_at
    FROM consent_request c WHERE c.id = ? AND c.clinic_id = ?
  `).get(id, req.user!.clinic_id);
  if (!row) return notFound(res, 'Consent not found');
  audit(req, 'read', 'consent_request', id as number);
  res.json({ consent: row });
});

consentRouter.post('/consents/:id/revoke', (req, res) => {
  const id = asInt(req.params.id);
  const row = id && db.prepare(`SELECT status FROM consent_request WHERE id = ? AND clinic_id = ?`).get(id, req.user!.clinic_id) as any;
  if (!row) return notFound(res, 'Consent not found');
  if (row.status === 'revoked') return res.json({ ok: true });
  // A pending link is cancelled; a signed consent is withdrawn. Both keep the row.
  db.prepare(`UPDATE consent_request SET status = 'revoked' WHERE id = ?`).run(id);
  audit(req, 'update', 'consent_request', id as number, `revoked (was ${row.status})`);
  res.json({ ok: true });
});

// ---------- patient side ----------
// Small in-memory limiter: a stranger cannot hammer the token endpoint. Tokens are 256-bit, so
// guessing is not realistic; this only caps noise.
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) { hits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
  h.n += 1;
  return h.n > 30;
}
function findByToken(token: string) {
  const row = db.prepare(`SELECT * FROM consent_request WHERE token_hash = ?`).get(sha(token)) as any;
  if (row && row.status === 'pending' && row.expires_at < new Date().toISOString().replace('T', ' ').slice(0, 19)) {
    db.prepare(`UPDATE consent_request SET status = 'expired' WHERE id = ?`).run(row.id);
    row.status = 'expired';
  }
  return row;
}

publicConsentRouter.get('/consent/:token', (req, res) => {
  if (limited(req.ip ?? '')) return res.status(429).json({ error: 'Too many requests' });
  const row = findByToken(req.params.token);
  if (!row) return notFound(res, 'This link is not valid');
  const clinic = db.prepare(`SELECT name FROM clinic WHERE id = ?`).get(row.clinic_id) as any;
  const patient = db.prepare(`SELECT given_name FROM patient WHERE id = ?`).get(row.patient_id) as any;
  // Only what the patient needs to recognise the request: no MRN, no clinical data.
  res.json({ clinic: clinic.name, patient_first_name: patient.given_name, title: row.title, body: row.body, language: row.language, status: row.status, signed_at: row.signed_at });
});

publicConsentRouter.post('/consent/:token/sign', (req, res) => {
  if (limited(req.ip ?? '')) return res.status(429).json({ error: 'Too many requests' });
  const row = findByToken(req.params.token);
  if (!row) return notFound(res, 'This link is not valid');
  if (row.status !== 'pending') return res.status(409).json({ error: `This consent is ${row.status}` });
  const b = req.body ?? {};
  const name = String(b.signer_name ?? '').trim();
  if (name.length < 3 || name.length > 120) return badRequest(res, 'Type your full name');
  if (b.agree !== true) return badRequest(res, 'You must confirm that you have read and agree');
  const relation = ['self', 'parent', 'guardian'].includes(b.signer_relation) ? b.signer_relation : 'self';
  let sig: string | null = null;
  if (b.signature_png) {
    if (typeof b.signature_png !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(b.signature_png) || b.signature_png.length > 300_000) {
      return badRequest(res, 'Signature image is not valid');
    }
    sig = b.signature_png;
  }
  // The WHERE status = 'pending' makes signing single-use even under a double submit.
  const info = db.prepare(`
    UPDATE consent_request SET status='signed', signed_at=datetime('now'), signer_name=?, signer_relation=?, signature_png=?, user_agent=?
    WHERE id = ? AND status = 'pending'
  `).run(name, relation, sig, String(req.get('user-agent') ?? '').slice(0, 200), row.id);
  if (info.changes === 0) return res.status(409).json({ error: 'This consent was already signed' });
  db.prepare(`INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (NULL, 'sign', 'consent_request', ?, ?)`)
    .run(String(row.id), `patient ${row.patient_id} by ${relation}`);
  res.json({ ok: true });
});
