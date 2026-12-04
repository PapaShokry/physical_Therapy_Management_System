# API reference

Base path `/api`. Every route needs the session cookie set by `POST /api/auth/login`,
except the login route itself. Errors are `{ "error": "message" }` with a 4xx status.
Success is the resource, or `{ ok: true }`.

## Auth

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{email, password}` | `{user}`, sets `pf_session` |
| POST | `/auth/logout` | - | `{ok}` |
| GET | `/auth/me` | - | `{user}` or 401 |

`user` is `{id, clinic_id, email, full_name, role}` with role in `owner`, `doctor`,
`frontdesk`, `readonly`.

## Patients

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/patients?q=` | Search by name, Arabic name, phone, MRN or national ID |
| POST | `/patients` | `{given_name, family_name, arabic_name?, dob?, sex?, phone?, email?, national_id?, address?, emergency_contact?, alerts?, preferred_language?}` |
| GET | `/patients/:id` | Chart: patient, episodes, diagnoses, encounters |
| PATCH | `/patients/:id` | Any of the fields above, plus `status` |
| POST | `/patients/:id/episodes` | `{title, start_date, referring_doctor?}` |
| POST | `/patients/:id/diagnoses` | `{code_id, laterality?, onset_date?, episode_id?, is_primary?}`; duplicate on the same side is a 400 |
| PATCH | `/patients/:id/diagnoses/:cid` | `{laterality?, onset_date?, status?, episode_id?, is_primary?}` |
| DELETE | `/patients/:id/diagnoses/:cid` | Removes the diagnosis from the problem list |
| GET | `/patients/:id/feedback` | Visit feedback, newest first |
| POST | `/patients/:id/feedback` | `{score 1-5, comment?, encounter_id?}`; score 3 or less flags follow-up |
| GET | `/patients/-/feedback/open` | Clinic-wide feedback that needs a person |

## Codes (ICD-10-CM and anything imported)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/codes/search?q=&limit=&system=` | `q` is a code fragment (`M54.5`) or a clinical term (`rotator cuff`); empty `q` returns the physiotherapy quick list |
| GET | `/codes/systems` | Installed code sets with counts |
| GET | `/codes/usage?q=` | Every code in use at this clinic, with patient and visit counts |
| GET | `/codes/usage/:code` | Patients carrying one code, with visit counts |

Search ranking: exact code, then code prefix, then full text; physiotherapy-common codes
rank above rare ones, and 7th-character encounter variants (`A` initial, `D` subsequent,
`S` sequela) are pushed down so the generic form surfaces first.

## Coding: payers, interventions, units, quality

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/payers` | Clinic payers and their unit rule |
| POST | `/payers` | `{name, kind?, unit_rule?}`; kind `self_pay`/`insurer`/`corporate`, rule `eight_minute`/`midpoint`/`flat` |
| GET | `/interventions?q=` | Starter list (clinic_id null) plus this clinic's own |
| POST | `/interventions` | `{name, name_ar?, code?, category?, default_minutes?, timed?}` |
| POST | `/interventions/import` | `{source: 'cpt'|'clinic', filename?, rows: [{code, name, default_minutes?, category?, timed?}]}`; recorded in `import_batch`, returns `{rows_total, rows_ok, errors}` |
| POST | `/encounters/:id/interventions` | `{intervention_id, minutes?, payer_id?}`; returns `{id, units}` |
| DELETE | `/interventions/performed/:id` | Refused once the note is signed |
| GET | `/coding/quality` | Missing diagnoses, missing interventions, unsigned notes over 24h, timed items without minutes, visits missing a measure, units by payer |
| GET | `/coding/picks?region=` | Starter physiotherapy condition list per body region |
| GET | `/coding/picks/regions` | Regions and how many picks each has |

## Visits

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/patients/:id/encounters` | `{encounter_date, type?, episode_id?}`; type `evaluation`/`followup`/`reassessment`/`discharge` |
| GET | `/encounters/:id` | Encounter, diagnoses addressed, outcome results, interventions performed |
| PATCH | `/encounters/:id` | SOAP fields, `type`, `episode_id`, `status`; SOAP edits are refused once signed |
| POST | `/encounters/:id/diagnoses` | `{condition_id, is_primary?}` |
| DELETE | `/encounters/:id/diagnoses/:cid` | Unlink |

