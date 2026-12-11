import crypto from 'node:crypto';
import { authorized, limited, readState, send, writeState } from './_state.js';

const nextId = rows => Math.max(0, ...rows.map(row => Number(row.id) || 0)) + 1;
const tomorrow = () => { const day = new Date(); day.setDate(day.getDate() + 1); return day.toISOString().slice(0, 10); };

function applyToSnapshot(snapshot, kind, data, created) {
  const chunk = snapshot.chunks.find(row => row.id === Number(data.id));
  if (kind === 'done' && chunk) Object.assign(chunk, { status: 'done', done_at: created });
  if (kind === 'skip' && chunk) chunk.status = 'dropped';
  if (kind === 'snooze' && chunk) chunk.snooze_until = data.until;
  if (kind === 'owner' && chunk) chunk.owner = data.owner;
  if (kind === 'weight') { const row = snapshot.assignments.find(a => a.id === Number(data.id)); if (row) row.weight = Number(data.weight); }
  if (kind === 'inbox_done') { const row = snapshot.inbox.find(i => i.id === Number(data.id)); if (row) Object.assign(row, { status: 'done', result: data.result || '' }); }
  if (kind === 'add_task') {
    const inboxId = nextId(snapshot.inbox);
    snapshot.inbox.push({ id: inboxId, created_at: created, kind: data.request_kind, text: data.text || '', bucket: data.bucket || 'Classes', status: 'pending', result: null });
    if (data.request_kind === 'task') {
      const assignmentId = nextId(snapshot.assignments), chunkId = nextId(snapshot.chunks), bucket = data.bucket || 'Classes';
      snapshot.assignments.push({ id: assignmentId, class: bucket === 'Classes' ? 'Classes' : bucket, title: data.text || 'New task', url: '', context: data.text || '', due_at: tomorrow(), weight: 1, big: 0, role_ok: 1, source: 'manual', bucket, sub: bucket === 'Classes' ? 'Classes' : null });
      snapshot.chunks.push({ id: chunkId, assignment_id: assignmentId, seq: 1, of_n: 1, label: data.text || 'New task', summary: data.text || '', type: 'terminal', kind: 'task', minutes: Number(data.minutes) || 30, target_date: new Date().toISOString().slice(0,10), status: 'todo', owner: 'you', snooze_until: null });
    }
  }
}

export default async function handler(req, res) {
  if (!authorized(req)) return send(res, 401, { error: 'Sign in required' });
  if (limited(req)) return send(res, 429, { error: 'Too many requests' });
  const state = await readState();
  if (req.method === 'GET') return send(res, 200, state.snapshot);
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const kind = req.body?.kind, data = req.body?.data || {};
  if (!['done','skip','snooze','start','owner','weight','add_task','inbox','inbox_done'].includes(kind)) return send(res, 400, { error: 'Unknown action' });
  if (kind === 'snooze' && !data.until) data.until = tomorrow();
  const event = { id: crypto.randomUUID(), created_at: new Date().toISOString(), kind, data };
  state.events.push(event); applyToSnapshot(state.snapshot, kind, data, event.created_at);
  await writeState(state);
  return send(res, 200, { ok: true, event_id: event.id });
}
