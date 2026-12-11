import { expect, test } from 'claude-code/testing'
import { parseCalls, dedupe, cost, dayOf, report } from '../scripts/measure.js'
import type { Call } from '../scripts/measure.js'
import { redact, toolLabel, extractSession } from '../scripts/extract-sessions.js'

// 2026-10-09: provide a small deterministic usage fixture.
function call(overrides: Partial<Call> = {}): Call {
  return { id: 'a', session: 's1', at: '2026-10-08T12:00:00Z', model: 'claude-opus-5-5', isSubagent: false, input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, ...overrides }
}

// 2026-10-09: serialize an assistant transcript row with optional metadata.
function row(usage: any, extra: any = {}, model = 'claude-opus-5-5'): string {
  return JSON.stringify({ type: 'assistant', timestamp: '2026-10-08T12:00:00Z', sessionId: 's1', message: { id: 'a', model, usage }, ...extra })
}

// 2026-10-09: repeated content blocks retain independent maxima and ignore malformed data.
test('parseCalls and dedupe preserve maximum usage per API id', () => {
  const text = [row({ input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 }), row({ input_tokens: 5, output_tokens: 8, cache_creation: { ephemeral_5m_input_tokens: 7, ephemeral_1h_input_tokens: 20 } }), row({}, {}, '<synthetic>'), 'not json'].join('\n')
  const calls = parseCalls(text, false)
  expect(calls.length).toBe(1)
  expect(calls[0]).toEqual(call({ input: 10, output: 8, cacheRead: 30, cacheWrite5m: 7, cacheWrite1h: 40 }))
  expect(dedupe([...calls, call({ output: 20, isSubagent: true })])[0]).toEqual({ ...calls[0], output: 20, isSubagent: true })
  expect(calls[0].output).toBe(8)
})

// 2026-10-09: identify each supported indication of subagent usage.
test('parseCalls recognizes sidechains, agent ids, and subagent files', () => {
  expect(parseCalls(row({}, { isSidechain: true }), false)[0].isSubagent).toBe(true)
  expect(parseCalls(row({}, { agentId: 'agent' }), false)[0].isSubagent).toBe(true)
  expect(parseCalls(row({}), true)[0].isSubagent).toBe(true)
  expect(parseCalls(row({}), false)[0].isSubagent).toBe(false)
})

// 2026-10-09: apply the fixed price table including both cache write lifetimes.
test('cost weights opus and sonnet tokens', () => {
  expect(cost(call({ input: 1000000, output: 1000000, cacheRead: 1000000, cacheWrite5m: 1000000, cacheWrite1h: 1000000 }))).toEqual({ input: 5, output: 25, cacheRead: 0.5, cacheWrite: 16.25, total: 46.75 })
  expect(cost(call({ model: 'claude-sonnet-4', output: 1000000 })).total).toBe(15)
  expect(cost(call({ model: 'unknown', input: 1000000 })).total).toBe(5)
})

// 2026-10-09: use Denver midnight instead of UTC midnight.
test('dayOf respects the Denver calendar boundary', () => {
  expect(dayOf('2026-10-09T05:30:00.000Z')).toBe('2026-10-08')
  expect(dayOf('2026-10-09T06:30:00.000Z')).toBe('2026-10-09')
})

