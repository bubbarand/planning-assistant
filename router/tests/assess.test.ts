import { expect, test } from 'claude-code/testing'
import { summarize } from '../scripts/assess.js'

// 2026-10-08: Change 9 - test summarize with sample lines covering all five sections.
test('summarize parses decision lines and formats all five sections with counts and limits', () => {
  const lines = [
    'not a json line to skip',
    JSON.stringify({ at: '2026-10-08T09:00:00.000Z', part: 'router', route: 'claude', by: 'rule', reason: 'claude-only keyword', prompt: 'meeting notes', session: 's1', limits: { five_hour: 42, seven_day: 15 } }),
    JSON.stringify({ at: '2026-10-08T10:00:00.000Z', part: 'router', route: 'gpt', by: 'model', reason: 'router model timed out', prompt: 'write quicksort', session: 's1', limits: { five_hour: 61, seven_day: 23 }, ms: 120 }),
    JSON.stringify({ at: '2026-10-08T11:00:00.000Z', part: 'router', route: 'claude', by: 'rule', reason: 'gemini gave an empty answer', prompt: 'write quicksort', session: 's1' }),
    JSON.stringify({ at: '2026-10-08T11:05:00.000Z', part: 'mark', verdict: 'bad', decisionAt: '2026-10-08T10:00:00.000Z', route: 'gpt', prompt: 'write quicksort' }),
    JSON.stringify({ at: '2026-10-08T11:10:00.000Z', part: 'provider', name: 'gpt', ms: 450, chars: 10, exitCode: 0 }),
    JSON.stringify({ at: '2026-10-08T11:15:00.000Z', part: 'provider', name: 'gemini', ms: 250, chars: 0, exitCode: 1 }),
    JSON.stringify({ at: '2026-10-08T11:20:00.000Z', part: 'checker', verdict: 'no usable review', prompt: 'review prompt' }),
    JSON.stringify({ at: '2026-10-07T11:25:00.000Z', part: 'checker', verdict: 'pass', issues: 2, prompt: 'legacy review' }),
    JSON.stringify({ at: '2026-10-08T11:30:00.000Z', part: 'checker', verdict: 'low only, not revised', high: 1, low: 3, prompt: 'low review' }),
    JSON.stringify({ at: '2026-10-08T11:35:00.000Z', part: 'checker', verdict: 'revision', outcome: 'changed' }),
    JSON.stringify({ at: '2026-10-08T11:40:00.000Z', part: 'turn', session: 's1', turnId: 't1', reason: 'answer', ms: 1200, isRevision: false, codex: 2, agy: 1, agents: ['sonnet', 'haiku'] }),
    JSON.stringify({ at: '2026-10-08T11:45:00.000Z', part: 'turn', session: 's1', turnId: 't2', reason: 'aborted', ms: 300, isRevision: false, codex: 0, agy: 0, agents: [] }),
  ].join('\n')

  const summary = summarize(lines)

  expect(summary).toContain('ROUTES')
  expect(summary).toContain('marked wrong: 1')
  expect(summary).toContain('classifier ms (median): 120')
  expect(summary).toContain('FAILURES')
  expect(summary).toContain('router model timed out: 1')
  expect(summary).toContain('FLAGS')
  expect(summary).toContain('unmarked (before 2026-10-08): 2')
  expect(summary).toContain('changed: 1, unchanged: 0')
  expect(summary).toContain('DELEGATION')
  expect(summary).toContain('codex: 2')
  expect(summary).toContain('agy: 1')
  expect(summary).toContain('Agent calls on sonnet: 1')
  expect(summary).toContain('PERCENT USED')
  expect(summary).toContain('2026-10-08  five_hour 61  seven_day 23')
})

// 2026-10-08: Change 9 - summarize returns no readings yet on empty log text without throwing.
test('summarize on empty text gives no readings yet and does not throw', () => {
  const summary = summarize('')
  expect(summary).toContain('PERCENT USED')
  expect(summary).toContain('PERCENT USED\nno readings yet')
})
