import { limited, readState, send, tokenAuthorized, writeState } from './_state.js';

export default async function handler(req, res) {
  if (!tokenAuthorized(req)) return send(res, 401, { error: 'Unauthorized' });
  if (limited(req)) return send(res, 429, { error: 'Too many requests' });
  const state = await readState();
  if (req.method === 'GET') return send(res, 200, { events: state.events });
  if (req.method !== 'POST' || !req.body?.snapshot) return send(res, 400, { error: 'Snapshot required' });
  state.snapshot = req.body.snapshot;
  await writeState(state);
  return send(res, 200, { assignments: state.snapshot.assignments.length, chunks: state.snapshot.chunks.length });
}
