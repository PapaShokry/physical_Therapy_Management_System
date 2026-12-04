# Roadmap

Status as of 4 December 2026.

## Built (this repository)

- [x] Schema: patient, episode, encounter, condition, code system, outcome measure and
      result, audit log, import batch
- [x] Auth with roles and audit logging
- [x] Patients: search, create, chart
- [x] ICD-10-CM 2026 full set, search by code or term, add / remove / query diagnoses
- [x] Visits: SOAP note, diagnoses addressed, measures per visit, sign-and-lock
- [x] Exercise library with generated illustrations and patient-education text
- [x] Outcomes: catalog with MCID/MDC, per-visit results, per-patient chart,
      clinic-wide first-vs-latest comparison
- [x] Integration tests over the HTTP API

## Next, in order

1. **Scheduling** - appointments, doctor columns, room, status flow, no-show reasons.
2. **Documents** - upload, hash, OCR text beside the untouched original, link to
   episode, visit, diagnosis, order or goal, searchable preview.
3. **Plans of care and goals** - frequency, duration, authorised visits, goals with
   measure / baseline / target, re-assessment prompts.
4. **Exercise prescription** - assign library exercises to a patient with dose and
   adherence log, printable home program in Arabic and English.
5. **Money** - price list, packages and session bundles, invoices, payments,
   doctor commission rules.
6. **Reports** - visits per episode, no-show rate, utilisation, outcome change by
   diagnosis, coding quality, exports to PDF and Excel.
7. **Import** - spreadsheet import for patient lists with a dry run, duplicate
   detection by national ID or name plus phone.
8. **Arabic UI** - translation keys and RTL layout for patient-facing output first.
9. **PostgreSQL migration** - dialect pass, `tsvector` search, backup and restore test.
