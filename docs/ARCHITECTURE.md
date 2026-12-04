# Architecture and conventions

Read this before adding a module. It exists so several people (or agents) can work in
parallel without stepping on each other.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Server | Node 22, Express 4, TypeScript (ESM) | Small, familiar, no framework lock-in |
| Database | SQLite via better-sqlite3, plain SQL migrations | Zero-setup local run; SQL is portable to PostgreSQL |
| Client | React 18, Vite 6, React Router 6, Recharts | Fast dev loop, charts for outcomes |
| Auth | scrypt + opaque session tokens in an HttpOnly cookie | No external identity provider needed |

### SQLite now, PostgreSQL later

The schema is written in portable SQL: integer primary keys, `TEXT` timestamps in ISO
form, no SQLite-only types. Two deliberate SQLite-only pieces are isolated:

1. `code_fts` (FTS5) powers code search. On PostgreSQL this becomes a `tsvector`
   column with a GIN index.
2. `datetime('now', ...)` appears in defaults and seeds. On PostgreSQL these become
   `now()` and `interval`.

Everything else moves with a dialect pass, not a redesign.

## Folder layout and module boundaries

```
server/src/modules/<module>/routes.ts     Express router for one bounded context
server/src/modules/<module>/*.ts          data, generators, helpers owned by that module
client/src/features/<module>/*            pages and components for the same context
```

Rules:

- **A module owns its tables.** `patients` owns `patient`, `episode_of_care`,
  `condition`, `feedback`. `codes` owns `code_system`, `code`, `code_fts`. `outcomes`
  owns `outcome_measure_definition`, `outcome_result`, `goal`, `reassessment_rule`.
  `coding` owns `payer`, `intervention`, `intervention_performed`, `code_pick`.
  `documents` owns `document`, `document_link`, `document_text`. No module writes another
  module's tables; read them with a JOIN or add a function to the owning module.
- **Routes are mounted in `server/src/app.ts`.** Adding a module means adding one line
  there plus one directory under `client/src/features/`.
- **Shared files are stable.** `src/app.ts`, `src/db/connection.ts`,
  `src/lib/*`, `client/src/api.ts`, `client/src/ui/tokens.css` and `client/src/App.tsx`
  are shared. Change them deliberately, and keep changes additive.
- **Migrations are append-only.** Add `002_<name>.sql`; never edit an applied file.
- **Every write goes through `audit()`** with the entity and id.
- **New tables carry `clinic_id`** (directly or through their parent) so one install can
  serve several branches later.

### Data model shape (FHIR-flavoured)

| Table | FHIR analogue | Meaning |
| --- | --- | --- |
| `patient` | Patient | One person, never deleted, marked inactive or merged |
| `episode_of_care` | EpisodeOfCare | One treatment case |
| `encounter` | Encounter | One visit that happened |
| `condition` | Condition | A coded diagnosis on the patient's problem list |
| `encounter_diagnosis` | (link) | Which diagnoses a visit addressed, one primary |
| `code_system` / `code` | CodeSystem / Coding | Versioned code sets as data |
| `outcome_measure_definition` | ObservationDefinition | The measure catalog with MCID/MDC |
| `outcome_result` | Observation | One value per measure per visit |
| `audit_log` | AuditEvent | Append-only who-did-what |
| `payer` / `intervention` / `intervention_performed` | - | Who pays, what was done, and the units it earns |
| `care_plan` / `goal` | CarePlan / Goal | Authorised visits, and goals with baseline and target |
| `document` / `document_link` / `document_text` | DocumentReference | Files, what they explain, and their searchable text |
| `feedback` | - | Per-visit patient rating, low scores flagged |
| `import_batch` | - | Every bulk import with row counts and errors |

## API shape

`docs/API.md` is the full reference. All routes are under `/api` and require a session
cookie except `/api/auth/login`.

```
POST   /api/auth/login | /api/auth/logout        GET /api/auth/me
GET    /api/dashboard
GET    /api/patients?q=                          POST /api/patients
GET    /api/patients/:id                         PATCH /api/patients/:id
POST   /api/patients/:id/episodes
POST   /api/patients/:id/diagnoses               DELETE /api/patients/:id/diagnoses/:cid
PATCH  /api/patients/:id/diagnoses/:cid
GET    /api/codes/search?q=&limit=&system=       GET /api/codes/systems
GET    /api/codes/usage?q=                       GET /api/codes/usage/:code
POST   /api/patients/:id/encounters              GET /api/encounters/:id
PATCH  /api/encounters/:id
POST   /api/encounters/:id/diagnoses             DELETE /api/encounters/:id/diagnoses/:cid
GET    /api/exercises?q=&region=&category=       GET /api/exercises/filters
GET    /api/exercises/:id
GET    /api/outcomes/measures                    GET /api/outcomes/compare?measure=
GET    /api/patients/:id/outcomes                POST /api/patients/:id/outcomes
DELETE /api/outcomes/results/:id
```

Errors are `{ "error": "human readable message" }` with a 4xx status. Success is the
resource or `{ ok: true }`.

## Language

Two languages, one code path. `client/src/ui/i18n.tsx` holds the English and Arabic
dictionaries and sets `document.documentElement.dir`. Use `t('key')` for every visible
string and logical CSS (`margin-inline-start`, not `margin-left`). Arabic is required for
patient-facing output first: exercise sheets, consent forms, receipts.

## Client conventions

- `client/src/ui/tokens.css` holds the design system: Forest teal direction, white
  surfaces, dark green sidebar, one teal accent (`--teal`), 12px radii, one shadow.
  Use the CSS variables; do not hard-code colours in components.
- `client/src/api.ts` wraps fetch, sends the session cookie, and redirects to `/login`
  on 401. Use `api`, `post`, `patch`, `del`.
- Use logical CSS where a layout direction matters (Arabic RTL is a day-one
  requirement for patient-facing output).
- Every list that can be long is a table with a header row; every empty state says
  something useful.

## Testing

`npm test` boots the real Express app against a temporary database, seeds it, and
exercises the API over HTTP. Add a test for every new endpoint: the happy path, one
validation failure, and one authorisation or cross-patient failure.

## Conventions to keep when adding modules in parallel

1. Work only inside your module directory (`server/src/modules/<yours>`,
   `client/src/features/<yours>`), plus your own migration file.
2. If you need a shared file changed (`app.ts`, `tokens.css`, `api.ts`, `App.tsx`),
   describe the one-line change instead of editing it, or make it additive and say so.
3. Never rename or drop an existing table or column; add.
4. Keep the seed idempotent: `INSERT OR IGNORE` or an explicit count check.
5. Synthetic patients only. The seed never inserts a real person.
