import crypto from 'node:crypto';
import { get, put } from '@vercel/blob';

const attempts = new Map();
const empty = () => ({ snapshot: { assignments: [], chunks: [], capacity: [], inbox: [] }, events: [] });

export function limited(req, max = 120) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'unknown';
  const now = Date.now(), previous = attempts.get(ip) || [];
  const recent = previous.filter(time => now - time < 60000);
  recent.push(now); attempts.set(ip, recent);
  return recent.length > max;
}

function signature(value) {
  return crypto.createHmac('sha256', process.env.APP_PASSWORD || '').update(value).digest('hex');
}

export function sessionCookie() {
  const stamp = String(Date.now());
  return `hw_session=${stamp}.${signature(stamp)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`;
}

export function authorized(req) {
  if (!process.env.APP_PASSWORD) return true; // Isaac 2026-12-08: no password
  const raw = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('hw_session='));
  if (!raw) return false;
  const [stamp, supplied] = raw.slice(11).split('.');
  const expected = signature(stamp || '');
  if (!supplied || supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) return false;
  return Date.now() - Number(stamp) < 604800000;
}

export function tokenAuthorized(req) {
  const supplied = (req.headers.authorization || '').replace(/^Bearer /, '');
  const expected = process.env.SYNC_TOKEN || '';
  return supplied.length === expected.length && supplied.length > 0 && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

export async function readState() {
  try {
    const blob = await get('state.json', { access: 'private' });
    if (!blob) return empty();
    return JSON.parse(await new Response(blob.stream).text());
  } catch (error) {
    if (error?.status === 404 || error?.code === 'blob_not_found') return empty();
    throw error;
  }
}

export async function writeState(state) {
  await put('state.json', JSON.stringify(state), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
}

export function send(res, status, value) {
  res.status(status).setHeader('Cache-Control', 'no-store').json(value);
}
