import { Router } from 'express';
import { db } from '../../db/connection.js';
import { audit } from '../auth/routes.js';
import { badRequest } from '../../lib/http.js';

export const importRouter = Router();

// Import a patient list from a spreadsheet export. Two steps on purpose: preview
// validates and reports without writing, commit writes in one transaction and records
// an import_batch. Real patient data arrives here, never through the seed.

type Row = Record<string, string>;

const ALIASES: Record<string, string[]> = {
  given_name: ['given name', 'first name', 'firstname', 'given', 'name (first)', 'الاسم الأول'],
  family_name: ['family name', 'last name', 'lastname', 'surname', 'family', 'الاسم الأخير', 'اسم العائلة'],
  arabic_name: ['arabic name', 'name arabic', 'الاسم بالعربية', 'الاسم العربي'],
  mrn: ['mrn', 'medical record number', 'file number', 'id number', 'رقم الملف'],
  dob: ['dob', 'date of birth', 'birthdate', 'birth date', 'تاريخ الميلاد'],
  sex: ['sex', 'gender', 'النوع'],
  phone: ['phone', 'mobile', 'telephone', 'phone number', 'رقم الهاتف', 'الموبايل'],
  email: ['email', 'e-mail', 'البريد الإلكتروني'],
  national_id: ['national id', 'national number', 'nin', 'ssn', 'الرقم القومي'],
  address: ['address', 'العنوان'],
  emergency_contact: ['emergency contact', 'next of kin', 'جهة الاتصال للطوارئ'],
  alerts: ['alerts', 'allergies', 'contraindications', 'الحساسية', 'ملاحظات'],
  preferred_language: ['language', 'preferred language', 'اللغة'],
};

