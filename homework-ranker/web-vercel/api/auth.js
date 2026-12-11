import crypto from 'node:crypto';
import { limited, send, sessionCookie } from './_state.js';

export default function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (limited(req, 20)) return send(res, 429, { error: 'Too many attempts' });
  const supplied = String(req.body?.password || ''), expected = process.env.APP_PASSWORD || '';
  const ok = supplied.length === expected.length && supplied.length > 0 && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (!ok) return send(res, 401, { error: 'Wrong password' });
  res.setHeader('Set-Cookie', sessionCookie());
  return send(res, 200, { ok: true });
}