## Exercises

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/exercises?q=&region=&category=` | Library grid, each row carries its SVG |
| GET | `/exercises/filters` | Regions and categories present |
| GET | `/exercises/:id` | Full detail including English and Arabic patient text |

## Outcomes, goals, cadence

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/outcomes/measures` | Catalog: range, direction, unit, MCID/MDC, licence note |
| GET | `/patients/:id/outcomes` | Every result, for charts |
| POST | `/patients/:id/outcomes` | `{measure_id, value, encounter_id?, episode_id?, side?, joint?, notes?, recorded_at?}`; range checked |
| DELETE | `/outcomes/results/:id` | |
| GET | `/outcomes/compare?measure=NPRS` | Clinic-wide first vs latest per patient, change sign-adjusted so positive is better, plus `summary` |
| GET | `/patients/:id/goals` | Goals with the latest value per measure |
| POST | `/patients/:id/goals` | `{title, measure_id?, baseline?, target?, due_date?, episode_id?}` |
| PATCH | `/goals/:id` | Any goal field, plus `status` (`open`/`met`/`not_met`/`cancelled`) |
| GET | `/patients/:id/reassessment-due` | `{visits, due, baseline_missing, all}` |

## Documents

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/documents` | `{patient_id, title, filename, content_base64, type?, doc_date?, source?, mime_type?, pages?, language?, text?}`; 20 MB limit; returns `{id, sha256, byte_size}` |
| GET | `/documents?patient_id=&type=` | Patient's documents with linked diagnosis text and visit counts |
| GET | `/documents/search?q=` | Full-text search across extracted document text, clinic-wide, with page and snippet |
| GET | `/documents/:id` | Document, links with target labels, text preview |
| PATCH | `/documents/:id` | `title`, `type`, `doc_date`, `source`, `language`, `review_status` (`new`/`reviewed`) |
| POST | `/documents/:id/links` | `{target_type: episode|encounter|condition|goal, target_id, note?}`; target must belong to the same patient |
| DELETE | `/documents/:id/links/:targetType/:targetId` | |
| DELETE | `/documents/:id` | Soft delete |
| GET | `/documents/:id/file` | Original bytes, `Content-Security-Policy: default-src 'none'; sandbox` |

## Patient import

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/import/patients/preview` | `{text}`: CSV or TSV with a header row. Writes nothing; returns `{headers, mapped_fields, total, ready, with_errors, duplicates, rows}` |
| POST | `/import/patients/commit` | `{text, filename?, skip_duplicates?}`. Writes the clean rows, records an `import_batch`, returns `{rows_total, created, rejected, errors}` |
| GET | `/import/batches` | Recent imports with row counts and errors |

Column names are matched automatically, in English or Arabic: given name, family name,
Arabic name, MRN, date of birth, sex, phone, email, national ID, address, emergency
contact, alerts, language. Dates accept `YYYY-MM-DD` or `DD/MM/YYYY`. A row is flagged as
a duplicate on the same national ID, the same phone, or the same family name plus phone.
Imported patients are real (`is_synthetic = 0`), unlike the seed.

## Dashboard

`GET /dashboard` returns `{active_patients, active_episodes, visits_this_week,
unsigned_notes, recent_patients, outcome_coverage}`.

## Scheduling

All routes need a session. Times are clinic-local `YYYY-MM-DDTHH:MM`.