/** Split CSV or TSV text into rows, honouring quoted fields. */
export function parseTable(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];
  const firstLine = clean.split('\n')[0];
  const delim = (firstLine.match(/\t/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? '\t' : ',';
  const rows: string[][] = [];
  let field = ''; let row: string[] = []; let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delim) { row.push(field.trim()); field = ''; }
    else if (ch === '\n') { row.push(field.trim()); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  row.push(field.trim());
  rows.push(row);
  return rows.filter((r) => r.some((c) => c !== ''));
}

function normaliseHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Map header cells to our fields, so his column order and naming do not matter. */
function mapHeaders(headers: string[]): Record<number, string> {
  const map: Record<number, string> = {};
  headers.forEach((h, i) => {
    const n = normaliseHeader(h);
    for (const [field, aliases] of Object.entries(ALIASES)) {
      if (aliases.includes(n) || aliases.includes(n.replace(/[_.]/g, ' '))) { map[i] = field; return; }
    }
  });
  return map;
}

function toIsoDate(v: string): string | null {
  if (!v) return null;
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return null;
}

function toSex(v: string): string | null {
  const s = (v ?? '').trim().toLowerCase();
  if (['m', 'male', 'ذكر'].includes(s)) return 'male';
  if (['f', 'female', 'أنثى', 'انثى'].includes(s)) return 'female';
  return null;
}

export interface PreviewRow {
  line: number;
  data: Row;
  errors: string[];
  duplicate_of?: { id: number; mrn: string; reason: string };
}

function buildRows(text: string, clinicId: number): { rows: PreviewRow[]; headers: string[]; mapped: Record<number, string> } {
  const table = parseTable(text);
  if (table.length < 2) return { rows: [], headers: table[0] ?? [], mapped: {} };
  const [headers, ...body] = table;
  const mapped = mapHeaders(headers);
  const fields = Object.values(mapped);
  const missing = ['given_name', 'family_name'].filter((f) => !fields.includes(f));
  if (missing.length) throw new Error(`Could not find a column for: ${missing.join(', ')}. Name the columns in the header row.`);

  const byNationalId = db.prepare(`SELECT id, mrn FROM patient WHERE clinic_id = ? AND national_id = ?`);
  const byPhone = db.prepare(`
    SELECT id, mrn FROM patient WHERE clinic_id = ? AND replace(COALESCE(phone,''),' ','') = ?
  `);
  const byNamePhone = db.prepare(`
    SELECT id, mrn FROM patient WHERE clinic_id = ?
      AND lower(family_name) = lower(?) AND replace(COALESCE(phone,''),' ','') = ?
  `);

  const rows: PreviewRow[] = body.map((cells, i) => {
    const data: Row = {};
    Object.entries(mapped).forEach(([idx, field]) => { data[field] = cells[Number(idx)] ?? ''; });
    const errors: string[] = [];
    if (!data.given_name) errors.push('given name is empty');
    if (!data.family_name) errors.push('family name is empty');
    if (data.dob && !toIsoDate(data.dob)) errors.push(`date of birth "${data.dob}" is not a date`);
    if (data.sex && !toSex(data.sex)) errors.push(`sex "${data.sex}" is not male or female`);
    const row: PreviewRow = { line: i + 2, data, errors };
    if (data.national_id) {
      const dup = byNationalId.get(clinicId, data.national_id.trim()) as any;
      if (dup) row.duplicate_of = { id: dup.id, mrn: dup.mrn, reason: 'same national ID' };
    }
    if (!row.duplicate_of && data.phone) {
      const dupPhone = byPhone.get(clinicId, data.phone.replace(/\s/g, '')) as any;
      if (dupPhone) row.duplicate_of = { id: dupPhone.id, mrn: dupPhone.mrn, reason: 'same phone number' };
    }
    if (!row.duplicate_of && data.family_name && data.phone) {
      const dup = byNamePhone.get(clinicId, data.family_name.trim(), data.phone.replace(/\s/g, '')) as any;
      if (dup) row.duplicate_of = { id: dup.id, mrn: dup.mrn, reason: 'same family name and phone' };
    }
    return row;
  });
  return { rows, headers, mapped };
}

importRouter.post('/patients/preview', (req, res) => {
  const text = String(req.body?.text ?? '');
  if (!text.trim()) return badRequest(res, 'Paste the rows or the file contents into text.');
  try {
    const { rows, headers, mapped } = buildRows(text, req.user!.clinic_id);
    res.json({
      headers,
      mapped_fields: Object.values(mapped),
      total: rows.length,
      ready: rows.filter((r) => !r.errors.length && !r.duplicate_of).length,
      with_errors: rows.filter((r) => r.errors.length).length,
      duplicates: rows.filter((r) => r.duplicate_of).length,
      rows: rows.slice(0, 200),
    });
  } catch (e: any) { return badRequest(res, e.message); }
});

importRouter.post('/patients/commit', (req, res) => {
  const text = String(req.body?.text ?? '');
  const skipDuplicates = req.body?.skip_duplicates !== false;
  if (!text.trim()) return badRequest(res, 'Nothing to import.');
  let parsed;
  try { parsed = buildRows(text, req.user!.clinic_id); } catch (e: any) { return badRequest(res, e.message); }
  const usable = parsed.rows.filter((r) => !r.errors.length && (!skipDuplicates || !r.duplicate_of));
  const rejected = parsed.rows.filter((r) => r.errors.length || (skipDuplicates && r.duplicate_of));

  const nextMrn = (db.prepare(`SELECT COUNT(*) AS n FROM patient WHERE clinic_id = ?`).get(req.user!.clinic_id) as any).n as number;
  const insert = db.prepare(`
    INSERT INTO patient (clinic_id, mrn, given_name, family_name, arabic_name, dob, sex, phone, email,
                         national_id, address, emergency_contact, alerts, preferred_language, is_synthetic)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)
  `);
  let created = 0;
  const errors: string[] = rejected.map((r) => `line ${r.line}: ${r.errors.length ? r.errors.join('; ') : `duplicate of ${r.duplicate_of!.mrn} (${r.duplicate_of!.reason})`}`);
  db.transaction(() => {
    usable.forEach((r, i) => {
      const d = r.data;
      try {
        insert.run(req.user!.clinic_id, d.mrn?.trim() || `PT-${String(nextMrn + i + 1).padStart(5, '0')}`,
          d.given_name.trim(), d.family_name.trim(), d.arabic_name || null, toIsoDate(d.dob ?? '') ?? null,
          toSex(d.sex ?? ''), d.phone || null, d.email || null, d.national_id || null, d.address || null,
          d.emergency_contact || null, d.alerts || null, (d.preferred_language || 'en').slice(0, 2).toLowerCase());
        created++;
      } catch (e: any) { errors.push(`line ${r.line}: ${e.message}`); }
    });
    db.prepare(`INSERT INTO import_batch (kind, filename, rows_total, rows_ok, rows_error, errors, created_by)
                VALUES ('patients', ?, ?, ?, ?, ?, ?)`)
      .run(req.body?.filename ?? null, parsed.rows.length, created, errors.length, errors.slice(0, 100).join('\n'), req.user!.id);
  })();
  audit(req, 'create', 'patient_import', 0, `${created}/${parsed.rows.length}`);
  res.status(201).json({ rows_total: parsed.rows.length, created, rejected: errors.length, errors: errors.slice(0, 50) });
});

importRouter.get('/batches', (req, res) => {
  const rows = db.prepare(`
    SELECT b.*, u.full_name AS by_name FROM import_batch b
    LEFT JOIN user_account u ON u.id = b.created_by
    ORDER BY b.id DESC LIMIT 50
  `).all();
  res.json({ batches: rows });
});
