import type { Response } from 'express';

export function badRequest(res: Response, message: string) {
  return res.status(400).json({ error: message });
}
export function notFound(res: Response, message = 'Not found') {
  return res.status(404).json({ error: message });
}
export function asInt(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}
