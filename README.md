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
npm test    # 9 integration tests over the real HTTP API, on a throwaway database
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

Not built yet: scheduling, billing, documents, WhatsApp, multi-branch, reports.
See `docs/ARCHITECTURE.md` for the module map and `docs/ROADMAP.md` for what comes next.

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
    modules/               one directory per bounded context
      auth/                sessions, requireAuth, audit
      patients/            patient, episode, condition (diagnosis) routes
      codes/               code system search and clinic-wide usage queries
      encounters/          visits, SOAP notes, encounter-diagnosis links
      exercises/           library + generated SVG illustrations
      outcomes/            measure catalog, results, clinic-wide comparison
      dashboard/           summary counts
  data/icd10cm_2026.tsv    ICD-10-CM 2026 code set (public domain)
  test/api.test.ts         integration tests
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
