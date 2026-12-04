# First day with PhysioFlow

Written for a therapist using the app for the first time. Fifteen minutes to read.

## 1. Sign in

Open the app, sign in with the email and password the clinic gave you. You land on the
dashboard: how many patients are active, how many visits this week, and which notes are
still unsigned. Unsigned notes are the number to keep at zero.

## 2. Find or add a patient

**Patients** lists everyone. The search box matches a name, an Arabic name, a phone
number, the medical record number (MRN) or a national ID.

**New patient** asks for the name first. Everything else can wait: date of birth, sex,
phone, and the **alerts** field, where you put allergies and contraindications ("penicillin
allergy", "pacemaker, no electrical stimulation"). Alerts show as a banner at the top of
the patient's page and stay visible while you work.

## 3. Put the diagnosis on the chart

On the patient page, **Add diagnosis** opens one search box. Type a code if you know it
(`M54.5`) or a clinical term (`low back pain`, `rotator cuff`). Results are ranked: exact
code first, then codes common in physiotherapy, and the generic form of a code above its
"initial encounter" and "sequela" variants.

Pick the code, choose the side if it matters, tick **primary** for the main diagnosis, and
save. The diagnosis now sits on the problem list. **Remove** takes it off again. Every
diagnosis is stored with the code, so it can be queried and reported later.

## 4. Start the first visit

**New visit** creates today's visit on the active episode and opens it.

- **Diagnoses addressed**: tick the diagnoses this visit treats. One is primary.
- **Session note (SOAP)**: subjective, objective, assessment, plan.
- **Measures this visit**: pick a measure and type the number. Pain (NPRS) every visit;
  a functional questionnaire at the first visit, then at the cadence the app suggests.
- **Interventions and units**: choose what you did and the minutes. Units are computed
  from the payer's rule: under the 8-minute rule 23 minutes is two units, 38 is three.
  Untimed items (hot pack, ultrasound) record minutes but earn no units.

**Save and sign** locks the note. After signing, corrections are addenda, not edits.
That is deliberate: a signed clinical record should not change under a patient.

## 5. Set goals you can prove

On the patient page, **Add goal** takes a sentence, a measure, a baseline and a target:
"Walk 30 minutes without stopping, LEFS 44 to 60". The progress bar fills from the latest
result of that measure. At discharge you mark it met or not met.

## 6. Documents

The **Documents** card holds referrals, imaging reports, labs, consents and photos.

**Upload document** takes a PDF, a photo or a scan. Choose the type, the document date,
who issued it, and optionally link it to a diagnosis or a visit. The app stores the
original untouched, keeps its SHA-256 hash, and indexes any text you paste in.

The search box above the table searches the text of every document in the clinic, not just
this patient, and shows the page and a snippet. That is how you find "the MRI that
mentioned a disc bulge" six months later.

Documents arrive as **new** and become **reviewed** once someone has looked at them.

## 7. The exercise library

**Exercises** is the home programme library. Filter by body region or type, or search.
Each card opens the patient sheet: an illustration, how to do it, the dose, what is
needed and what to stop for.

The **EN / ع** switch in the top right prints the sheet in Arabic for the patient. The
illustrations are drawn for this app, so they are safe to print and hand over.

## 8. Compare outcomes across the clinic

**Outcomes** shows one measure at a time across every patient: first reading, latest
reading, the change, and whether the change reaches the measure's MCID (the smallest
change a patient would notice). Change is sign-adjusted, so positive always means better,
whether the measure counts pain (lower is better) or function (higher is better).

Use it before a team meeting, and to answer "is this plan working" with a number instead
of an impression.

## 9. Keep the coding clean

**Coding** is the quality screen:

- visits without a diagnosis,
- visits without interventions,
- notes unsigned for more than a day,
- visits with no outcome measure,
- units by payer, so you can see what a rule produces.

It also holds the intervention catalog, the payers and their unit rules, and the import
box for codes your clinic is licensed to use (CPT is never bundled).

## 10. Book the next visit
Open Schedule. Press + on a day, or Book beside a patient in the "nothing booked" list. If the practitioner is already booked, you see the clash and can choose Book anyway. When the patient arrives, press Check in. It opens the visit note.

## 11. Take money
Open Money and choose the patient. Add a cash deposit to their prepaid balance, sell a package, or create an invoice and take payment. Use a package session from the same screen. Enter amounts in EGP. A paid invoice cannot be edited; an unpaid one with no payments can be voided. Only the owner sees commission.

## 12. Reports
Open Reports, pick dates, read the overview. Export CSVs for visits, appointments or invoices. Files list MRNs, not names. Treat them as confidential.

## 13. Two things that will bite you

1. **Synthetic patients.** The demo data is invented and labelled `synthetic`. Do not
   enter a real patient into the demo database; start a real clinic database instead.
2. **Arabic.** Patient sheets print fully in Arabic, and the EN / ع control in the sidebar
   switches the interface direction and the navigation. Page bodies and table headers are
   still English at this release: clinical terms and codes stay English on purpose, and the
   remaining interface strings are being translated. Patient-facing output comes first.

## Keyboard habits that save time

- Type in the diagnosis box straight away; do not scroll a list.
- Sign the note at the end of the visit, not at the end of the day.
- Record the measure before you record the intervention; the number is what the report
  needs.
