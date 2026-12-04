# PhysioFlow

A physiotherapy clinic management system: patients, ICD-10-CM coding, an exercise
library with patient-education illustrations, and clinical outcome measures tracked
visit by visit and compared across the clinic.

Built as a real, runnable web app (not a prototype): Express + SQLite on the server,
React + Vite on the client, TypeScript throughout.

> **Synthetic data only.** Every patient in the seed is invented and flagged
> `is_synthetic = 1`, and the UI badges them. Real patients arrive through the app or
> the import path, never through the seed. Do not commit real patient data to this repo.

## Run it locally

Requirements: Node.js 20 or newer (developed on 22).

```bash
# 1. install dependencies (both workspaces)
npm install

# 2. build the database: schema, ICD-10-CM 2026 codes, exercise library, demo clinic
npm run seed

# 3a. develop (server on :4100, client on :5173 with hot reload)
npm run dev

# 3b. or build once and run the single server that serves both
npm run build
npm start            # http://localhost:4100
```

Demo logins created by the seed (change them on any real install):

| Role | Email | Password |
| --- | --- | --- |
| Owner | owner@demo.physioflow.app | demo-owner-2026 |
| Doctor | doctor@demo.physioflow.app | demo-doctor-2026 |
| Front desk | frontdesk@demo.physioflow.app | demo-frontdesk-2026 |

```bash
npm test    # 21 tests: the HTTP API on a throwaway database, plus the unit rules
```

The database file is `server/data/physioflow.db` (git-ignored). Delete it and re-run
`npm run seed` to start over. Set `PHYSIOFLOW_DATA_DIR` to put it somewhere else.

## What works today

- **Auth**: scrypt password hashing, server-side sessions in an HttpOnly cookie, roles
  (owner, doctor, front desk, read-only), audit log of reads and writes.
- **Patients**: search by name, phone, MRN or national ID; create; patient chart with
  episodes, diagnoses, visits and outcome charts.
- **ICD-10-CM**: the full 2026 code set (74,719 codes, CMS public domain) with
  full-text search by code or clinical term. Add a diagnosis to a patient (with side and
  primary flag), remove it, link it to a visit, and query any code across the clinic to
  see which patients carry it and how many visits addressed it.
- **Visits**: SOAP note sections, diagnoses addressed, outcome measures recorded per
  visit. Signing a note locks it.
- **Exercise library**: 25 exercises with generated SVG illustrations, filters by body
  region and type, patient-education instructions, dose and precautions, printable.
- **Outcomes**: measure catalog with range, direction and MCID/MDC; per-visit results;
  a per-patient chart; and a clinic-wide comparison of first against latest reading
  with the change sign-adjusted so positive always means better.

- **Coding beyond ICD**: payers with a unit rule (8-minute, midpoint, flat), an
  intervention catalog in neutral names with English and Arabic, minutes converted to
  units at the point of logging, a code import for codes the clinic owns, a coding
  quality screen, and starter physiotherapy condition lists per body region.
- **Documents**: upload with SHA-256 and untouched original, links to an episode, a visit,
  a diagnosis or a goal, per-page extracted text, clinic-wide full-text search, review
  status, soft delete, and sandboxed serving of the file.
- **Goals and cadence**: goals with baseline and target and a progress bar, plus a
  per-measure re-assessment cadence that raises a "due" prompt.
- **Visit feedback**: 1-5 per visit, with low scores flagged for follow-up.
- **Patient import**: paste a spreadsheet export, preview what will be created, merged or
  rejected (duplicates found by national ID, phone, or name plus phone), then commit; every
  import is recorded as a batch.
- **Arabic from day one**: English and Arabic dictionaries, a language switch, RTL
  layout, and Arabic patient-education text for every exercise.

- **Scheduling.** Weekly calendar, conflict detection per practitioner, check-in opens the visit note, list of active patients with nothing booked.
- **Money.** Session packages, prepaid balance ledger, invoices and payments, commission per practitioner, cash summary. Whole piasters only.
- **Reports.** Visits, diagnoses, attendance and revenue for a date range, with role-gated CSV exports.

- **Consent.** Staff show a QR code; the patient signs on their own phone. Starter wording is a template: have your clinic and its lawyer review it before real use. Set `PHYSIOFLOW_PUBLIC_URL` so the QR points at your real address.

Arabic covers navigation, page headings, and the labels, buttons, table headers and help text on every screen (about 200 phrases in `client/src/ui/phrases-ar.ts`), the consent page and the exercise sheets. Still English: data values such as statuses and visit types, some conditional button labels, patient-entered text, server error messages, and the database-driven catalogs other than exercises and interventions. The Arabic was written by the build, not a native clinical translator, so have a clinician read it before patients see it.

