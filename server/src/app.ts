import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authRouter, requireAuth } from './modules/auth/routes.js';
import { accessPolicy } from './modules/auth/policy.js';
import { patientsRouter } from './modules/patients/routes.js';
import { codesRouter } from './modules/codes/routes.js';
import { encountersRouter } from './modules/encounters/routes.js';
import { exercisesRouter } from './modules/exercises/routes.js';
import { outcomesRouter } from './modules/outcomes/routes.js';
import { dashboardRouter } from './modules/dashboard/routes.js';
import { codingRouter } from './modules/coding/routes.js';
import { documentsRouter } from './modules/documents/routes.js';
import { schedulingRouter } from './modules/scheduling/routes.js';
import { moneyRouter } from './modules/money/routes.js';
import { reportsRouter } from './modules/reports/routes.js';
import { consentRouter, publicConsentRouter } from './modules/consent/routes.js';
import { importRouter } from './modules/imports/patients.js';

export const app = express();
app.use(express.json({ limit: '28mb' })); // documents arrive as base64 in the JSON body

app.use('/api/auth', authRouter);
app.use('/api/public', publicConsentRouter); // the only unauthenticated routes: token-gated consent
// Everything below requires a session.
app.use('/api', requireAuth, accessPolicy);
app.use('/api/dashboard', requireAuth, dashboardRouter);
app.use('/api/patients', requireAuth, patientsRouter);
app.use('/api/codes', requireAuth, codesRouter);
app.use('/api', requireAuth, encountersRouter); // /patients/:id/encounters + /encounters/:id
app.use('/api/exercises', requireAuth, exercisesRouter);
app.use('/api', requireAuth, outcomesRouter);   // /outcomes/* + /patients/:id/outcomes
app.use('/api', requireAuth, codingRouter);     // /payers, /interventions, /coding/*
app.use('/api/documents', requireAuth, documentsRouter);
app.use('/api', requireAuth, schedulingRouter); // /practitioners, /appointments/*
app.use('/api', requireAuth, moneyRouter);      // /packages, /invoices, /money/*, /patients/:id/money
app.use('/api', requireAuth, reportsRouter);    // /reports/overview, /reports/export/:name
app.use('/api', requireAuth, consentRouter);    // /consent-templates, /patients/:id/consents, /consents/:id
app.use('/api/import', requireAuth, importRouter);

// In production the server also serves the built client.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = process.env.PHYSIOFLOW_CLIENT_DIST ?? path.join(here, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));