// 2026-10-09: verify section counts, raw tokens, weighted shares, and log filtering.
test('report summarizes three calls and in-range invocations', () => {
  const calls = [call({ input: 1000000 }), call({ id: 'b', isSubagent: true, output: 1000000 }), call({ id: 'c', session: 's2', model: 'claude-sonnet-4', output: 1000000 })]
  const logs = ['2026-10-08T12:00:00Z', '2026-10-09T12:00:00Z', '2026-10-10T06:00:00Z'].map(at => JSON.stringify({ at, part: 'delegate', name: 'gpt' })).join('\n')
  const result = report(calls, logs, '2026-10-02', '2026-10-09', 15)
  for (const title of ['TOTAL', 'BY MODEL AND SIDE', 'BY TOKEN KIND', 'BY DAY', 'TOP SESSIONS', 'OTHER MODELS (invocations)']) expect(result).toContain(title)
  expect(result).toContain('input 1000000 | output 2000000 | cache read 0 | cache write 0')
  expect(result).toContain('weighted total $45.000000')
  const modelSection = result.split('BY MODEL AND SIDE\n')[1].split('\n\n')[0]
  const shares = [...modelSection.matchAll(/share ([\d.]+)%/g)].map(match => Number(match[1]))
  expect(shares.reduce((sum, value) => sum + value, 0).toFixed(1)).toBe('100.0')
  expect(result).toContain('gpt: 2')
  expect(result).toContain('internal model calls of codex and agy: unknown')
})

// 2026-10-09: redact explicit credentials and high-entropy strings without changing prose.
test('redact removes credentials and preserves ordinary sentences', () => {
  expect(redact('sk-abcdefghijklmnop1234 Bearer abcdefghijklmnop123456789 api_key=abc123')).toBe('[REDACTED] [REDACTED] api_key=[REDACTED]')
  expect(redact('Please summarize the meeting notes.')).toBe('Please summarize the meeting notes.')
  for (const secret of ['AIzaabcdefghijklmnopqrst1234', 'ghp_abcdefghijklmnopqrst1234', 'xoxb-abcdefghij1234', 'eyJabcdefghijk.abcdefghijk123.abcdefghijk123', 'abcdefghijklmnopqrstuv012345678901']) expect(redact(secret)).toBe('[REDACTED]')
})

// 2026-10-09: limit tool labels to the requested category information.
test('toolLabel summarizes bash, MCP, agent, file, and skill calls', () => {
  expect(toolLabel('Bash', { command: '/usr/bin/git status' })).toBe('Bash:git')
  expect(toolLabel('mcp__notion__notion-fetch', {})).toBe('mcp__notion')
  expect(toolLabel('Agent', { subagent_type: 'Explore', model: 'sonnet' })).toBe('Agent:Explore/sonnet')
  expect(toolLabel('Read', { file_path: '/a/b.md' })).toBe('Read:md')
  expect(toolLabel('Skill', { skill: 'review' })).toBe('Skill:review')
})

// 2026-10-09: extraction assigns subagents by turn time and omits private tool content.
test('extractSession summarizes turns without leaking assistant or tool text', () => {
  const main = call({ input: 10 })
  const sub = call({ id: 'b', isSubagent: true, at: '2026-10-08T12:01:00Z', output: 2 })
  const text = [
    { type: 'user', isSidechain: false, timestamp: '2026-10-08T11:59:00Z', message: { content: 'Help api_key=abc123' } },
    { type: 'assistant', message: { id: 'a', content: [{ type: 'text', text: 'PRIVATE ASSISTANT' }, { type: 'tool_use', id: 'tool1', name: 'Bash', input: { command: '/usr/bin/codex PRIVATE ARGUMENT' } }] } },
    { type: 'user', isSidechain: false, toolUseResult: {}, message: { content: 'PRIVATE RESULT' } },
    { type: 'user', isSidechain: false, timestamp: '2026-10-08T12:02:00Z', message: { content: 'Next turn' } },
  ].map(value => JSON.stringify(value)).join('\n')
  const result = extractSession('s1', [main, sub], text, cost(main).total + cost(sub).total)
  expect(result).toContain('T1 | calls 1 | sub 1 | share 100.0% | ctx 10')
  expect(result).toContain('T2 | calls 0 | sub 0')
  expect(result).toContain('prompt: Help api_key=[REDACTED]')
  expect(result).toContain('Bash:codexx1, delegate:codexx1')
  expect(result.includes('PRIVATE')).toBe(false)
})