Not built yet: real OCR, ICF import, WhatsApp, multi-branch. Roles are enforced on the server for every route (see Roles below).
See `docs/ARCHITECTURE.md` for the module map and `docs/ROADMAP.md` for what comes next.

## Roles

One central policy (`server/src/modules/auth/policy.ts`) runs before every route, with stricter checks inside money and reports. Tests in `server/test/api.test.ts` probe 20 routes for each of the four roles.

| | owner | doctor | frontdesk | readonly |
| --- | --- | --- | --- | --- |
| Patient demographics | read, write | read, write | read, write | read |
| Diagnoses, visits, notes, outcomes, goals, documents | read, write | read, write | none | read |
| Calendar and check-in | read, write | read, write | read, write | read |
| Money | read, write | read, use package sessions | read, write | none |
| Commission, revenue in reports | yes | no | no | no |
| Catalog changes (payers, imported codes) | yes | no | no | no |
| Reports and CSV exports | all | visits, appointments | appointments, invoices | none |

The front desk's patient view is demographics only. The server returns no diagnoses or visits to it.

## Before any real patient data goes in

This repository is **public** and the seed creates **demo logins with published
passwords**. Treat it as a demo until all of the following are done:

1. Deploy a **private** instance (private hosting, access restricted, HTTPS, hosted where
   Egyptian data-protection rules allow). Do not run real patients on a laptop copy of the demo.
2. Start a **fresh database** and **remove the demo accounts** (`owner@`, `doctor@`,
   `frontdesk@demo.physioflow.app`); create real users with strong, unique passwords.
3. **Check role access**: confirm a front-desk or read-only user cannot see or change what
   they should not (clinical notes, documents, audit log). Role enforcement beyond sign-in is
   not yet complete in this release.
4. Keep real patient files, database files and the `documents/` folder out of git (they are
   git-ignored; verify before every push).
5. Back up the database and the document store, and test a restore.

Until then, import and enter **synthetic data only**.

## Documentation

| Document | What it is |
| --- | --- |
| `docs/ARCHITECTURE.md` | Stack, folder layout, module boundaries, conventions for parallel work |
| `docs/DATA-MODEL.md` | Every table, its columns and the relationships between them |
| `docs/API.md` | Endpoint reference with request and response shapes |
| `docs/CODING.md` | How code systems work: ICD-10-CM now, CPT and ICF next |
| `docs/USER-GUIDE.md` | A therapist's first day, start to finish |
| `docs/ROADMAP.md` | What is built and what comes next |
| `CHANGELOG.md` | What changed in each release |

## Repository layout

```
server/
  src/
    app.ts                 Express app (routes mounted, no listen)
    index.ts               bootstrap: migrate, listen
    db/
      connection.ts        SQLite handle, migration runner
      migrations/*.sql     schema, applied in filename order
      seed.ts              runSeed(): codes, exercises, measures, demo clinic + patients
    lib/                   http helpers, password hashing
    lib/units.ts           minutes to units, per payer rule
    modules/               one directory per bounded context
      auth/                sessions, requireAuth, audit
      patients/            patient, episode, condition (diagnosis) routes
      codes/               code system search and clinic-wide usage queries
      encounters/          visits, SOAP notes, encounter-diagnosis links
      exercises/           library, generated SVG illustrations, Arabic patient text
      outcomes/            measure catalog, results, goals, cadence, clinic-wide comparison
      coding/              payers, interventions, minutes to units, quality, starter picks
      documents/           upload, hash, links, text search, sandboxed serving
      imports/             patient list import with preview and duplicate detection
      dashboard/           summary counts
  data/icd10cm_2026.tsv    ICD-10-CM 2026 code set (public domain)
  test/api.test.ts         integration tests over the HTTP API
  test/units.test.ts       the minutes-to-units rules
client/
  src/
    api.ts                 fetch wrapper
    ui/                    design tokens, CodePicker, shared hooks
    features/              one directory per module, mirrors server/modules
docs/
  ARCHITECTURE.md          stack, boundaries, conventions for parallel work
  CODING.md                how codes are modelled and extended (ICD-10, CPT, ICF)
  ROADMAP.md               what is built, what is next
```

## Licensing and data rules

- **ICD-10-CM** is public domain and ships with the app (`server/data/icd10cm_2026.tsv`,
  parsed from the CMS 2026 code descriptions file).
- **CPT** is copyrighted by the American Medical Association. It is **not** bundled.
  The app has a `code_system` / `code` design that accepts an import of codes you own,
  and a neutral internal intervention list instead of CPT.
- **Outcome measures**: copyrighted questionnaires (NDI, ODI, QuickDASH) store total
  scores only, never the item text. Each measure row carries its licence note.
- **Exercise illustrations** are drawn by this project in SVG (`server/src/modules/exercises/svg.ts`).
  No commercial exercise library was scraped.
