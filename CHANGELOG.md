# Changelog

## Unreleased
- Scheduling: weekly calendar, conflict detection, check-in that opens the visit note, unbooked-patient list. 22 tests.
- Money: package catalog and sessions, prepaid ledger, invoices and payments, commission rules and report, cash summary. Money routes enforce roles. 23 tests.
- Reports: overview, role-gated CSV exports with formula-injection guard, audit of exports. 24 tests.
- Roles: one server policy for every route, front desk gets demographics only, readonly never writes, catalog changes owner-only, dashboard outcome counts scoped to the clinic. Per-role matrix test. 25 tests.
- Consent: QR link to a public signing page (English and Arabic, RTL), typed name plus drawn signature, single use, 7-day expiry, hashed token, wording snapshot kept with each signed record, starter treatment and data templates. 26 tests.
- Arabic page bodies: about 200 labels, headers, buttons and help texts translated across all screens; values and some conditional labels remain English (documented).

## 0.2.0 - 4 December 2026

Everything below is in the running app and covered by tests (21 at this release).

### Coding beyond ICD-10
- **Payers with a unit rule.** Each payer carries `eight_minute`, `midpoint` or `flat`,
  and minutes are converted to units at the moment an intervention is logged.
  `server/src/lib/units.ts` holds the rules; the thresholds are unit-tested.
- **Intervention catalog** in neutral names (no CPT text), English and Arabic, with a
  timed flag so modalities record minutes without earning units.
- **Code import** for codes the clinic owns: paste `code,name,minutes` lines, every import
  is recorded as an `import_batch` with row counts and errors. Nothing licensed ships.
- **Coding quality screen**: visits without a diagnosis, visits without interventions,
  notes unsigned over 24 hours, timed items without minutes, visits with no measure, and
  units by payer.
- **Starter physiotherapy condition lists** per body region, built only from codes whose
  official ICD display mentions that region, so a new clinic does not code from an empty
  box.

### Outcomes made excellent rather than decorative
- **Goals** with a measure, a baseline and a target, a progress bar fed by the latest
  result, and a met / not met close-out.
- **Re-assessment cadence** per measure (`every_n_visits`, `at_discharge`), with a
  "re-assessment due" banner on the patient page that names the measure and whether it
  has ever been done.
- Clinic-wide comparison already reported change and MCID; it now sits beside goals and
  cadence so the number has a purpose.

### Documents
- Upload a PDF, photo, scan or text file to a patient: the original is stored untouched
  under its SHA-256, with the hash, size and MIME type recorded.
- **Links** from one document to an episode, a visit, a diagnosis or a goal, many-to-many,
  and the target must belong to the same patient.
- **Text extraction and search**: supplied text (PDF layer or OCR) is stored per page and
  indexed, with a clinic-wide search that returns the page and a snippet.
- **Safe preview**: files are served with `Content-Security-Policy: default-src 'none';
  sandbox` and `nosniff`, never inside the app's origin.
- Review status (`new` → `reviewed`) and soft delete.

### Patient import
- Paste a CSV or TSV export: column names are matched automatically (English or Arabic),
  dates accept both common formats, and a preview reports ready rows, rows with errors and
  duplicates before anything is written.
- Commit writes in one transaction and records an `import_batch` with row counts and
  errors. Imported patients are real records, never flagged synthetic.

### Arabic
- An i18n layer with English and Arabic dictionaries, a language switch in the sidebar,
  and `dir` applied at the document root.
- Logical CSS throughout, with RTL corrections for tables, search results and code
  columns.
- Arabic patient-education text for all 25 exercises, printed from the exercise sheet
  with the EN / ع switch, plus Arabic intervention names.

### Folded in from the Medicolize teardown
Taken, because they make this system better:
- patient balance as prepaid credit and packages as a procedure with a session counter
  (designed in the plan File; money module is next),
- per-role access with reads logged (audit already logs reads of charts, visits and
  documents),
- ICD search inside the diagnosis picker plus a starter condition list per body region
  (shipped),
- per-visit 1-5 feedback with low scores routed to a person (shipped),
- e-signed consent with a QR, expiry and a hard block on completing a visit while a
  required form is unsigned (next, with the documents module's consent type),
- a referral statement and a grouped library of ready-made reports (next, reports),
- two-way Google Calendar per doctor and Drive backup (later, cheap to add),
- a public status page and written release notes (this file is the start).

Skipped on purpose:
- payroll, treasury and daily closing: real for a multi-doctor clinic, but they are
  accounting, not physiotherapy, and they are the part most clinics already run elsewhere.
- inventory with expiry, labs and suppliers, CRM, loyalty, mobile apps, Saudi
  e-invoicing (ZATCA) and NPHIES: out of scope for a first Egyptian physiotherapy build.

### Documentation
- `docs/ARCHITECTURE.md` (stack, module boundaries, conventions for parallel work),
  `docs/DATA-MODEL.md`, `docs/API.md`, `docs/CODING.md`, `docs/ROADMAP.md`,
  `docs/USER-GUIDE.md`, and this changelog.

## 0.1.0 - 4 December 2026

- Foundation: Express + SQLite server, React + Vite client, TypeScript, sessions, roles,
  audit log.
- Patients, episodes, diagnoses, visits with SOAP notes, sign-and-lock.
- ICD-10-CM 2026 (74,719 codes) with code and term search, clinic-wide usage queries.
- 25-exercise library with generated SVG illustrations.
- Outcome measures with MCID/MDC, per-visit results, per-patient charts, clinic-wide
  comparison.
- 9 integration tests; 12 synthetic patients, all flagged.