| Method and path | Purpose |
| --- | --- |
| GET /api/practitioners | Active owners and doctors who can hold appointments |
| GET /api/appointments?from=&to=&practitioner_id= | Appointments in a day range (both days inclusive) |
| POST /api/appointments | Book. Returns 409 with `conflicts` if the practitioner overlaps another active appointment. Send `allow_overlap: true` to book anyway |
| PATCH /api/appointments/:id | Reschedule or set status (scheduled, arrived, completed, no_show, cancelled). Cancelled and no-show free the slot |
| POST /api/appointments/:id/check-in | Opens a draft visit note linked to the appointment; idempotent |
| GET /api/appointments/unbooked | Active-episode patients with no future appointment |

## Money

Amounts are integers in minor units (piasters). Fractions are rejected, not rounded. Roles: owner and frontdesk write; doctors read and can use package sessions; only the owner sets commission and reads the commission report; readonly has no access.

| Method and path | Purpose |
| --- | --- |
| GET, POST /api/packages | Package catalog (POST owner only) |
| GET /api/patients/:id/money | Balance, packages with sessions left, ledger, invoices |
| POST /api/patients/:id/deposits | Add to the prepaid balance (cash, card or transfer) |
| POST /api/patients/:id/packages | Sell a package; creates a paid package_sale invoice. `prepaid` is refused with 402 if the balance is short |
| POST /api/patient-packages/:id/use | Use one session. 409 if empty, expired, or the visit already used one. Optional `encounter_id`, `practitioner_id` |
| POST /api/invoices | Create from lines (`description`, `quantity`, `unit_price`), optional `encounter_id` |
| GET /api/invoices, GET /api/invoices/:id | List, detail with payments and outstanding |
| POST /api/invoices/:id/payments | Pay part or all. Overpay is 409, prepaid overdraw is 402. Fully paid closes the invoice |
| POST /api/invoices/:id/void | Only when no payments exist |
| PUT /api/practitioners/:id/commission | Owner sets percent |
| GET /api/money/commissions?from=&to= | Revenue and commission per practitioner |
| GET /api/money/summary?from=&to= | Cash received by method, deposits, unpaid invoices, prepaid owed |

Commission rule: service invoices count when fully paid in range; package sales are not counted, package sessions count when used (price paid divided by sessions).

## Reports

| Method and path | Roles | Purpose |
| --- | --- | --- |
| GET /api/reports/overview?from=&to= | owner, doctor | Visits by type and practitioner, new patients, top diagnoses, appointment status and no-show rate (against appointments not cancelled in advance). Owners also get revenue earned |
| GET /api/reports/export/visits | owner, doctor | CSV of visits with diagnosis codes |
| GET /api/reports/export/appointments | owner, doctor, frontdesk | CSV of appointments |
| GET /api/reports/export/invoices | owner, frontdesk | CSV of invoices and payments in EGP |

CSV files carry the MRN, not names, and cells that start with = + - or @ are prefixed with an apostrophe so a spreadsheet does not run them as formulas. Every export is written to the audit log.

## Consent

| Method and path | Auth | Purpose |
| --- | --- | --- |
| GET /api/consent-templates | session | Active templates (English and Arabic) |
| POST /api/patients/:id/consents | session, not readonly | Create a request. Returns the link and a QR code (SVG) once. Link expires in 7 days |
| GET /api/patients/:id/consents | session | Status list: pending, signed, revoked, expired |
| GET /api/consents/:id | session | The signed record: exact text, signer, time, SHA-256 of the text, signature image |
| POST /api/consents/:id/revoke | session, not readonly | Cancel a pending link or withdraw a signed consent (the row is kept) |
| GET /api/public/consent/:token | none, token | What the patient sees: clinic name, first name, title, text. No MRN, no clinical data |
| POST /api/public/consent/:token/sign | none, token | Sign with typed full name, relation, agree, optional drawn signature. Single use |

These two public routes are the only unauthenticated routes besides login. Only a SHA-256 of the token is stored. Each request keeps its own copy of the wording, so editing a template never alters a signed consent. A small rate limit applies per IP.
