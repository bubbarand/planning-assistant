import { authorized, limited, readState, send } from './_state.js';

const dayString = date => date.toISOString().slice(0, 10);

export function summarizeWeek(snapshot, today = dayString(new Date())) {
  const current = new Date(today + 'T00:00:00Z');
  const startDate = new Date(current);
  startDate.setUTCDate(current.getUTCDate() - current.getUTCDay());
  const endDate = new Date(startDate);
  endDate.setUTCDate(startDate.getUTCDate() + 6);
  const start = dayString(startDate), end = dayString(endDate);
  const byAssignment = new Map((snapshot.assignments || []).map(row => [Number(row.id), row]));
  const assignments = new Map();

  for (const chunk of snapshot.chunks || []) {
    const assignment = byAssignment.get(Number(chunk.assignment_id));
    if (!assignment || chunk.status === 'dropped') continue;
    const target = chunk.target_date;
    const overdue = chunk.status === 'todo' && ((target && target < today) || String(assignment.due_at || '').slice(0, 10) < today);
    if (!((target && target >= start && target <= end) || !target || overdue)) continue;
    if (!assignments.has(assignment.id)) assignments.set(assignment.id, {
      id: assignment.id, class: assignment.class, title: assignment.title, url: assignment.url,
      bucket: assignment.bucket || 'Classes', sub: assignment.sub,
      total_min: 0, done_min: 0, left_min: 0, chunks: [],
    });
    const item = assignments.get(assignment.id), minutes = Number(chunk.minutes) || 0;
    item.total_min += minutes;
    if (chunk.status === 'done') item.done_min += minutes;
    if (chunk.status === 'todo') item.left_min += minutes;
    item.chunks.push({ id: chunk.id, seq: chunk.seq, of_n: chunk.of_n, label: chunk.label,
      minutes, status: chunk.status, target_date: target, snooze_until: chunk.snooze_until });
  }

  const buckets = new Map();
  for (const assignment of assignments.values()) {
    if (!buckets.has(assignment.bucket)) buckets.set(assignment.bucket, {
      name: assignment.bucket, total_min: 0, done_min: 0, left_min: 0, assignments: [],
    });
    const bucket = buckets.get(assignment.bucket);
    bucket.assignments.push(assignment);
    for (const key of ['total_min', 'done_min', 'left_min']) bucket[key] += assignment[key];
  }
  for (const bucket of buckets.values()) {
    bucket.assignments.sort((a, b) => a.class.localeCompare(b.class) || a.title.localeCompare(b.title));
    if (bucket.name === 'Classes') {
      const classes = new Map();
      for (const assignment of bucket.assignments) {
        if (!classes.has(assignment.class)) classes.set(assignment.class, {
          name: assignment.class, total_min: 0, done_min: 0, left_min: 0, assignments: [],
        });
        const group = classes.get(assignment.class);
        group.assignments.push(assignment);
        for (const key of ['total_min', 'done_min', 'left_min']) group[key] += assignment[key];
      }
      bucket.classes = [...classes.values()].sort((a, b) => a.name.localeCompare(b.name));
    }
  }
  const order = ['Classes', 'Work', 'MISC', 'Calling', 'YNG'];
  return { start, end, today, buckets: [...buckets.values()].sort((a, b) => {
    const ai = order.includes(a.name) ? order.indexOf(a.name) : order.length;
    const bi = order.includes(b.name) ? order.indexOf(b.name) : order.length;
    return ai - bi || a.name.localeCompare(b.name);
  }) };
}

export default async function handler(req, res) {
  if (!authorized(req)) return send(res, 401, { error: 'Sign in required' });
  if (limited(req)) return send(res, 429, { error: 'Too many requests' });
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const state = await readState();
  return send(res, 200, summarizeWeek(state.snapshot));
}
