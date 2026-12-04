// Central role policy. Every authenticated /api request passes through here before a
// route runs, so a new route is covered by the default rules instead of being open.
//
//   owner      everything
//   doctor     clinical data, scheduling, patients, own package sessions, read money
//   frontdesk  patient demographics, scheduling, money. No diagnoses, notes, outcomes or documents
//   readonly   read clinical data and the calendar. Never writes
//
// Money and reports apply their own stricter checks inside their routers.
import type { NextFunction, Request, Response } from 'express';

type Role = 'owner' | 'doctor' | 'frontdesk' | 'readonly';
const CLINICAL_READ: Role[] = ['owner', 'doctor', 'readonly'];
const CLINICAL_WRITE: Role[] = ['owner', 'doctor'];
const OWNER: Role[] = ['owner'];
const FRONT_WRITE: Role[] = ['owner', 'doctor', 'frontdesk'];

interface Rule { method: 'READ' | 'WRITE' | 'ANY'; path: RegExp; roles: Role[] }

// First matching rule wins. READ is GET/HEAD; WRITE is everything else.
const RULES: Rule[] = [
  // Catalog changes (payers, CPT-style codes the owner imports) are the owner's.
  { method: 'WRITE', path: /^\/(payers|interventions)(\/import)?$/, roles: OWNER },
  // Documents, visits, outcomes and goals are clinical records.
  { method: 'READ', path: /^\/(documents|encounters|outcomes\/(?!measures)|goals|coding\/quality)/, roles: CLINICAL_READ },
  { method: 'WRITE', path: /^\/(documents|encounters|outcomes|goals|interventions\/performed|coding\/encounters)/, roles: CLINICAL_WRITE },
  { method: 'WRITE', path: /^\/patients\/\d+\/(encounters|episodes|diagnoses|outcomes|goals)/, roles: CLINICAL_WRITE },
  { method: 'READ', path: /^\/patients\/(\d+\/(diagnoses|outcomes|goals|reassessment-due|feedback)|-\/feedback)/, roles: CLINICAL_READ },
  { method: 'WRITE', path: /^\/patients\/\d+\/feedback/, roles: CLINICAL_WRITE },
  // Clinic-wide code queries list patients by diagnosis.
  { method: 'READ', path: /^\/codes\/usage/, roles: CLINICAL_READ },
  // Demographics and imports.
  { method: 'WRITE', path: /^\/(patients|import)(\/|$)/, roles: FRONT_WRITE },
  { method: 'WRITE', path: /^\/appointments/, roles: FRONT_WRITE },
];

export function accessPolicy(req: Request, res: Response, next: NextFunction) {
  const role = req.user?.role as Role | undefined;
  if (!role) return res.status(401).json({ error: 'Not signed in' });
  const path = req.path;
  const isRead = req.method === 'GET' || req.method === 'HEAD';
  for (const r of RULES) {
    if (!r.path.test(path)) continue;
    if (r.method === 'READ' && !isRead) continue;
    if (r.method === 'WRITE' && isRead) continue;
    if (!r.roles.includes(role)) return res.status(403).json({ error: 'Your role cannot do this' });
    return next();
  }
  // Default: the read-only role never changes anything, wherever the route lives.
  if (role === 'readonly' && !isRead) return res.status(403).json({ error: 'Your role cannot do this' });
  return next();
}
