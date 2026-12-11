import type { On } from 'claude-code'
import { expect, test, mock } from 'claude-code/testing'
import { isHigh, maxIssues, parseIssues, reviewPrompt, revisionPrompt, skipReview } from '../hooks/checker.js'
import * as context from '../hooks/router.js'
import * as log from '../hooks/log.js'
import { lastRouterLine, LOG_FILE, usedPercent } from '../hooks/log.js'
import { breakerDenial, breakerNotice, breakerWindow, capDenial, CONFIG, CONTEXT_NUDGE, DELEGATE, definitionModel, GUARDRAIL, needsConversation, routerSystem, spawnDenial, spawnModel, SPAWN_GATE, tierFor, wantsBots } from '../hooks/router.js'

const composer = (text: string) => ({ text, wait: false, origin: { kind: 'composer' as const } })

// 2026-10-08: track model timeouts, fs writes, session info, and optional log-text for fs.read.
// 2026-10-08: also capture context notices and allow a reserve percentage.
// 2026-10-08: Amendment 2 - optional agent list for agent.list mock.
// 2026-10-08: optional fs list entries for fs.list mock.
// 2026-10-09: distinguish append calls from providers and track log reads and writes.
function engineBeneath(
  on: On,
  route = 'claude',
  stdout = 'gpt answer',
  unanswered = 0,
  reason?: string,
  logText = '',
  percentUsed = 42,
  agentList = [] as readonly { type: string; status: string }[],
  entries = [] as readonly { name: string; kind: string; size?: number }[],
) {
  const timeoutMs = [] as (number | undefined)[]
  const written = [] as string[]
  const statuses = [] as (string | undefined)[]
  const appends = [] as string[]
  const logWrites = [] as string[]
  const logReads = [] as string[]
  const files = new Map<string, string>()
  const logs = [] as string[]
  const calls = { kind: 'question', providerExit: 0 as number | null, providerThrows: false, relayed: [] as string[], submitted: [] as string[], launchRecords: [] as string[], files, logs, contextTokens: 0, writeThrows: false, rejectWritePath: '', idThrows: false, providerWait: undefined as Promise<void> | undefined, appends, logWrites, logReads, appendExit: 0, appendThrows: false, modelThrows: false, classified: 0, ran: [] as string[][], timeoutMs, written, systems: [] as string[], statuses, simple: false, sessionModel: 'claude-opus-5-5' }
  // 2026-10-09: inject unavailable session identity for fail-open coverage.
  on('session.id', () => {
    if (calls.idThrows) throw new Error('id failed')
    return { value: 'test-session' } as never
  })
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: calls.contextTokens }, rateLimits: [{ kind: 'five_hour', percentUsed }] } }) as never)
  // 2026-10-09: Spec 05 - session model returns current model name.
  on('session.model', () => ({ value: calls.sessionModel }) as never)
  on('agent.list', () => ({ value: agentList }) as never)
  on('model.complete', (_$, e) => {
    if (calls.modelThrows) throw new Error('classifier failed')
    calls.classified++
    calls.systems.push(e.system)
    timeoutMs.push(e.timeoutMs)
    if (calls.classified <= unanswered) {
      return { value: { isAnswered: false, ...(reason ? { reason } : { text: '' }), usage: {} } } as never
    }
    return { value: { isAnswered: true, text: `{"route":"${route}","reason":"test","kind":"${calls.kind}","simple":${calls.simple}}`, usage: {} } } as never
  })
  on('process.run', async (_$, e) => {
    if (e.argv[0] === '/bin/sh') {
      appends.push(e.init?.stdin ?? '')
      expect(e.argv.slice(0, 3)).toEqual(['/bin/sh', '-c', 'cat >> "$0"'])
      expect(e.init?.timeoutMs).toBe(5000)
      if (calls.appendThrows) throw new Error('append failed')
      // 2026-10-09: append atomically to the requested file.
      if (calls.appendExit === 0) {
        const path = e.argv[3]
        files.set(path, (files.get(path) ?? '') + (e.init?.stdin ?? ''))
        if (path === LOG_FILE) written.push(e.init?.stdin ?? '')
      }
      return { value: { exitCode: calls.appendExit, stdout: '', stderr: '' } } as never
    }
    calls.ran.push([...e.argv])
    if (e.argv[0] === 'node' && e.argv[1].endsWith('/run-job')) calls.launchRecords.push(files.get(e.argv[2]) ?? '')
    if (calls.providerThrows) throw new Error('timeout')
    await calls.providerWait
    return { value: { exitCode: calls.providerExit, stdout, stderr: '' } } as never
  })
  on('ui.log', (_$, e) => { logs.push(e.text); return { value: undefined } as never })
  on('ui.status', (_$, e) => {
    statuses.push(e.text)
    return { value: undefined } as never
  })
  on('fs.read', (_$, e) => {
    if (e.path === LOG_FILE) logReads.push(e.path)
    return { value: files.get(e.path) ?? logText } as never
  })
  on('fs.write', (_$, e) => {
    // 2026-10-09: isolate note write failures from state persistence.
    if (calls.writeThrows || calls.rejectWritePath === e.path) throw new Error('write failed')
    if (e.path === LOG_FILE) logWrites.push(e.text)
    files.set(e.path, e.text)
    if (e.path === LOG_FILE) written.push(e.text)
    return { value: undefined } as never
  })
  on('fs.exists', (_$, e) => ({ value: files.has(e.path) }) as never)
  on('fs.list', (_$, e) => ({ value: e.path === log.ROOT + '/jobs' ? [...files.keys()].filter(p => p.startsWith(e.path + '/') && p.endsWith('.json')).map(p => ({ name: p.split('/').at(-1), kind: 'file' })) : entries }) as never)
  on('fs.stat', (_$, e) => ({ value: { kind: files.has(e.path) ? 'file' : 'other' } }) as never)
  on('session.append', (_$, e, next) => { calls.relayed.push(JSON.stringify(e)); return next(e) })
  return calls
}

test('a prompt the router sends to gpt is answered by codex, not Claude', async ($, on) => {
  const calls = engineBeneath(on, 'gpt')
  on('prompt.submit', () => {
    throw new Error('reached Claude')
  })

  const result = await $.prompt.submit(composer('write a quicksort'))

  expect(result).toEqual({ drop: 'Answered by gpt: gpt answer' })
  expect(calls.ran).toEqual([['codex', 'exec', '--skip-git-repo-check', 'write a quicksort']])

  // 2026-10-08: Change 6 - verify provider log line and router log line fields.
  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const routerLine = lines.find(l => l.part === 'router')
  const providerLine = lines.find(l => l.part === 'provider')
  expect(routerLine?.session).toBe('test-session')
  expect(routerLine?.limits).toEqual({ five_hour: 42 })
  expect(typeof routerLine?.ms).toBe('number')
  expect(providerLine?.part).toBe('provider')
  expect(providerLine?.name).toBe('gpt')
  expect(providerLine?.chars).toBe(10)
})

test('a prompt the router keeps for Claude passes through unchanged', async ($, on) => {
  const calls = engineBeneath(on, 'claude')
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const result = await $.prompt.submit(composer('plan my day'))

  expect(result).toEqual({ text: 'plan my day' })
  expect(calls.classified).toBe(1)
  expect(calls.systems[0]).toContain('is NOT a memory or voice task')
  expect(calls.ran).toEqual([])
})

test('a prompt naming a Claude-only tool skips the router model', async ($, on) => {
  const calls = engineBeneath(on, 'gemini')
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const result = await $.prompt.submit(composer('What did [manager] say in our last Granola meeting?'))

  expect(result).toEqual({ text: 'What did [manager] say in our last Granola meeting?' })
  expect(calls.classified).toBe(0)

  // 2026-10-08: Change 6 - verify router log line has session and limits, but no ms.
  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const routerLine = lines.find(l => l.part === 'router')
  expect(routerLine?.session).toBe('test-session')
  expect(routerLine?.limits).toEqual({ five_hour: 42 })
  expect(routerLine?.ms).toBeUndefined()
})

// 2026-10-09: the drop reason draws about 2000 characters and no line break (live fault, EVAL-LOG row 49).
test('a long provider answer is saved to a file and the drop reason is one short line with the path', async ($, on) => {
  const answer = '# Verdicts\n\n| a | b |\n' + 'word '.repeat(2500)
  const calls = engineBeneath(on, 'gemini', answer)
  on('prompt.submit', () => {
    throw new Error('reached Claude')
  })

  const result = await $.prompt.submit(composer('write a quicksort'))

  const drop = (result as { drop: string }).drop
  const path = drop.match(/Full answer \(\d+ characters\): (\S+\/answer\.md) \| /)?.[1] ?? ''
  expect(drop.startsWith('Answered by gemini. Full answer (' + answer.trim().length + ' characters): ~/Downloads/Projects/routed/')).toBe(true)
  expect(drop.includes('\n')).toBe(false)
  expect(drop.includes('# Verdicts | | a | b | | word word')).toBe(true)
  expect(drop.length).toBeLessThan(1800)
  expect(calls.files.get(path)).toBe(answer.trim() + '\n')
  expect(calls.ran).toEqual([['agy', '-p', 'write a quicksort'], ['mkdir', '-p', path.slice(0, -'/answer.md'.length)]])
})

test('a short provider answer with line breaks is shown on one line and no file is saved', async ($, on) => {
  const calls = engineBeneath(on, 'gpt', 'line one\n\nline two\n')
  on('prompt.submit', () => {
    throw new Error('reached Claude')
  })

  const result = await $.prompt.submit(composer('write a quicksort'))

  expect(result).toEqual({ drop: 'Answered by gpt: line one | line two' })
  expect([...calls.files.keys()].some(p => p.endsWith('/answer.md'))).toBe(false)
})

test('a long provider answer is still shown when the file is not saved', async ($, on) => {
  const calls = engineBeneath(on, 'gemini', 'word '.repeat(2500))
  calls.writeThrows = true
  on('prompt.submit', () => {
    throw new Error('reached Claude')
  })

  const result = await $.prompt.submit(composer('write a quicksort'))

  const drop = (result as { drop: string }).drop
  expect(drop.startsWith('Answered by gemini (full answer not saved): word word')).toBe(true)
  expect(drop.length).toBeLessThan(1800)
})

// 2026-10-09: the answer-row mod draws the saved answer as markdown in a command row (EVAL-LOG row 51).
test('an answer with line breaks is saved and sent to /answer when that command exists', async ($, on) => {
  const calls = engineBeneath(on, 'gemini', '# Title\n\n| a | b |\n')
  const clock = mock.clock(on)
  const shown = [] as (string | undefined)[]
  on('command.list', () => ({ value: [{ name: 'answer' }] }) as never)
  on('command.run', (_$, e) => { shown.push(e.command + ' ' + e.args); return { value: { text: '' } } as never })
  on('prompt.submit', () => {
    throw new Error('reached Claude')
  })

  const result = await $.prompt.submit(composer('write a quicksort'))
  await clock.advance(1)

  const path = [...calls.files.keys()].find(p => p.endsWith('/answer.md')) ?? ''
  expect(calls.files.get(path)).toBe('# Title\n\n| a | b |\n')
  expect(result).toEqual({ drop: 'Answered by gemini (18 characters). The answer is below and in ' + path })
  expect(shown).toEqual(['answer ' + path])
})

test('a one-line answer is not sent to /answer', async ($, on) => {
  const calls = engineBeneath(on, 'gpt')
  const clock = mock.clock(on)
  const shown = [] as string[]
  on('command.list', () => ({ value: [{ name: 'answer' }] }) as never)
  on('command.run', (_$, e) => { shown.push(e.command); return { value: { text: '' } } as never })
  on('prompt.submit', () => {
    throw new Error('reached Claude')
  })

  const result = await $.prompt.submit(composer('write a quicksort'))
  await clock.advance(1)

  expect(result).toEqual({ drop: 'Answered by gpt: gpt answer' })
  expect(shown).toEqual([])
  expect([...calls.files.keys()].some(p => p.endsWith('/answer.md'))).toBe(false)
})

test('a prompt with an attached image stays in Claude and never reaches the router model', async ($, on) => {
  const calls = engineBeneath(on, 'gemini')
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const text = 'What do the dips in this graph come as a result of?[Image #1]'
  const result = await $.prompt.submit(composer(text))

  expect(result).toEqual({ text })
  expect(calls.classified).toBe(0)
  expect(calls.ran).toEqual([])
})

test('a prompt the provider answers with nothing goes to Claude and is not dropped', async ($, on) => {
  const calls = engineBeneath(on, 'gemini', '  \n')
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const result = await $.prompt.submit(composer('write a quicksort'))

  expect(result).toEqual({ text: 'write a quicksort' })
  expect(calls.ran).toEqual([['agy', '-p', 'write a quicksort']])
})

test('a prompt that starts with a provider name goes to that provider without the router model', async ($, on) => {
  const calls = engineBeneath(on, 'claude')
  on('prompt.submit', () => {
    throw new Error('reached Claude')
  })

  const text = 'GEmini explain this: For instance, countries that engaged in mercantilism often distorted their economies'
  const result = await $.prompt.submit(composer(text))

  expect(result).toEqual({ drop: 'Answered by gemini: gpt answer' })
  expect(calls.classified).toBe(0)
  expect(calls.ran).toEqual([['agy', '-p', text]])
})

test('the router model is asked a second time when it gives no answer', async ($, on) => {
  const once = engineBeneath(on, 'gpt', 'gpt answer', 1)
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const result = await $.prompt.submit(composer('write a quicksort'))

  expect(result).toEqual({ drop: 'Answered by gpt: gpt answer' })
  expect(once.classified).toBe(2)
})

test('a prompt goes to Claude when the router model gives no answer twice', async ($, on) => {
  const twice = engineBeneath(on, 'gpt', 'gpt answer', 2)
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const result = await $.prompt.submit(composer('write a quicksort'))

  expect(result).toEqual({ text: 'write a quicksort' })
  expect(twice.classified).toBe(2)
  expect(twice.ran).toEqual([])
})

test('the checker skips progress updates and answers that end with a question', async () => {
  expect(skipReview('Here is the draft.\n\nDo you want me to add it to the doc?')).toBe(true)
  expect(skipReview('The writer agent is still running. I will send you the paragraphs next.')).toBe(true)
  expect(skipReview('C. Political System\n\nCountry X is an electoral democracy...\n\nThe doc is updated.')).toBe(false)
})

test('a reply to Claude stays in Claude and never reaches the router model', async ($, on) => {
  const calls = engineBeneath(on, 'gemini')
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const text = "1. Yup, let's do it.\n2. Doesn't matter.\n3. Let's see for this one!"
  const result = await $.prompt.submit(composer(text))

  expect(result).toEqual({ text })
  expect(calls.classified).toBe(0)
  expect(calls.ran).toEqual([])
  expect(needsConversation('go ahead', false)).toBe(true)
  expect(needsConversation('B', true)).toBe(true)
  expect(needsConversation('write a quicksort', false)).toBe(false)
})

test('a prompt kept for Claude carries the delegate note as context', async ($, on) => {
  engineBeneath(on, 'claude')
  on('prompt.submit', (_$, e) => ({ text: e.text, context: e.context }))

  const viaModel = await $.prompt.submit(composer('build a study guide from my class notes'))
  const viaRule = await $.prompt.submit(composer('fill the gaps in my day plan'))

  expect(viaModel.context?.[0]).toContain('scripts/ask-gemini')
  expect(viaRule.context?.[0]).toContain('scripts/ask-gemini')
})

test('the checker keeps only tagged issues, capped by answer size, and a reviewer failure starts no revision', () => {
  const feedback = 'Here are the issues:\n- [GOAL] a -> b\n2. [ERROR] c -> d\n[RIGOR] e -> f\n[GOAL] g -> h\nAlso the tone is off.'
  expect(maxIssues('x'.repeat(300))).toBe(1)
  expect(maxIssues('x'.repeat(3000))).toBe(3)
  expect(parseIssues(feedback, 1)).toEqual(['[GOAL] a -> b'])
  expect(parseIssues(feedback, 3)).toEqual(['[GOAL] a -> b', '[ERROR] c -> d', '[RIGOR] e -> f'])
  expect(parseIssues('PASS', 3)).toEqual([])
  expect(parseIssues('(gpt failed, exit 1) network error', 3)).toEqual([])
  expect(reviewPrompt('fill them', 'x'.repeat(300)).includes('at most 1 issue,')).toBe(true)
  expect(revisionPrompt('gpt', ['[GOAL] a -> b']).includes('Keep every fact')).toBe(true)
})

test('a prompt that asks for bots stays in Claude with the spawn gate, not the delegate note', async ($, on) => {
  const calls = engineBeneath(on, 'gemini')
  let context: readonly string[] = []
  on('prompt.submit', (_$, e) => {
    context = e.context ?? []
    return { text: e.text }
  })

  // Isaac's wording on 2026-10-07.
  await $.prompt.submit(composer('Create a research bot that handles each of the topics.'))

  expect(calls.classified).toBe(0)
  expect(context.length).toBe(1)
  expect(context[0]).toContain('GATE')
  expect(context[0]).toContain('model: "sonnet"')
  expect(context[0]).toContain('ask-gpt')
})

test('the bot rule matches delegation wording and not a product called a bot', () => {
  expect(wantsBots('Create a professor feedback bot that reads the summaries')).toBe(true)
  expect(wantsBots('use subagents to check each file')).toBe(true)
  expect(wantsBots('review the rental bot answers')).toBe(false)
  expect(wantsBots('write a quicksort')).toBe(false)
})

// 2026-10-08: route to Claude immediately when the router model times out.
test('a prompt goes to Claude without retry when the router model times out', async ($, on) => {
  const calls = engineBeneath(on, 'gpt', 'gpt answer', 1, 'aborted')
  on('prompt.submit', (_$, e) => ({ text: e.text }))

  const result = await $.prompt.submit(composer('write a quicksort'))

  expect(result).toEqual({ text: 'write a quicksort' })
  expect(calls.classified).toBe(1)
  expect(calls.ran).toEqual([])
  expect(calls.timeoutMs).toEqual([5000])
  // 2026-10-08: check the appended decision so an older timeout cannot satisfy this test.
  expect(calls.written.some(l => l.trim().split('\n').pop()?.includes('router model timed out'))).toBe(true)
})

// 2026-10-08: answers ending in a question only skip review when under 600 characters.
test('a long deliverable ending in a question is not skipped by the checker', () => {
  const deliverable =
    'Here is the weekly report on infrastructure health and migration steps.\n\n' +
    'x'.repeat(1500) +
    '\n\nThe weekly compound review is due (it has never been run). Do you want me to run it?'
  expect(skipReview(deliverable)).toBe(false)
  expect(skipReview('Here is the draft.\n\nDo you want me to add it to the doc?')).toBe(true)
})

// 2026-10-08: reviewPrompt includes previous answer tail for replies and omits it otherwise.
test('reviewPrompt includes previous answer tail when provided and omits it when empty', () => {
  expect(reviewPrompt('yes, do it', 'x'.repeat(300), 'TAIL-TEXT')).toContain('<previous_answer>\nTAIL-TEXT\n</previous_answer>')
  expect(reviewPrompt('fill them', 'x'.repeat(300)).includes('<previous_answer>')).toBe(false)
})

// 2026-10-08: severity classification for reviewer issues and reviewPrompt definition.
test('isHigh identifies HIGH severity issues and reviewPrompt instructs severity marking', () => {
  expect(isHigh('[ERROR] [HIGH] a -> b')).toBe(true)
  expect(isHigh('[GOAL][HIGH] a -> b')).toBe(true)
  expect(isHigh('[GOAL] [LOW] a -> b')).toBe(false)
  expect(isHigh('[GOAL] a -> b')).toBe(false)
  expect(parseIssues('- [ERROR] [HIGH] a -> b\n[GOAL] [LOW] c -> d', 3).length).toBe(2)
  expect(reviewPrompt('fill them', 'x'.repeat(300))).toContain('HIGH means the user would act wrongly')
})

// 2026-10-08: routerSystem pure function formatting classifier system prompt.
test('routerSystem formats rules, provider names, memory rules, and reserve condition', () => {
  const normal = routerSystem('RULES', ['gpt', 'gemini'], false)
  expect(normal).toContain('RULES')
  expect(normal).toContain('"gpt", "gemini"')
  expect(normal).toContain('is NOT a memory or voice task')
  expect(normal.includes('usage reserve')).toBe(false)

  const reserve = routerSystem('RULES', ['gpt', 'gemini'], true)
  expect(reserve).toContain('usage reserve')
})

// 2026-10-09: the first prompt of a session gets a text that favors an external task.
test('routerSystem adds the new-work text only for the first prompt of a session', () => {
  expect(routerSystem('RULES', ['gpt', 'gemini'], false, true)).toContain('No answer has been given in this session')
  expect(routerSystem('RULES', ['gpt', 'gemini'], false, false).includes('No answer has been given')).toBe(false)
  expect(routerSystem('RULES', ['gpt', 'gemini'], false).includes('No answer has been given')).toBe(false)
})

// 2026-10-08: Change 7 - turn completion logs codex, agy, and agent calls for the main turn.
test('turn completion logs counts for codex, agy, and spawned agents on the main loop', async ($, on) => {
  const calls = engineBeneath(on, 'claude')
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('agent.spawn', () => ({ model: 'sonnet', agentId: 'a1' }))
  on('turn.complete', () => ({ text: 'x' }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  // 2026-10-08: prior calls must be cleared when a main turn starts.
  await $.tool.call({ tool: 'Bash', command: 'codex exec -C /tmp old' })
  await $.tool.call({ tool: 'Bash', command: 'ask-gemini old' })
  await $.agent.spawn({ prompt: 'previous task' })
  await $.turn.start({ text: 'new task', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'codex exec -C /tmp x' })
  await $.tool.call({ tool: 'Bash', command: 'agy --mode plan -p "q"' })
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.agent.spawn({ prompt: 'delegate task' })
  await $.turn.complete({ answer: 'x', durationMs: 5, isAborted: false, turnId: 't1', reason: 'aborted' })

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const turnLine = lines.find(l => l.part === 'turn')
  expect(turnLine).toBeDefined()
  expect(turnLine?.turnId).toBe('t1')
  expect(turnLine?.codex).toBe(1)
  expect(turnLine?.agy).toBe(1)
  expect(turnLine?.agents).toEqual(['sonnet'])
})

// 2026-10-08: Change 8 - /router bad marks the last router decision of this session as wrong.
test('/router bad marks the last router decision of this session as wrong and logs a mark line', async ($, on) => {
  const line1 = JSON.stringify({ at: '2026-10-08T10:00:00.000Z', part: 'router', session: 'other-session', route: 'claude', prompt: 'first prompt' })
  const line2 = JSON.stringify({ at: '2026-10-08T10:01:00.000Z', part: 'router', session: 'test-session', route: 'gemini', prompt: 'explain this mercantilism' })
  const line3 = JSON.stringify({ at: '2026-10-08T10:02:00.000Z', part: 'checker', session: 'test-session', verdict: 'pass' })
  const logText = `${line2}\n${line1}\n${line3}\n`

  const calls = engineBeneath(on, 'claude', 'gpt answer', 0, undefined, logText)

  const result = await $.command.run({ command: 'router', args: 'bad' })

  expect(result.text).toBe('Marked as wrong: gemini for "explain this mercantilism"')

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const markLine = lines.find(l => l.part === 'mark')
  expect(markLine).toBeDefined()
  expect(markLine?.verdict).toBe('bad')
  expect(markLine?.decisionAt).toBe('2026-10-08T10:01:00.000Z')
  expect(markLine?.route).toBe('gemini')
  expect(markLine?.prompt).toBe('explain this mercantilism')
})

// 2026-10-08: Change 8 - /router bad with empty log returns no router decision message.
test('/router bad with an empty log returns no router decision message and writes nothing', async ($, on) => {
  const calls = engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '')

  const result = await $.command.run({ command: 'router', args: 'bad' })

  expect(result.text).toBe('No router decision from this session is in the log.')

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const markLine = lines.find(l => l.part === 'mark')
  expect(markLine).toBeUndefined()
  expect(calls.written).toEqual([])
})

// 2026-10-08: AMENDMENT 1 - direct test of lastRouterLine helper.
test('lastRouterLine finds the last router line for the given session and skips non-JSON lines', () => {
  const text = [
    'not valid json',
    JSON.stringify({ at: '2026-10-08T10:00:00.000Z', part: 'router', session: 's1', route: 'claude', prompt: 'p1' }),
    JSON.stringify({ at: '2026-10-08T10:01:00.000Z', part: 'router', session: 's2', route: 'gpt', prompt: 'p2' }),
    JSON.stringify({ at: '2026-10-08T10:02:00.000Z', part: 'checker', session: 's1', verdict: 'pass' }),
    JSON.stringify({ at: '2026-10-08T10:03:00.000Z', part: 'router', session: 's1', route: 'gemini', prompt: 'p3' }),
    JSON.stringify({ at: '2026-10-08T10:04:00.000Z', part: 'router', session: 's2', route: 'gpt', prompt: 'p4' }),
    JSON.stringify({ at: '2026-10-08T10:05:00.000Z', part: 'checker', session: 's1', verdict: 'pass' }),
    'another non-json line',
  ].join('\n')

  const found = lastRouterLine(text, 's1')
  expect(found).toEqual({
    at: '2026-10-08T10:03:00.000Z',
    part: 'router',
    session: 's1',
    route: 'gemini',
    prompt: 'p3',
  })
  expect(lastRouterLine(text, 'other-session')).toBeUndefined()
  expect(lastRouterLine('', 's1')).toBeUndefined()
})

// 2026-10-08: AMENDMENT 1 - direct test of usedPercent helper.
test('usedPercent converts rateLimits array to kind-to-percentUsed object', () => {
  expect(usedPercent([
    { kind: 'five_hour', percentUsed: 23.5 },
    { kind: 'seven_day', percentUsed: 7 },
  ])).toEqual({
    five_hour: 23.5,
    seven_day: 7,
  })
  expect(usedPercent([])).toEqual({})
})

// 2026-10-08: definitionModel extracts model from frontmatter or returns undefined.
test('definitionModel extracts model from frontmatter', () => {
  expect(definitionModel('---\nname: x\nmodel: sonnet\n---\nbody')).toBe('sonnet')
  expect(definitionModel('---\nname: x\nmodel: inherit\n---\nbody')).toBe('inherit')
  expect(definitionModel('no frontmatter\nmodel: opus')).toBeUndefined()
  expect(definitionModel('')).toBeUndefined()
  // 2026-10-08: an empty model must not consume the next frontmatter field.
  expect(definitionModel('---\nmodel: \nname: x\n---')).toBeUndefined()
})

// 2026-10-08: spawnModel resolves call model, definition model, and parent model.
test('spawnModel resolves call model, definition model, and parent model', () => {
  expect(spawnModel(undefined, undefined, 'claude-opus-5-5')).toBe('claude-opus-5-5')
  expect(spawnModel(undefined, 'sonnet', 'claude-opus-5-5')).toBe('sonnet')
  expect(spawnModel('haiku', 'inherit', 'claude-opus-5-5')).toBe('haiku')
  expect(spawnModel(undefined, 'inherit', 'claude-opus-5-5')).toBe('claude-opus-5-5')
})

// 2026-10-08: spawnDenial blocks Opus spawns when model-router skill is not loaded.
test('spawnDenial refuses Opus unless model-router skill is loaded', () => {
  expect(spawnDenial('claude-opus-5-5', false)).toContain('SPAWN GATE')
  expect(spawnDenial('claude-opus-5-5', true)).toBeUndefined()
  expect(spawnDenial('sonnet', false)).toBeUndefined()
  expect(spawnDenial('', false)).toBeUndefined()
})

// 2026-10-08: breakerWindow and breakerDenial calculate reserve threshold and denial message.
test('breakerWindow and breakerDenial identify reserve breach and format denial', () => {
  expect(breakerWindow([{ kind: 'five_hour', percentUsed: 89.9 }], 10)).toBeUndefined()
  const window = { kind: 'five_hour', percentUsed: 90 }
  expect(breakerWindow([window], 10)).toEqual(window)
  const denial = breakerDenial({ kind: 'five_hour', percentUsed: 91, resetsAt: '2026-10-08T20:00:00Z' })
  expect(denial).toContain('/router go')
  expect(denial).toContain('91%')
  expect(denial).toContain('2026-10-08T20:00:00Z')
  expect(denial).toContain('which part of this task used the most usage')
})

// 2026-10-08: spawn gate blocks Opus subagent spawn without explicit sonnet model or router skill.
test('spawn gate blocks Opus subagent spawn when router skill is not loaded', async ($, on) => {
  const calls = engineBeneath(on)
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  const result = await $.agent.spawn({ parentModel: 'claude-opus-5-5', subagentType: 'general-purpose' } as never)

  expect(result.deny).toContain('SPAWN GATE')
  expect(spawned).toBe(0)
  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const gateLine = lines.find(l => l.part === 'gate')
  expect(gateLine).toBeDefined()
  expect(gateLine?.verdict).toBe('blocked')
})

// 2026-10-08: spawn gate allows subagent spawn with explicit sonnet model.
test('spawn gate allows Opus subagent spawn when model is sonnet', async ($, on) => {
  engineBeneath(on)
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  const result = await $.agent.spawn({ parentModel: 'claude-opus-5-5', model: 'sonnet', subagentType: 'general-purpose' } as never)

  expect(result.deny).toBeUndefined()
  expect(spawned).toBe(1)
})

// 2026-10-08: spawn gate allows subagent spawn when agent definition file specifies model sonnet.
test('spawn gate allows subagent spawn when agent definition file specifies model sonnet', async ($, on) => {
  engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '---\nmodel: sonnet\n---')
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  const result = await $.agent.spawn({ parentModel: 'claude-opus-5-5', subagentType: 'general-purpose' } as never)

  expect(result.deny).toBeUndefined()
  expect(spawned).toBe(1)
})

// 2026-10-08: spawn gate allows Opus subagent spawn after model-router skill is loaded.
test('spawn gate allows Opus subagent spawn after model-router skill is loaded', async ($, on) => {
  engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  // 2026-10-08: prove the gate is active before loading the skill.
  const blocked = await $.agent.spawn({ parentModel: 'claude-opus-5-5', subagentType: 'general-purpose' } as never)
  expect(blocked.deny).toContain('SPAWN GATE')
  expect(spawned).toBe(0)

  await $.tool.call({ tool: 'Skill', skill: 'model-router' } as never)
  const result = await $.agent.spawn({ parentModel: 'claude-opus-5-5', subagentType: 'general-purpose' } as never)

  expect(result.deny).toBeUndefined()
  expect(spawned).toBe(1)
})

// 2026-10-08: reserve breaker at 91% stops Bash calls and logs once, while allowing Skill calls.
test('reserve breaker at 91% stops Bash calls and logs once, while allowing Skill calls', async ($, on) => {
  const calls = engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '', 91)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })

  const bash1 = await $.tool.call({ tool: 'Bash', command: 'ls' } as never)
  expect(bash1.deny).toContain('RESERVE BREAKER')

  const bash2 = await $.tool.call({ tool: 'Bash', command: 'pwd' } as never)
  expect(bash2.deny).toContain('RESERVE BREAKER')

  const skill = await $.tool.call({ tool: 'Skill', skill: 'other-skill' } as never)
  expect(skill.deny).toBeUndefined()

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const breakerLines = lines.filter(l => l.part === 'breaker' && l.verdict === 'stopped')
  expect(breakerLines.length).toBe(1)
})

// 2026-10-08: reserve breaker exempts planning sessions started via planning skill.
test('reserve breaker at 91% does not stop Bash call in planning session', async ($, on) => {
  engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '', 91)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })
  // 2026-10-08: prove the breaker is active before granting the planning exemption.
  const blocked = await $.tool.call({ tool: 'Bash', command: 'ls' } as never)
  expect(blocked.deny).toContain('RESERVE BREAKER')
  await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
  const result = await $.tool.call({ tool: 'Bash', command: 'ls' } as never)

  expect(result.deny).toBeUndefined()
})

// 2026-10-08: /router go disables reserve breaker for the session and allows Bash call.
test('/router go disables reserve breaker for the session and allows Bash call', async ($, on) => {
  engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '', 91)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })
  // 2026-10-08: prove the command actually lifts an active breaker.
  const blocked = await $.tool.call({ tool: 'Bash', command: 'ls' } as never)
  expect(blocked.deny).toContain('RESERVE BREAKER')
  const cmd = await $.command.run({ command: 'router', args: 'go' })
  expect(cmd.text).toBe('Reserve breaker off for this session.')

  const result = await $.tool.call({ tool: 'Bash', command: 'ls' } as never)
  expect(result.deny).toBeUndefined()
})

// 2026-10-08: reserve breaker at 91% stops non-planning agent spawn and allows planning agent spawn.
test('reserve breaker at 91% stops non-planning agent spawn and allows planning agent spawn', async ($, on) => {
  engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '', 91)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })

  const general = await $.agent.spawn({ subagentType: 'general-purpose', model: 'sonnet' } as never)
  expect(general.deny).toContain('RESERVE BREAKER')
  expect(spawned).toBe(0)

  const planning = await $.agent.spawn({ subagentType: 'carryover-sync', model: 'sonnet' } as never)
  expect(planning.deny).toBeUndefined()
  expect(spawned).toBe(1)
})

// 2026-10-08: reserve breaker at 42% does not stop Bash call.
test('reserve breaker at 42% does not stop Bash call', async ($, on) => {
  engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '', 42)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })
  const result = await $.tool.call({ tool: 'Bash', command: 'ls' } as never)

  expect(result.deny).toBeUndefined()
})

// 2026-10-08: context nudge calls ui.status once when tokens reach threshold.
test('session.measure triggers context nudge once when tokens reach threshold', async ($, on) => {
  const calls = engineBeneath(on)
  calls.files.set(log.ROOT + '/config.json', JSON.stringify({ handoff: false }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))

  await $.session.measure({
    context: { window: 200000, tokens: 150000 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 91 }],
    changed: ['context'],
  })

  expect(calls.statuses).toContain(CONTEXT_NUDGE)
  const firstCount = calls.statuses.filter(s => s === CONTEXT_NUDGE).length
  expect(firstCount).toBe(1)

  await $.session.measure({
    context: { window: 200000, tokens: 160000 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 91 }],
    changed: ['context'],
  })

  const secondCount = calls.statuses.filter(s => s === CONTEXT_NUDGE).length
  expect(secondCount).toBe(1)
})

// 2026-10-08: capDenial checks running non-planning subagents count against max limit.
test('capDenial checks running non-planning subagents count against max limit', () => {
  const twoRunning = [
    { type: 'general-purpose', status: 'running' },
    { type: 'general-purpose', status: 'running' },
  ]
  expect(capDenial(twoRunning, CONFIG.planningAgents, 2)).toContain('2 subagents already run')

  const oneRunningOneIdle = [
    { type: 'general-purpose', status: 'running' },
    { type: 'general-purpose', status: 'idle' },
  ]
  expect(capDenial(oneRunningOneIdle, CONFIG.planningAgents, 2)).toBeUndefined()

  const twoPlanning = [
    { type: 'class-planner', status: 'running' },
    { type: 'class-planner', status: 'running' },
  ]
  expect(capDenial(twoPlanning, CONFIG.planningAgents, 2)).toBeUndefined()
})

// 2026-10-08: subagent cap blocks non-planning spawn when at limit, exempts planning agents.
test('subagent cap blocks non-planning spawn when 2 agents running but allows planning spawn', async ($, on) => {
  const runningAgents = [
    { type: 'general-purpose', status: 'running' },
    { type: 'general-purpose', status: 'running' },
  ]
  const calls = engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '', 42, runningAgents)
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  const general = await $.agent.spawn({ subagentType: 'general-purpose', model: 'sonnet' } as never)
  expect(general.deny).toContain('2 subagents already run')
  expect(spawned).toBe(0)

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const gateLine = lines.find(l => l.part === 'gate' && l.reason === 'cap')
  expect(gateLine).toBeDefined()
  expect(gateLine?.verdict).toBe('blocked')

  const planning = await $.agent.spawn({ subagentType: 'class-planner', model: 'sonnet' } as never)
  expect(planning.deny).toBeUndefined()
  expect(spawned).toBe(1)
})

// 2026-10-08: planning agents are exempt from Opus spawn gate without skill loaded.
test('planning agents are exempt from Opus spawn gate without skill loaded', async ($, on) => {
  engineBeneath(on)
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  const result = await $.agent.spawn({ parentModel: 'claude-opus-5-5', subagentType: 'daily-plan-builder' } as never)

  expect(result.deny).toBeUndefined()
  expect(spawned).toBe(1)
})

// 2026-10-15: only the planningAgents allowlist is exempt; any other agent file is under every limit.
test('agent files outside the planningAgents allowlist are not exempt from spawn gate', async ($, on) => {
  const entries = [
    { name: 'brand-new-agent.md', kind: 'file', size: 1 },
    { name: 'daily-plan-builder.md', kind: 'file', size: 1 },
  ]
  engineBeneath(on, 'claude', 'gpt answer', 0, undefined, '', 42, [], entries)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })

  const planning = await $.agent.spawn({ parentModel: 'claude-opus-5-5', subagentType: 'daily-plan-builder' } as never)
  expect(planning.deny).toBeUndefined()
  expect(spawned).toBe(1)

  const brandNew = await $.agent.spawn({ parentModel: 'claude-opus-5-5', subagentType: 'brand-new-agent' } as never)
  expect(brandNew.deny).toContain('SPAWN GATE')
  expect(spawned).toBe(1)
})

test('CONFIG.claudeOnly does not match Notion and still matches gmail and calendar', () => {
  expect(CONFIG.claudeOnly.test('summarize my Notion page')).toBe(false)
  expect(CONFIG.claudeOnly.test('check my gmail')).toBe(true)
  expect(CONFIG.claudeOnly.test('what is on my calendar')).toBe(true)
})

test('DELEGATE and SPAWN_GATE both include GUARDRAIL and neither includes never send private data', () => {
  expect(DELEGATE).toContain(GUARDRAIL)
  expect(SPAWN_GATE).toContain(GUARDRAIL)
  expect(DELEGATE.includes('never send private data')).toBe(false)
  expect(SPAWN_GATE.includes('never send private data')).toBe(false)
})

test('GUARDRAIL includes No secret or key', () => {
  expect(GUARDRAIL).toContain('No secret or key')
})


// 2026-10-09: module file URLs resolve to decoded roots and other inputs use the live fallback.
test('rootFrom resolves hook file URLs and falls back for other inputs', () => {
  expect(log.rootFrom('file:///a/b%20c/hooks/log.ts')).toBe('/a/b c')
  expect(log.rootFrom('')).toBe('~/.claude/mods/agent-router')
  expect(log.rootFrom('https://example.com/hooks/log.ts')).toBe('~/.claude/mods/agent-router')
  expect(log.rootFrom('file:///a/other/log.ts')).toBe('~/.claude/mods/agent-router')
})

// 2026-10-09: Claude routing appends exactly one line without rewriting the log.
test('Claude routing appends once without fs.write', async ($, on) => {
  const calls = engineBeneath(on)
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  await $.prompt.submit(composer('plan my day'))
  expect(calls.appends.length).toBe(1)
  expect(calls.logWrites).toEqual([])
  expect(calls.logReads).toEqual([])
  expect(calls.ran).toEqual([])
  expect(JSON.parse(calls.written[0]).part).toBe('router')
})

// 2026-10-09: a failed append preserves existing lines with the read/write fallback.
test('append exit 1 falls back to reading and writing the log', async ($, on) => {
  const old = '{"part":"old"}\n'
  const calls = engineBeneath(on, 'claude', 'gpt answer', 0, undefined, old)
  calls.appendExit = 1
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  await $.prompt.submit(composer('plan my day'))
  expect(calls.appends.length).toBe(1)
  expect(calls.logReads).toEqual([LOG_FILE])
  expect(calls.logWrites).toEqual([old + calls.appends[0]])
})

// 2026-10-09: rejected append calls also fall back without interrupting the prompt.
test('rejected append falls back to fs.write', async ($, on) => {
  const calls = engineBeneath(on)
  calls.appendThrows = true
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  expect(await $.prompt.submit(composer('plan my day'))).toEqual({ text: 'plan my day' })
  expect(calls.appends.length).toBe(1)
  expect(calls.logWrites).toEqual(calls.appends)
})

// 2026-10-09: router and turn paths preserve both lines without whole-file writes.
test('router and turn logging append two complete lines', async ($, on) => {
  const calls = engineBeneath(on)
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.complete', () => ({ text: '' }))
  await $.prompt.submit(composer('plan my day'))
  await $.turn.start({ text: 'plan my day', turnId: 't1' })
  await $.turn.complete({ answer: '', durationMs: 5, isAborted: true, turnId: 't1', reason: 'aborted' })
  expect(calls.appends.length).toBe(2)
  expect(calls.logWrites).toEqual([])
  expect(calls.written.join('').trim().split('\n').map(line => JSON.parse(line).part)).toEqual(['router', 'turn'])
})

// 2026-10-09: an unexpected classifier error must pass the original prompt onward once.
test('model.complete throwing leaves the prompt unchanged and resolves', async ($, on) => {
  const calls = engineBeneath(on)
  calls.modelThrows = true
  let forwarded = 0
  on('prompt.submit', (_$, e) => {
    forwarded++
    return { text: e.text }
  })
  expect(await $.prompt.submit(composer('plan my day'))).toEqual({ text: 'plan my day' })
  expect(forwarded).toBe(1)
})

// 2026-10-09: pure context accounting and every gate branch.
test('context token accounting includes caches and missing counts', () => {
  expect(context.stepTokens(null)).toBe(0)
  expect(context.stepTokens({})).toBe(0)
  expect(context.stepTokens({ input_tokens: 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3, output_tokens: 4 })).toBe(10)
})

for (const branch of ['ok', 'note', 'skill', 'planning', 'inform', 'grace', 'agent', 'stopped']) {
  // 2026-10-09: each gate branch is independently exercised.
  test('contextGate ' + branch, () => {
    const state = { ...context.newContextState(150000), phase: 'stopping' as const }
    const gate = (tool = 'Read', planning = false) => context.contextGate(state, tool, planning)
    if (branch === 'ok') expect(context.contextGate(context.newContextState(1), 'Read', false).allow).toBe(true)
    if (branch === 'note') {
      // 2026-10-09: note tools have no exemption after grace.
      for (const tool of ['Write', 'Edit']) expect(context.contextGate({ ...state, isInformed: true, grace: 0 }, tool, false).allow).toBe(false)
    }
    if (branch === 'skill') expect(gate('Skill').allow).toBe(true)
    if (branch === 'planning') expect(gate('Read', true).allow).toBe(true)
    if (branch === 'inform') { expect(gate().allow).toBe(false); expect(gate().state.isInformed).toBe(true) }
    if (branch === 'grace') {
      let current = { ...state, isInformed: true }
      for (let i = 0; i < 5; i++) {
        const r = context.contextGate(current, 'Read', false)
        expect(r.allow).toBe(true)
        current = r.state
      }
      expect(current.grace).toBe(0)
      expect(context.contextGate(current, 'Read', false).allow).toBe(false)
    }
    if (branch === 'agent') expect(context.contextGate({ ...state, isInformed: true }, 'Agent', false).allow).toBe(false)
    if (branch === 'stopped') expect(context.contextGate({ ...state, phase: 'stopped' }, 'Read', true).allow).toBe(false)
  })
}

// 2026-10-09: notices and fallback retain actionable handoff details.
test('context notices and fallback contain the required instructions', () => {
  const state = context.newContextState(150000)
  const notice = context.stoppedNotice(state, '/note')
  expect(notice).toContain('/router more')
  expect(notice).toContain('Read /note and continue from "Next step"')
  expect(context.contextDenial(state, '/note')).toContain('[agent-router] CONTEXT LIMIT:')
  expect(context.handoffPrompt(state, '/note')).toContain('Do not continue the task.')
  // 2026-10-09: both instructions require answer text rather than a tool.
  for (const prompt of [context.contextDenial(state, '/note'), context.handoffPrompt(state, '/note')]) {
    expect(prompt).toContain('Call no tool for the note.')
    expect(prompt).toContain('a line "# HANDOFF"')
    expect(prompt).toContain('The router saves it to /note.')
  }
  const note = context.fallbackNote('goal', ['/a', '/b'], ['worker'])
  for (const heading of ['Goal', 'Done', 'Not done', 'Half-changed files or pages', 'Next step']) expect(note).toContain('## ' + heading)
  for (const text of ['/a', '/b', 'worker', 'Not recorded (Claude wrote no note)']) expect(note).toContain(text)
})

// 2026-10-09: reusable context engine with controllable usage and captured handoff prompts.
function contextEngine(on: On, tokens = 150000, feedback = 'gpt answer') {
  const calls = engineBeneath(on, 'claude', feedback)
  const prompts = [] as string[]
  const stepCalls = [] as string[]
  on('prompt.submit', (_$, e) => { prompts.push(e.text); return { text: e.text } })
  on('turn.step', async function* (_$, e) {
    stepCalls.push(e.turnId)
    return { turnId: e.turnId, index: e.index, answer: 'answer', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: tokens, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'test' } }
  })
  on('tool.call', () => ({ result: {} }) as never)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'sonnet' }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', () => ({ turnId: 't1' }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  const stateFile = log.ROOT + '/state/test-session.json'
  const note = log.ROOT + '/handoffs/test-session.md'
  return Object.assign(calls, { prompts, stepCalls, stateFile, note, state: () => JSON.parse(calls.files.get(stateFile) ?? '{"phase":"ok"}') })
}

// 2026-10-09: consume streaming results including the terminal return value.
async function finishStep($: import('claude-code').EngineInterface, agentId?: string) {
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'test', messageCount: 1, ...(agentId ? { agentId } : {}) })
  let item = await stream.next()
  while (!item.done) item = await stream.next()
  return item.value
}

// 2026-10-09: model answers carry the note for router persistence.
const answerNote = '# HANDOFF\n## Goal\ngoal\n## Done\ndone\n## Not done\nnone\n## Half-changed files or pages\nnone\n## Next step\ncontinue\n'

const completion = { turnId: 't1', answer: 'done', durationMs: 1, isAborted: false, reason: 'answer' as const }

// 2026-10-09: threshold, grace, note denial, and subagent isolation.
test('context step threshold gates main calls with five grace calls', async ($, on) => {
  const c = contextEngine(on)
  await finishStep($)
  expect(c.state().phase).toBe('stopping')
  expect(c.written.map(l => JSON.parse(l)).filter(l => l.part === 'context').length).toBe(1)
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toContain('CONTEXT LIMIT')
  for (let i = 0; i < 5; i++) expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toBeUndefined()
  expect(c.state().grace).toBe(0)
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toContain('CONTEXT LIMIT')
  expect((await $.tool.call({ tool: 'Write', file_path: c.note, content: 'note' } as never)).deny).toContain('CONTEXT LIMIT')
  expect((await $.agent.spawn({ subagentType: 'general-purpose', model: 'sonnet' } as never)).deny).toContain('CONTEXT LIMIT')
  expect((await $.tool.call({ tool: 'Read', file_path: '/a', agentId: 'a1' } as never)).deny).toBeUndefined()
})

// 2026-10-09: persist below-limit usage without stopping tools.
test('context below threshold stays ok', async ($, on) => {
  const c = contextEngine(on, 149999)
  await finishStep($)
  expect(c.state().phase).toBe('ok')
  expect(c.state().tokens).toBe(149999)
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toBeUndefined()
})

// 2026-10-09: planning stays exempt across tools, prompts, and turn completion.
test('planning at the limit stays ok and nudges once', async ($, on) => {
  const c = contextEngine(on)
  await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
  await finishStep($)
  for (let i = 0; i < 8; i++) expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toBeUndefined()
  await $.turn.complete(completion)
  expect(c.prompts.length).toBe(0)
  expect(c.state().phase).toBe('ok')
  expect((await $.prompt.submit({ text: 'continue planning', origin: { kind: 'composer' } })).drop).toBeUndefined()
  await finishStep($)
  await $.session.measure({ context: { tokens: 160000 }, rateLimits: [], changed: ['context'] })
  expect(c.statuses.filter(s => s === CONTEXT_NUDGE).length).toBe(1)
  expect(c.written.some(l => JSON.parse(l).verdict === 'stopping')).toBe(false)
})

// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('written handoff stops without review or another prompt', async ($, on) => {
  const c = contextEngine(on)
  await $.prompt.submit(composer('plan my day'))
  await $.turn.start({ text: 'plan my day', turnId: 't1' })
  c.prompts.length = 0
  await finishStep($)
  await $.turn.complete({ ...completion, answer: 'A deliverable. '.repeat(150) + '\n' + answerNote })
  expect(c.files.get(c.note)).toBe(answerNote)
  expect(c.state().isNoteWritten).toBe(true)
  expect(c.state().phase).toBe('stopped')
  expect(c.logs.join('\n')).toContain('Context limit: this session is stopped')
  expect(c.ran).toEqual([])
  expect(c.prompts).toEqual([])
  expect(c.statuses).toContain('checker: skipped (context limit)')
})

// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('missing handoff prompts once then writes fallback and accepts subagent result', async ($, on) => {
  const c = contextEngine(on)
  await $.prompt.submit(composer('plan my day'))
  await $.turn.start({ text: 'plan my day', turnId: 't1' })
  await $.tool.call({ tool: 'Edit', file_path: '/changed' } as never)
  c.prompts.length = 0
  await finishStep($)
  await $.turn.complete(completion)
  await $.turn.complete(completion)
  expect(c.prompts.length).toBe(1)
  expect(c.state().phase).toBe('stopped')
  expect(c.files.get(c.note)).toContain('/changed')
  expect(c.files.get(c.note)).toContain('plan my day')
  await $.turn.complete({ ...completion, agentId: 'a1', answer: 'subagent result' })
  expect(c.files.get(c.note.replace('.md', '.agents.md'))).toContain('## Subagent result (a1)')
  expect(c.files.get(c.note.replace('.md', '.agents.md'))).toContain('subagent result')
})

// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('saved stopped state blocks composer and main model but permits slash and subagent', async ($, on) => {
  const c = contextEngine(on)
  c.files.set(c.stateFile, JSON.stringify({ phase: 'stopped', limit: 150000, tokens: 150000, grace: 0, isInformed: true, isAsked: true, isNoteWritten: true }))
  expect((await $.prompt.submit(composer('plan my day'))).drop).toContain('/router more')
  expect(c.classified).toBe(0)
  expect((await $.prompt.submit(composer('/router bad'))).text).toBe('/router bad')
  const stopped = await finishStep($)
  expect(stopped.answer).toContain('Context limit:')
  expect(stopped.stopReason).toBe('end_turn')
  expect(stopped.usage).toBe(null)
  expect(stopped.toolUses).toEqual([])
  await finishStep($)
  expect(c.written.map(l => JSON.parse(l)).filter(l => l.part === 'context' && l.verdict === 'refused').length).toBe(2)
  expect(c.stepCalls).toEqual([])
  await finishStep($, 'a1')
  expect(c.stepCalls.length).toBe(1)
})

// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('more raises context limit while go only changes reserve breaker', async ($, on) => {
  const c = contextEngine(on)
  await finishStep($)
  await $.turn.complete(completion)
  await $.turn.complete(completion)
  await $.command.run({ command: 'router', args: 'go' })
  expect(c.state().phase).toBe('stopped')
  const r = await $.command.run({ command: 'router', args: 'more' })
  expect(r.text).toContain('200000')
  expect(c.state().phase).toBe('ok')
  expect(c.state().grace).toBe(5)
  expect((await $.prompt.submit(composer('plan my day'))).drop).toBeUndefined()
})

// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('configured context limit and handoff toggle preserve config keys', async ($, on) => {
  const c = contextEngine(on, 30000)
  c.files.set(log.ROOT + '/config.json', JSON.stringify({ contextLimit: 30000, extra: 7 }))
  await finishStep($)
  expect(c.state().phase).toBe('stopping')
  expect((await $.command.run({ command: 'router', args: 'handoff' })).text).toBe('Context handoff off.')
  expect(JSON.parse(c.files.get(log.ROOT + '/config.json')!).extra).toBe(7)
})

// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('handoff disabled step only nudges and permits tools', async ($, on) => {
  const c = contextEngine(on)
  c.files.set(log.ROOT + '/config.json', '{"handoff":false}')
  await finishStep($)
  expect(c.state().phase).toBe('ok')
  expect(c.statuses).toContain(CONTEXT_NUDGE)
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toBeUndefined()
})

// 2026-10-09: hold a review in flight while the main loop reaches stopped.
// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('flagged detached review cannot revise after context stops', async ($, on) => {
  const c = contextEngine(on, 150000, 'VERDICT: FAIL\n[ERROR] [HIGH] The stated result is factually wrong.')
  let release!: () => void
  c.providerWait = new Promise<void>(resolve => { release = resolve })
  await $.prompt.submit(composer('plan my day'))
  await $.turn.start({ text: 'plan my day', turnId: 't1' })
  c.prompts.length = 0
  await $.turn.complete({ ...completion, answer: 'A complete factual deliverable. '.repeat(150) })
  expect(c.ran.length).toBe(1)
  await finishStep($)
  // 2026-10-09: complete the handoff through answer text while review is pending.
  await $.turn.complete({ ...completion, answer: answerNote })
  expect(c.files.get(c.note)).toBe(answerNote)
  expect(c.state().phase).toBe('stopped')
  release()
  // 2026-10-09: wait for the detached review to finish its engine calls.
  for (let i = 0; i < 40 && !c.written.some(l => l.includes('flagged, not revised (context limit)')); i++) await new Promise(resolve => setTimeout(resolve, 5))
  expect(c.written.some(l => l.includes('flagged, not revised (context limit)'))).toBe(true)
  expect(c.prompts).toEqual([])
  expect(c.written.some(l => l.includes('flagged, revising'))).toBe(false)
  expect(c.statuses.some(s => s?.includes('→ revising'))).toBe(false)
})

// 2026-10-09: more is based on current usage and cannot disable the reserve breaker.
// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('more uses current usage and leaves the reserve breaker active', async ($, on) => {
  const c = contextEngine(on)
  await $.session.measure({ context: { tokens: 210000, window: 250000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 91 }], changed: ['context'] })
  expect(c.state().phase).toBe('stopping')
  c.contextTokens = 210000
  expect((await $.command.run({ command: 'router', args: 'more' })).text).toBe('Context limit for this session is now 260000 tokens.')
  expect(c.state().phase).toBe('ok')
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toContain('RESERVE BREAKER')
})

// 2026-10-09: corrupt saved state resets safely and config is read only once.
// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('bad saved state resets and config is loaded lazily once', async ($, on) => {
  const c = contextEngine(on, 30000)
  c.files.set(c.stateFile, '{"phase":"stopped"}')
  c.files.set(log.ROOT + '/config.json', '{"contextLimit":30000}')
  await finishStep($)
  expect(c.state().phase).toBe('stopping')
  c.files.set(log.ROOT + '/config.json', '{"handoff":false}')
  await $.turn.complete(completion)
  expect((await $.prompt.submit(composer('new task'))).drop).toContain('Context limit:')
})

// 2026-10-09: context composer gate precedes the routing toggle.
// 2026-10-09: exercise the context handoff lifecycle through engine hooks.
test('stopped composer remains blocked with routing disabled', async ($, on) => {
  const c = contextEngine(on)
  await $.command.run({ command: 'router', args: '' })
  await finishStep($)
  await $.turn.complete(completion)
  await $.turn.complete(completion)
  expect((await $.prompt.submit(composer('new task'))).drop).toContain('Context limit:')
  expect(c.classified).toBe(0)
})

// 2026-10-09: another allowance uses a fresh note even when the old file remains.
test('more requests a fresh round note and old states default to round zero', async ($, on) => {
  const c = contextEngine(on)
  c.files.set(c.stateFile, JSON.stringify({ phase: 'stopped', limit: 150000, tokens: 150000, grace: 0, isInformed: true, isAsked: true, isNoteWritten: true }))
  c.files.set(c.note, 'old note')
  await $.command.run({ command: 'router', args: 'more' })
  await $.session.measure({ context: { tokens: 200000 }, rateLimits: [], changed: ['context'] })
  await $.turn.complete(completion)
  expect(c.prompts.length).toBe(1)
  expect(c.prompts[0]).toContain('test-session-2.md')
  expect(c.state().round).toBe(1)
  expect(context.newContextState(1).round).toBe(0)
})

// 2026-10-09: simultaneous late results cannot establish or overwrite the main note.
test('subagent results append separately and tolerate missing answers', async ($, on) => {
  const c = contextEngine(on)
  await finishStep($)
  await Promise.all([
    $.turn.complete({ ...completion, agentId: 'a1', answer: undefined } as never),
    $.turn.complete({ ...completion, agentId: 'a2', answer: 'second result' }),
  ])
  expect(c.state().isNoteWritten).toBe(false)
  expect(c.files.has(c.note)).toBe(false)
  const path = c.note.replace('.md', '.agents.md')
  expect(c.files.get(path)).toContain('## Subagent result (a1)')
  expect(c.files.get(path)).toContain('## Subagent result (a2)')
  await $.turn.complete(completion)
  expect(c.prompts.length).toBe(1)
  expect(c.prompts[0]).toContain('Results of subagents that end later are saved to ' + path + '; name that file in the note.')
})

// 2026-10-09: planning answers never save handoff notes or stop spawning.
test('planning session stays exempt after its answer', async ($, on) => {
  const c = contextEngine(on)
  await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
  await finishStep($)
  await $.turn.complete({ ...completion, answer: answerNote })
  expect(c.files.get(c.note)).toBeUndefined()
  expect(c.state().phase).toBe('ok')
  expect((await $.agent.spawn({ subagentType: CONFIG.planningAgents[0] } as never)).deny).toBeUndefined()
})

// 2026-10-09: a new registration recovers planning from persisted state.
test('saved planning state restores stopping exemptions on reload', async ($, on) => {
  const c = contextEngine(on)
  c.files.set(c.stateFile, JSON.stringify({ ...context.newContextState(150000), phase: 'stopping', isPlanning: true }))
  for (let i = 0; i < 8; i++) expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toBeUndefined()
  expect((await $.agent.spawn({ subagentType: CONFIG.planningAgents[0] } as never)).deny).toBeUndefined()
})

// 2026-10-09: save planning at the transition for the next registration.
test('planning transition persists its exemption', async ($, on) => {
  const c = contextEngine(on)
  await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
  await finishStep($)
  expect(c.state().isPlanning).toBe(true)
})

// 2026-10-09: running agents belong after the next-step sentence.
test('fallback lists agents after next step', () => {
  const note = context.fallbackNote('goal', ['/a'], ['worker'])
  expect(note.indexOf('Still-running subagents:') > note.indexOf('Read the files above and ask Isaac.')).toBe(true)
})

// 2026-10-09: missing usage cannot rearm the legacy nudge.
test('zero context measurement does not reset nudge', async ($, on) => {
  const c = contextEngine(on)
  c.files.set(log.ROOT + '/config.json', '{"handoff":false}')
  for (const tokens of [150000, 0, 150000]) await $.session.measure({ context: { tokens }, rateLimits: [], changed: ['context'] })
  expect(c.statuses.filter(s => s === CONTEXT_NUDGE).length).toBe(1)
})

// 2026-10-09: failed persistence must preserve the consumed stream result and in-memory gate.
test('context write failures leave step result and stopping gate intact', async ($, on) => {
  const c = contextEngine(on)
  c.writeThrows = true
  expect((await finishStep($)).answer).toBe('answer')
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toContain('CONTEXT LIMIT')
})

// 2026-10-09: failed initialization disables context once and passes work.
test('context identity failure passes composer and tool calls', async ($, on) => {
  const c = contextEngine(on)
  c.idThrows = true
  expect((await $.prompt.submit(composer('plan my day'))).text).toBe('plan my day')
  expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toBeUndefined()
  expect(c.statuses.filter(s => s === 'context handoff: off (state not loaded)').length).toBe(1)
})

// 2026-10-09: an idle limit turns the next composer prompt into the sole note request.
test('idle limit forwards handoff instructions and saves the typed next step', async ($, on) => {
  const c = contextEngine(on)
  await $.session.measure({ context: { tokens: 150000 }, rateLimits: [], changed: ['context'] })
  const result = await $.prompt.submit(composer('build a new page'))
  expect(result.text?.startsWith('[agent-router] CONTEXT LIMIT:')).toBe(true)
  expect(result.text).toContain('Isaac typed this new prompt. Do not do it. Copy it under "Next step" in the note:\nbuild a new page')
  expect(c.classified).toBe(0)
  expect(c.state().isAsked).toBe(true)
  expect(c.written.some(l => l.includes('handoff-asked'))).toBe(true)
  await $.turn.complete({ ...completion, answer: answerNote })
  expect(c.files.get(c.note)).toBe(answerNote)
  expect(c.state().phase).toBe('stopped')
  expect((await $.prompt.submit(composer('another task'))).drop).toContain('Context limit:')
})

// 2026-10-09: a context stop during revision must not suppress the next normal review.
test('revision context stop resets checker for more', async ($, on) => {
  const c = contextEngine(on, 150000, 'VERDICT: FAIL\n[ERROR] [HIGH] The stated result is factually wrong.')
  await $.prompt.submit(composer('plan my day'))
  await $.turn.start({ text: 'plan my day', turnId: 't1' })
  await $.turn.complete({ ...completion, answer: 'A complete factual deliverable. '.repeat(150) })
  for (let i = 0; i < 40 && c.prompts.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 5))
  expect(c.prompts.length).toBe(2)
  await finishStep($)
  await $.turn.complete(completion)
  await $.command.run({ command: 'router', args: 'more' })
  await $.prompt.submit(composer('plan my week'))
  await $.turn.start({ text: 'plan my week', turnId: 't2' })
  await $.turn.complete({ ...completion, turnId: 't2', answer: 'Another complete factual deliverable. '.repeat(150) })
  expect(c.ran.length).toBe(2)
  // 2026-10-09: let the second detached review finish before disposing its engine.
  for (let i = 0; i < 40 && c.prompts.length < 5; i++) await new Promise(resolve => setTimeout(resolve, 5))
  expect(c.prompts.length).toBe(5)
})

// 2026-10-09: extract only the final marked note with a next-step heading.
test('noteFrom returns the marked note with a final newline', () => {
  expect(context.noteFrom('Answer\n  ' + answerNote.trim() + '  \n')).toBe(answerNote)
})

// 2026-10-09: headings without an exact marker are ordinary answer text.
test('noteFrom rejects missing or inexact marks', () => {
  expect(context.noteFrom('## Next step\ncontinue')).toBe('')
  expect(context.noteFrom('# HANDOFF extra\n## Next step\ncontinue')).toBe('')
})

// 2026-10-09: incomplete notes cannot establish the handoff.
test('noteFrom rejects a mark without a next step', () => {
  expect(context.noteFrom('# HANDOFF\n## Goal\ngoal')).toBe('')
})

// 2026-10-09: the last mark wins even when an earlier note was complete.
test('noteFrom selects the last mark', () => {
  expect(context.noteFrom('# HANDOFF\n## Next step\nold\n' + answerNote)).toBe(answerNote)
  expect(context.noteFrom(answerNote + '# HANDOFF\n## Goal\nincomplete')).toBe('')
})

// 2026-10-09: failed answer and fallback writes preserve the prompt-once lifecycle.
test('rejected note write asks once then stops even if fallback fails', async ($, on) => {
  const c = contextEngine(on)
  await finishStep($)
  c.rejectWritePath = c.note
  await $.turn.complete({ ...completion, answer: answerNote })
  expect(c.prompts.length).toBe(1)
  expect(c.prompts[0]).toContain('Call no tool for the note.')
  expect(c.state().phase).toBe('stopping')
  expect(c.state().isNoteWritten).toBe(false)
  expect(c.files.has(c.note)).toBe(false)
  await $.turn.complete({ ...completion, answer: answerNote })
  expect(c.prompts.length).toBe(1)
  expect(c.state().phase).toBe('stopped')
  expect(c.logs.join('\n')).toContain('Context limit: this session is stopped')
})

// 2026-10-09: loading planning clears all stop flags while preserving accounting.
for (const phase of ['stopping', 'stopped']) {
  test('planning skill recovers a ' + phase + ' session', async ($, on) => {
    const c = contextEngine(on)
    c.files.set(c.stateFile, JSON.stringify({ ...context.newContextState(150000), phase, tokens: 160000, round: 2, grace: 0, isInformed: true, isAsked: true, isNoteWritten: true }))
    expect((await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)).deny).toBeUndefined()
    expect(c.state()).toEqual({ ...context.newContextState(150000), tokens: 160000, round: 2, isPlanning: true })
    expect((await $.prompt.submit({ text: 'continue planning', origin: { kind: 'composer' } })).drop).toBeUndefined()
    expect(c.written.map(l => JSON.parse(l)).filter(l => l.part === 'context' && l.verdict === 'planning-exempt').length).toBe(1)
  })
}

// 2026-10-09: each fresh registration restores exemption even from legacy stop phases.
for (const phase of ['ok', 'stopping', 'stopped']) {
  test('saved planning above the limit is exempt in phase ' + phase, async ($, on) => {
    const c = contextEngine(on, 160000)
    c.files.set(c.stateFile, JSON.stringify({ ...context.newContextState(150000), phase, tokens: 160000, isPlanning: true }))
    await finishStep($)
    expect(c.stepCalls.length).toBe(1)
    expect((await $.tool.call({ tool: 'Read', file_path: '/a' } as never)).deny).toBeUndefined()
    expect((await $.prompt.submit({ text: 'continue planning', origin: { kind: 'composer' } })).drop).toBeUndefined()
    await $.turn.complete({ ...completion, answer: answerNote })
    await $.turn.complete({ ...completion, agentId: 'a1' })
    expect(c.prompts.length).toBe(1)
    expect(c.files.get(c.note)).toBeUndefined()
    expect(c.files.get(context.agentsPath(log.ROOT, 'test-session'))).toBeUndefined()
  })
}

// 2026-10-09: every provider failure returns the prompt without relaying error text.
for (const failure of ['exit', 'null', 'throw', 'empty', 'jetski', 'refusal']) {
  test('question failure ' + failure, async ($, on) => {
    const c = engineBeneath(on, 'gpt', failure === 'empty' ? '' : failure === 'jetski' ? 'jetski: no output produced' : failure === 'refusal' ? "I cannot do that" : 'error text')
    if (failure === 'exit') c.providerExit = 1
    if (failure === 'null') c.providerExit = null
    if (failure === 'throw') c.providerThrows = true
    on('prompt.submit', (_$, e) => e)
    const r = await $.prompt.submit(composer('gpt explain gravity'))
    expect(r.text).toBe('gpt explain gravity')
    expect(r.context).toContain(DELEGATE)
    expect(c.relayed.length).toBe(0)
    expect(c.logs.join(' ')).toContain('sent to Claude')
  })
}
// 2026-10-09: exercise persisted jobs through a controllable engine clock.
function jobEngine(on: On) {
  const c = engineBeneath(on, 'gpt')
  c.kind = 'task'
  const clock = mock.clock(on)
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('command.register', () => ({ value: undefined }) as never)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('turn.start', (_$, e) => e as never)
  on('prompt.submit', (_$, e) => { if (e.origin.kind === 'plugin') c.submitted.push(e.text + '\n' + (e.context ?? []).join('\n')); return e })
  return { c, clock }
}
// 2026-10-09: creation ordering and copied input are observable before launch.
test('task starts a recorded job and copies input', async ($, on) => {
  const { c } = jobEngine(on)
  c.files.set('/source.txt', 'ordinary data')
  const r = await $.prompt.submit(composer('gpt task: build from /source.txt'))
  expect(c.launchRecords.length).toBe(1)
  const job = JSON.parse(c.launchRecords[0])
  expect(job.prompt).toBe('build from /source.txt')
  expect(job.state).toBe('running')
  expect(c.ran.some(a => a[0] === 'cp')).toBe(true)
  expect(r.drop).toContain(job.id)
})
// 2026-10-09: task exclusions never run the question provider.
for (const condition of ['jobs off', 'planning', 'running', 'secret prompt', 'secret file', 'secret path', 'phase']) {
  test('job excluded ' + condition, async ($, on) => {
    const { c } = jobEngine(on)
    let text = 'gpt task: build from /source.txt'
    c.files.set('/source.txt', condition === 'secret file' ? 'token=abc' : 'data')
    if (condition === 'jobs off') c.files.set(log.ROOT + '/config.json', '{"jobs":false}')
    if (condition === 'planning') await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
    if (condition === 'running') c.files.set(log.ROOT + '/jobs/old.json', JSON.stringify({ id: 'old', session: 'test-session', state: 'running' }))
    if (condition === 'secret prompt') text += ' token=abc'
    if (condition === 'secret path') text += ' /tmp/.env'
    if (condition === 'phase') c.files.set(context.statePath(log.ROOT, 'test-session'), JSON.stringify({ ...context.newContextState(150000), phase: 'stopped' }))
    await $.prompt.submit(composer(text))
    expect(c.launchRecords.length).toBe(0)
    expect(c.ran.some(a => ['codex', 'agy'].includes(a[0]))).toBe(false)
    if (condition.startsWith('secret')) expect(c.written.join(' ')).not.toContain('token=abc')
  })
}
// 2026-10-09: an external question with a secret runs no provider and logs no prompt.
test('question with a secret stays in Claude', async ($, on) => {
  const c = engineBeneath(on, 'gpt')
  on('prompt.submit', (_$, e) => ({ text: e.text, context: e.context }))
  const result = await $.prompt.submit(composer('why does token=abc fail'))
  expect(result.text).toBe('why does token=abc fail')
  expect(c.ran.length).toBe(0)
  expect(c.written.join(' ')).not.toContain('token=abc')
  expect(c.written.join(' ')).toContain('secret pattern; kept in Claude')
})
// 2026-10-09: disk records recover after registration and are processed once per session.
for (const outcome of ['ok', 'failed', 'dead', 'young', 'other']) {
  test('poll persisted job ' + outcome, async ($, on) => {
    const { c, clock } = jobEngine(on)
    const record = log.ROOT + '/jobs/old.json'
    c.files.set(record, JSON.stringify({ id: 'old', session: outcome === 'other' ? 'other' : 'test-session', provider: 'gpt', prompt: 'original', folder: '/work', state: 'running', startedAt: new Date(Date.now() - (outcome === 'dead' ? 60000 : 0)).toISOString(), isRelayed: false, isReturned: false }))
    if (!['dead', 'young'].includes(outcome)) c.files.set(log.ROOT + '/jobs/old.result.json', JSON.stringify({ ok: outcome === 'ok', reason: 'exit 1', answer: 'done', changed: ['made.txt'] }))
    await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })
    await clock.advance(30000)
    expect(c.relayed.length).toBe(outcome === 'ok' ? 1 : 0)
    expect(c.submitted.length).toBe(['failed', 'dead'].includes(outcome) ? 1 : 0)
    if (outcome === 'failed') expect(c.submitted[0]).toContain('original\n\n[agent-router] Job old with gpt failed (exit 1)')
    expect(c.classified).toBe(0)
    expect(c.launchRecords.length).toBe(0)
    expect(JSON.parse(c.files.get(record)!).state).toBe(['other', 'young'].includes(outcome) ? 'running' : outcome === 'ok' ? 'done' : 'failed')
  })
}
// 2026-10-09: explicit local commands and prefix skip classification.
test('job commands and claude prefix', async ($, on) => {
  const { c, clock } = jobEngine(on)
  expect((await $.command.run({ command: 'router', args: 'job' })).text).toBe('No job in this session.')
  expect((await $.command.run({ command: 'router', args: 'keep' })).text).toBe('No running job.')
  expect((await $.command.run({ command: 'router', args: 'jobs' })).text).toBe('Jobs off.')
  expect((await $.command.run({ command: 'router', args: 'jobs' })).text).toBe('Jobs on.')
  expect((await $.prompt.submit(composer('CLAUDE: do work'))).text).toBe('do work')
  expect(c.classified).toBe(0)
  await $.prompt.submit(composer('gpt task: build'))
  expect((await $.command.run({ command: 'router', args: 'job' })).text).toContain('running')
  expect((await $.command.run({ command: 'router', args: 'keep' })).text).toContain('kept by Isaac')
  await clock.advance(1)
  expect(c.submitted.length).toBe(1)
})

// 2026-10-09: setup failure leaves a handled record and forwards with delegation context.
test('job setup failure returns to Claude', async ($, on) => {
  const { c } = jobEngine(on)
  c.providerExit = 1
  const r = await $.prompt.submit(composer('gpt task: build'))
  expect(r.context).toContain(DELEGATE)
  expect(c.launchRecords.length).toBe(0)
  expect(c.written.some(l => JSON.parse(l).noJob === 'setup failed')).toBe(true)
  const record = [...c.files.entries()].find(([p]) => p.startsWith(log.ROOT + '/jobs/'))
  expect(JSON.parse(record![1]).isReturned).toBe(true)
})
// 2026-10-09: context exclusions must be visible even when the existing stop gate wins.
test('stopped context logs the job exclusion', async ($, on) => {
  const { c } = jobEngine(on)
  c.files.set(context.statePath(log.ROOT, 'test-session'), JSON.stringify({ ...context.newContextState(150000), phase: 'stopped' }))
  await $.prompt.submit(composer('gpt task: build'))
  expect(c.written.some(l => JSON.parse(l).noJob === 'phase not ok')).toBe(true)
})
// 2026-10-09: rule-based Claude routes also record kind and the failed job gate.
test('rule route includes kind and noJob', async ($, on) => {
  const { c } = jobEngine(on)
  await $.prompt.submit(composer('check gmail'))
  const line = c.written.map(l => JSON.parse(l)).find(l => l.part === 'router')
  expect(line.kind).toBe('question')
  expect(line.noJob).toBe('route is claude')
})

// 2026-10-09: Spec 03b - relayed job result enables follow-up with parent context without classifier.
test('after a relayed result a short prompt starts a follow-up job without classification', async ($, on) => {
  const { c, clock } = jobEngine(on)
  const r1 = await $.prompt.submit(composer('gpt task: build base project'))
  expect(c.launchRecords.length).toBe(1)
  const parentJob = JSON.parse(c.launchRecords[0])
  expect(r1.drop).toContain(parentJob.id)

  c.files.set(log.ROOT + '/jobs/' + parentJob.id + '.result.json', JSON.stringify({
    ok: true,
    answer: 'completed initial build',
    providerSession: 'thread-parent-123',
    changed: ['output.txt'],
  }))
  await clock.advance(15000)
  expect(c.relayed.length).toBe(1)
  expect(c.relayed[0]).toContain('Your next short prompt goes to this job.')
  expect(c.logs.some(l => l.includes('Your next short prompt goes to this job. Start a prompt with "claude:" to give it to Claude.'))).toBe(true)

  const classifiedBefore = c.classified
  const r2 = await $.prompt.submit(composer('fix the typo in output.txt'))
  expect(c.classified).toBe(classifiedBefore)
  expect(c.launchRecords.length).toBe(2)
  const followJob = JSON.parse(c.launchRecords[1])
  expect(followJob.parent).toBe(parentJob.id)
  expect(followJob.folder).toBe(parentJob.folder)
  expect(followJob.resumeSession).toBe('thread-parent-123')
  expect(followJob.prompt).toBe('fix the typo in output.txt')
  expect(r2.drop).toContain(`(follow-up to ${parentJob.id})`)

  const routerLines = c.written.map(w => JSON.parse(w)).filter(l => l.part === 'router')
  const followLog = routerLines.find(l => l.job === followJob.id)
  expect(followLog?.by).toBe('rule')
  expect(followLog?.reason).toBe(`follow-up to job ${parentJob.id}`)
  expect(followLog?.route).toBe(parentJob.provider)
})

// 2026-10-09: Spec 03b - claude prefix, long prompt, claude-only keywords, or main turn start skip follow-up.
for (const reason of ['claude prefix', 'long prompt', 'claudeOnly keyword', 'main turn']) {
  test('follow-up excluded by ' + reason, async ($, on) => {
    const { c, clock } = jobEngine(on)
    await $.prompt.submit(composer('gpt task: initial build'))
    const parentJob = JSON.parse(c.launchRecords[0])
    c.files.set(log.ROOT + '/jobs/' + parentJob.id + '.result.json', JSON.stringify({
      ok: true,
      answer: 'done',
      providerSession: 'thread-parent-123',
    }))
    await clock.advance(15000)
    expect(c.relayed.length).toBe(1)

    if (reason === 'main turn') {
      await $.turn.start({ turnId: 'turn-1', text: 'turn starting' })
    }
    const text = reason === 'claude prefix'
      ? 'claude: fix typo'
      : reason === 'long prompt'
        ? 'implement another complete system with many details '.repeat(8)
        : reason === 'claudeOnly keyword'
          ? 'check my canvas'
          : 'fix typo'
    const r = await $.prompt.submit(composer(text))
    // The made-up classifier starts a new job for a prompt that reaches it; that job has no parent.
    expect(c.launchRecords.slice(1).some(l => JSON.parse(l).parent)).toBe(false)
    if (['claude prefix', 'claudeOnly keyword'].includes(reason)) expect(c.launchRecords.length).toBe(1)
    if (reason === 'claude prefix') expect(r.text).toBe('fix typo')
  })
}

// 2026-10-09: Spec 03b - parent job with no providerSession gives no follow-up.
test('parent with no providerSession gives no follow-up', async ($, on) => {
  const { c, clock } = jobEngine(on)
  await $.prompt.submit(composer('gpt task: initial build'))
  const parentJob = JSON.parse(c.launchRecords[0])
  c.files.set(log.ROOT + '/jobs/' + parentJob.id + '.result.json', JSON.stringify({
    ok: true,
    answer: 'done',
  }))
  await clock.advance(15000)
  expect(c.relayed.length).toBe(1)

  await $.prompt.submit(composer('fix typo'))
  expect(c.launchRecords.slice(1).some(l => JSON.parse(l).parent)).toBe(false)
  expect(c.relayed[0]).not.toContain('Your next short prompt')
})

// 2026-10-09: Spec 03b - follow-up with a secret goes to Claude.
test('follow-up with a secret goes to Claude', async ($, on) => {
  const { c, clock } = jobEngine(on)
  await $.prompt.submit(composer('gpt task: initial build'))
  const parentJob = JSON.parse(c.launchRecords[0])
  c.files.set(log.ROOT + '/jobs/' + parentJob.id + '.result.json', JSON.stringify({
    ok: true,
    answer: 'done',
    providerSession: 'thread-parent-123',
  }))
  await clock.advance(15000)
  expect(c.relayed.length).toBe(1)

  const r = await $.prompt.submit(composer('use token=abc12345678901234567890 for next step'))
  expect(r.text).toContain('token=abc')
  expect(r.context).toContain(DELEGATE)
  expect(c.launchRecords.length).toBe(1)
  expect(c.written.join(' ')).not.toContain('token=abc')
  expect(c.written.join(' ')).toContain('secret pattern; kept in Claude')
})

// 2026-10-09: Spec 03b - /router bad with running job, done job, and second bad.
test('/router bad with a running job, done job, and second router bad', async ($, on) => {
  const { c, clock } = jobEngine(on)

  // 1. Running job
  await $.prompt.submit(composer('gpt task: build task one'))
  const runningJob = JSON.parse(c.launchRecords[0])
  c.files.set(log.ROOT + '/jobs/' + runningJob.id + '.pid', '12345')

  const badRunning = await $.command.run({ command: 'router', args: 'bad' })
  expect(badRunning.text).toContain('Marked as wrong:')
  expect(badRunning.text).toContain(' The task goes to Claude.')
  expect(c.written.some(l => JSON.parse(l).part === 'mark' && JSON.parse(l).verdict === 'bad')).toBe(true)
  const savedRunning = JSON.parse(c.files.get(log.ROOT + '/jobs/' + runningJob.id + '.json')!)
  expect(savedRunning.state).toBe('kept')
  expect(savedRunning.isReturned).toBe(true)
  await clock.advance(1)
  expect(c.submitted.length).toBe(1)
  expect(c.submitted[0]).toContain('kept by Isaac')

  // 2. Done job
  await $.prompt.submit(composer('gpt task: build task two'))
  const doneJob = JSON.parse(c.launchRecords[1])
  c.files.set(log.ROOT + '/jobs/' + doneJob.id + '.result.json', JSON.stringify({ ok: true, answer: 'done two', changed: ['two.txt'] }))
  await clock.advance(15000)
  expect(c.relayed.length).toBe(1)

  const badDone = await $.command.run({ command: 'router', args: 'bad' })
  expect(badDone.text).toContain('Marked as wrong:')
  expect(badDone.text).toContain(' The task goes to Claude.')
  const savedDone = JSON.parse(c.files.get(log.ROOT + '/jobs/' + doneJob.id + '.json')!)
  expect(savedDone.isReturned).toBe(true)
  await clock.advance(1)
  expect(c.submitted.length).toBe(2)
  expect(c.submitted[1]).toContain('marked wrong by Isaac')

  // 3. Second /router bad on same decision
  const badAgain = await $.command.run({ command: 'router', args: 'bad' })
  expect(badAgain.text).toContain('Marked as wrong:')
  expect(badAgain.text).not.toContain(' The task goes to Claude.')
  await clock.advance(1)
  expect(c.submitted.length).toBe(2)
})

// 2026-10-09: Spec 03b - follow-up failure note names parent job, folder, and changed files.
test('follow-up failure names parent job, folder, and changed files', async ($, on) => {
  const { c, clock } = jobEngine(on)
  await $.prompt.submit(composer('gpt task: build first'))
  const parentJob = JSON.parse(c.launchRecords[0])
  c.files.set(log.ROOT + '/jobs/' + parentJob.id + '.result.json', JSON.stringify({ ok: true, answer: 'done', providerSession: 'sess-1' }))
  await clock.advance(15000)

  await $.prompt.submit(composer('fix typo'))
  const followJob = JSON.parse(c.launchRecords[1])
  c.files.set(log.ROOT + '/jobs/' + followJob.id + '.result.json', JSON.stringify({ ok: false, reason: 'syntax error', changed: ['fixed.txt'] }))
  await clock.advance(15000)
  expect(c.submitted.length).toBe(1)
  expect(c.submitted[0]).toContain(parentJob.id)
  expect(c.submitted[0]).toContain(followJob.folder)
  expect(c.submitted[0]).toContain('fixed.txt')
  expect(c.submitted[0]).toContain('fix typo')
})

// 2026-10-09: Spec 04 - pure gate returns deny on third lookup of a turn unless already refused.
test('webGate pure function passes 0 and 1, denies 2, and passes 2 with isRefused', () => {
  expect(context.CONFIG.webLookupsPerTurn).toBe(2)
  expect(context.webGate(0, false)).toBeUndefined()
  expect(context.webGate(1, false)).toBeUndefined()
  expect(context.webGate(2, false)).toEqual({ deny: context.WEB_GATE })
  expect(context.webGate(2, true)).toBeUndefined()
  expect(context.webGate(3, true)).toBeUndefined()
  expect(context.WEB_GATE).toContain(context.GUARDRAIL)
  expect(context.WEB_GATE).toContain('GATE: this turn made 2 web lookups.')
})

// 2026-10-09: Spec 04 - third WebSearch of a turn is denied with WEB_GATE and fourth passes.
test('the third WebSearch of a turn is denied with WEB_GATE and the fourth passes', async ($, on) => {
  const calls = engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'research task', turnId: 't1' })
  const call1 = await $.tool.call({ tool: 'WebSearch', query: 'first search' } as never)
  expect(call1.deny).toBeUndefined()

  const call2 = await $.tool.call({ tool: 'WebSearch', query: 'second search' } as never)
  expect(call2.deny).toBeUndefined()

  const call3 = await $.tool.call({ tool: 'WebSearch', query: 'third search' } as never)
  expect(call3.deny).toBe(context.WEB_GATE)

  const call4 = await $.tool.call({ tool: 'WebSearch', query: 'fourth search' } as never)
  expect(call4.deny).toBeUndefined()

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const gateLine = lines.find(l => l.part === 'gate' && l.verdict === 'web-refused')
  expect(gateLine).toBeDefined()
  expect(gateLine?.tool).toBe('WebSearch')
  expect(gateLine?.turnId).toBe('t1')
})

// 2026-10-09: Spec 04 - mix of WebFetch and WebSearch counts together towards gate.
test('a mix of WebFetch and WebSearch counts together', async ($, on) => {
  engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'mixed lookups', turnId: 't1' })
  const call1 = await $.tool.call({ tool: 'WebSearch', query: 'q' } as never)
  expect(call1.deny).toBeUndefined()

  const call2 = await $.tool.call({ tool: 'WebFetch', url: 'https://example.com' } as never)
  expect(call2.deny).toBeUndefined()

  const call3 = await $.tool.call({ tool: 'WebFetch', url: 'https://example.com/2' } as never)
  expect(call3.deny).toBe(context.WEB_GATE)

  const call4 = await $.tool.call({ tool: 'WebSearch', query: 'q2' } as never)
  expect(call4.deny).toBeUndefined()
})

// 2026-10-09: Spec 04 - new turn starts the count again and can refuse again.
test('a new turn starts the count again and can refuse again', async ($, on) => {
  engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  // Turn 1
  await $.turn.start({ text: 'turn 1', turnId: 't1' })
  await $.tool.call({ tool: 'WebSearch', query: 't1-1' } as never)
  await $.tool.call({ tool: 'WebSearch', query: 't1-2' } as never)
  const t1_3 = await $.tool.call({ tool: 'WebSearch', query: 't1-3' } as never)
  expect(t1_3.deny).toBe(context.WEB_GATE)

  // Turn 2
  await $.turn.start({ text: 'turn 2', turnId: 't2' })
  const t2_1 = await $.tool.call({ tool: 'WebSearch', query: 't2-1' } as never)
  expect(t2_1.deny).toBeUndefined()
  const t2_2 = await $.tool.call({ tool: 'WebSearch', query: 't2-2' } as never)
  expect(t2_2.deny).toBeUndefined()
  const t2_3 = await $.tool.call({ tool: 'WebSearch', query: 't2-3' } as never)
  expect(t2_3.deny).toBe(context.WEB_GATE)
})

// 2026-10-09: Spec 04 - subagent calls are not counted and never refused.
test('subagent calls are not counted and never refused', async ($, on) => {
  engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'subagent test', turnId: 't1' })
  for (let i = 0; i < 5; i++) {
    const sub = await $.tool.call({ tool: 'WebSearch', query: `sub-${i}`, agentId: 'sub-agent-1' } as never)
    expect(sub.deny).toBeUndefined()
  }

  const main1 = await $.tool.call({ tool: 'WebSearch', query: 'main-1' } as never)
  expect(main1.deny).toBeUndefined()
  const main2 = await $.tool.call({ tool: 'WebSearch', query: 'main-2' } as never)
  expect(main2.deny).toBeUndefined()
  const main3 = await $.tool.call({ tool: 'WebSearch', query: 'main-3' } as never)
  expect(main3.deny).toBe(context.WEB_GATE)
})

// 2026-10-09: Spec 04 - planning session is never refused by web gate.
test('a planning session is never refused by web gate', async ($, on) => {
  engineBeneath(on)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })
  await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
  await $.turn.start({ text: 'plan work', turnId: 't1' })

  for (let i = 0; i < 5; i++) {
    const r = await $.tool.call({ tool: 'WebSearch', query: `search-${i}` } as never)
    expect(r.deny).toBeUndefined()
  }
})

// 2026-10-09: Spec 04 - webGate: false in config disables the gate.
test('webGate: false in config disables the gate', async ($, on) => {
  const calls = engineBeneath(on)
  calls.files.set(log.ROOT + '/config.json', JSON.stringify({ webGate: false }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'unrestricted research', turnId: 't1' })
  for (let i = 0; i < 5; i++) {
    const r = await $.tool.call({ tool: 'WebSearch', query: `search-${i}` } as never)
    expect(r.deny).toBeUndefined()
  }
})

// 2026-10-09: Spec 04 - /router web toggles webGate in config and replies.
test('/router web toggles webGate in config and replies', async ($, on) => {
  const calls = engineBeneath(on)
  calls.files.set(log.ROOT + '/config.json', JSON.stringify({ jobs: true }))

  const off = await $.command.run({ command: 'router', args: 'web' })
  expect(off.text).toBe('Web gate off.')
  expect(JSON.parse(calls.files.get(log.ROOT + '/config.json')!).webGate).toBe(false)

  const onCmd = await $.command.run({ command: 'router', args: 'web' })
  expect(onCmd.text).toBe('Web gate on.')
  expect(JSON.parse(calls.files.get(log.ROOT + '/config.json')!).webGate).toBe(true)
})

// 2026-10-09: Spec 04 - research subagent spawn is refused once and passes on retry.
test('a web-research spawn is refused one time and passes on the second try', async ($, on) => {
  const calls = engineBeneath(on)
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'spawn bot', turnId: 't1' })
  const first = await $.agent.spawn({
    subagentType: 'general-purpose',
    model: 'sonnet',
    prompt: 'search the web for modern rust async patterns',
  } as never)
  expect(first.deny).toBe(context.WEB_GATE)
  expect(spawned).toBe(0)

  const second = await $.agent.spawn({
    subagentType: 'general-purpose',
    model: 'sonnet',
    prompt: 'search the web for modern rust async patterns',
  } as never)
  expect(second.deny).toBeUndefined()
  expect(spawned).toBe(1)

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const gateLine = lines.find(l => l.part === 'gate' && l.verdict === 'web-refused')
  expect(gateLine?.tool).toBe('Agent')
  expect(gateLine?.turnId).toBe('t1')
})

// 2026-10-09: Spec 04 - spawn refusal uses up the turn refusal for web calls.
test('a spawn refusal uses up the turn refusal for web calls', async ($, on) => {
  engineBeneath(on)
  on('agent.spawn', () => ({ model: 'sonnet', agentId: 'a1' }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'spawn then search', turnId: 't1' })
  const spawnRefused = await $.agent.spawn({
    subagentType: 'general-purpose',
    model: 'sonnet',
    prompt: 'web search the background history',
  } as never)
  expect(spawnRefused.deny).toBe(context.WEB_GATE)

  const call1 = await $.tool.call({ tool: 'WebSearch', query: 'q1' } as never)
  expect(call1.deny).toBeUndefined()
  const call2 = await $.tool.call({ tool: 'WebSearch', query: 'q2' } as never)
  expect(call2.deny).toBeUndefined()
  const call3 = await $.tool.call({ tool: 'WebSearch', query: 'q3' } as never)
  expect(call3.deny).toBeUndefined()
})

// 2026-10-09: Spec 04 - planning agent spawn with web search prompt is not refused.
test('a planning agent spawn is not refused even with web research prompt', async ($, on) => {
  engineBeneath(on)
  let spawned = 0
  on('agent.spawn', () => {
    spawned++
    return { model: 'sonnet', agentId: 'a1' }
  })
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))

  await $.turn.start({ text: 'planning agent spawn', turnId: 't1' })
  const result = await $.agent.spawn({
    subagentType: 'daily-plan-builder',
    model: 'sonnet',
    prompt: 'search the web for today calendar schedules',
  } as never)
  expect(result.deny).toBeUndefined()
  expect(spawned).toBe(1)
})

// 2026-10-09: Spec 04 - turn log line has web metrics { calls, refused, after }.
test('the turn log line has web metrics', async ($, on) => {
  const calls = engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: 'done' }))

  await $.turn.start({ text: 'turn with web calls', turnId: 't1' })
  await $.tool.call({ tool: 'WebSearch', query: 'c1' } as never)
  await $.tool.call({ tool: 'WebFetch', url: 'https://a.com' } as never)
  await $.tool.call({ tool: 'WebSearch', query: 'c3-refused' } as never)
  await $.tool.call({ tool: 'WebSearch', query: 'c4-after' } as never)
  await $.turn.complete({ answer: 'done', durationMs: 10, isAborted: false, turnId: 't1', reason: 'answer' })

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const turnLine = lines.find(l => l.part === 'turn' && l.turnId === 't1')
  expect(turnLine).toBeDefined()
  expect(turnLine?.web).toEqual({
    calls: 3,
    refused: true,
    after: 1,
  })
})

// 2026-10-09: Spec 05 - helper to consume turn step generator and return value.
async function finishTurnStep($: import('claude-code').EngineInterface, turnId = 't1', model = 'claude-opus-5-5', agentId?: string) {
  const stream = $.turn.step({ turnId, index: 0, model, messageCount: 1, ...(agentId ? { agentId } : {}) })
  let item = await stream.next()
  while (!item.done) item = await stream.next()
  return item.value
}

// 2026-10-09: Spec 05 - test harness recording step models and providing session model.
function tierEngine(on: On) {
  const stepModels = [] as { turnId: string; model: string; agentId?: string }[]
  const calls = engineBeneath(on)
  calls.simple = true
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('turn.start', (_$, e) => e as never)
  on('tool.call', () => ({ result: {} }) as never)
  on('turn.step', async function* (_$, e) {
    stepModels.push({ turnId: e.turnId, model: e.model, agentId: e.agentId })
    yield { kind: 'text', index: 0, text: 'step answer' }
    yield { kind: 'stop', stopReason: 'end_turn', usage: null }
    return { turnId: e.turnId, index: e.index, answer: 'step answer', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model } }
  })
  on('turn.complete', () => ({ text: 'x' }))
  const stateFile = log.ROOT + '/state/test-session.json'
  return Object.assign(calls, {
    stepModels,
    stateFile,
    state: () => JSON.parse(calls.files.get(stateFile) ?? '{"phase":"ok"}'),
  })
}

// 2026-10-09: Spec 05 - routerSystem includes simple classification instruction and json field.
test('routerSystem formats simple classification prompt and JSON schema', () => {
  const sys = routerSystem('RULES', ['gpt', 'gemini'], false)
  expect(sys).toContain('"simple" is true ONLY when the prompt is obviously simple: one short factual or how-to question, a small reformat, a one-line change. If you cannot tell, answer false.')
  expect(sys).toContain('"simple": true | false')
})

// 2026-10-09: Spec 05 - tierFor returns CONFIG.simpleModel when all conditions are true.
test('tierFor pure function returns CONFIG.simpleModel when all conditions are met', () => {
  expect(context.CONFIG.simpleModel).toBe('claude-sonnet-5-5')
  const model = tierFor({
    route: 'claude',
    fromClassifier: true,
    simple: true,
    isMainModelUsed: false,
    isPlanning: false,
    phase: 'ok',
    tier: true,
    sessionModel: 'claude-opus-5-5',
  })
  expect(model).toBe('claude-sonnet-5-5')
})

// 2026-10-09: Spec 05 - tierFor returns undefined for each failing condition.
for (const condition of [
  'route not claude',
  'not from classifier',
  'simple false',
  'isMainModelUsed true',
  'planning session',
  'phase stopping',
  'phase stopped',
  'tier false',
  'sessionModel non-opus',
  'sessionModel empty',
  'sessionModel undefined',
]) {
  test('tierFor pure condition failing: ' + condition, () => {
    const base = {
      route: 'claude',
      fromClassifier: true,
      simple: true,
      isMainModelUsed: false,
      isPlanning: false,
      phase: 'ok',
      tier: true,
      sessionModel: 'claude-opus-5-5',
    }
    if (condition === 'route not claude') expect(tierFor({ ...base, route: 'gpt' })).toBeUndefined()
    if (condition === 'not from classifier') expect(tierFor({ ...base, fromClassifier: false })).toBeUndefined()
    if (condition === 'simple false') expect(tierFor({ ...base, simple: false })).toBeUndefined()
    if (condition === 'isMainModelUsed true') expect(tierFor({ ...base, isMainModelUsed: true })).toBeUndefined()
    if (condition === 'planning session') expect(tierFor({ ...base, isPlanning: true })).toBeUndefined()
    if (condition === 'phase stopping') expect(tierFor({ ...base, phase: 'stopping' })).toBeUndefined()
    if (condition === 'phase stopped') expect(tierFor({ ...base, phase: 'stopped' })).toBeUndefined()
    if (condition === 'tier false') expect(tierFor({ ...base, tier: false })).toBeUndefined()
    if (condition === 'sessionModel non-opus') expect(tierFor({ ...base, sessionModel: 'claude-sonnet-4-5' })).toBeUndefined()
    if (condition === 'sessionModel empty') expect(tierFor({ ...base, sessionModel: '' })).toBeUndefined()
    if (condition === 'sessionModel undefined') expect(tierFor({ ...base, sessionModel: undefined })).toBeUndefined()
  })
}

// 2026-10-09: Spec 05 - simple: true routes main steps to sonnet, subagent to opus, next turn uses opus and sets isMainModelUsed.
test('classifier simple: true routes main steps to sonnet, subagent to opus, next turn uses opus and sets isMainModelUsed', async ($, on) => {
  const c = tierEngine(on)
  // Turn 1: simple: true prompt
  await $.prompt.submit(composer('what is 2 + 2?'))
  await $.turn.start({ turnId: 't1', text: 'what is 2 + 2?' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  await finishTurnStep($, 't1', 'claude-opus-5-5', 'sub-agent-1')
  await $.turn.complete({ turnId: 't1', answer: '4', durationMs: 10, isAborted: false, reason: 'answer' })

  expect(c.stepModels.length).toBe(2)
  expect(c.stepModels[0]).toEqual({ turnId: 't1', model: 'claude-sonnet-5-5', agentId: undefined })
  expect(c.stepModels[1]).toEqual({ turnId: 't1', model: 'claude-opus-5-5', agentId: 'sub-agent-1' })
  const lines = c.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  const tierLine = lines.find(l => l.part === 'tier' && l.turnId === 't1')
  expect(tierLine).toBeDefined()
  expect(tierLine?.model).toBe('claude-sonnet-5-5')
  expect(tierLine?.session).toBe('test-session')
  expect(c.state().isMainModelUsed).toBeFalsy()

  // Turn 2: simple: false prompt
  c.simple = false
  await $.prompt.submit(composer('build a full compiler architecture'))
  await $.turn.start({ turnId: 't2', text: 'build a full compiler architecture' })
  await finishTurnStep($, 't2', 'claude-opus-5-5')
  await $.turn.complete({ turnId: 't2', answer: 'done', durationMs: 10, isAborted: false, reason: 'answer' })

  expect(c.stepModels.length).toBe(3)
  expect(c.stepModels[2]).toEqual({ turnId: 't2', model: 'claude-opus-5-5', agentId: undefined })
  expect(c.state().isMainModelUsed).toBe(true)

  // Turn 3: simple: true prompt after isMainModelUsed is true
  c.simple = true
  await $.prompt.submit(composer('short question'))
  await $.turn.start({ turnId: 't3', text: 'short question' })
  await finishTurnStep($, 't3', 'claude-opus-5-5')
  await $.turn.complete({ turnId: 't3', answer: 'done', durationMs: 10, isAborted: false, reason: 'answer' })

  expect(c.stepModels.length).toBe(4)
  expect(c.stepModels[3]).toEqual({ turnId: 't3', model: 'claude-opus-5-5', agentId: undefined })
})

// 2026-10-09: Spec 05 - rule-path prompt gets no model change.
test('a rule-path prompt gets no model change', async ($, on) => {
  const c = tierEngine(on)
  await $.prompt.submit(composer('yes'))
  await $.turn.start({ turnId: 't1', text: 'yes' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[0].model).toBe('claude-opus-5-5')
})

// 2026-10-09: Spec 05 - planning session gets no model change for simple prompt.
test('a planning session gets no model change for simple prompt', async ($, on) => {
  const c = tierEngine(on)
  await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
  await $.prompt.submit(composer('what is 1 + 1?'))
  await $.turn.start({ turnId: 't1', text: 'what is 1 + 1?' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[0].model).toBe('claude-opus-5-5')
})

// 2026-10-09: Spec 05 - tier: false in config gets no model change for simple prompt.
test('tier: false in config gets no model change for simple prompt', async ($, on) => {
  const c = tierEngine(on)
  c.files.set(log.ROOT + '/config.json', JSON.stringify({ tier: false }))
  await $.prompt.submit(composer('what is 1 + 1?'))
  await $.turn.start({ turnId: 't1', text: 'what is 1 + 1?' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[0].model).toBe('claude-opus-5-5')
})

// 2026-10-09: Spec 05 - session model without opus gets no model change for simple prompt.
test('session model without opus gets no model change for simple prompt', async ($, on) => {
  const c = tierEngine(on)
  c.sessionModel = 'claude-sonnet-4-5'
  await $.prompt.submit(composer('what is 1 + 1?'))
  await $.turn.start({ turnId: 't1', text: 'what is 1 + 1?' })
  await finishTurnStep($, 't1', 'claude-sonnet-4-5')
  expect(c.stepModels[0].model).toBe('claude-sonnet-4-5')
})

// 2026-10-09: Spec 05 - state with isMainModelUsed: true in a new register instance gets no model change.
test('saved state with isMainModelUsed: true in a new register instance gets no model change', async ($, on) => {
  const c = tierEngine(on)
  c.files.set(c.stateFile, JSON.stringify({ ...context.newContextState(150000), isMainModelUsed: true }))
  await $.prompt.submit(composer('what is 1 + 1?'))
  await $.turn.start({ turnId: 't1', text: 'what is 1 + 1?' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[0].model).toBe('claude-opus-5-5')
})

// 2026-10-09: Spec 05 - cheap turn ending with error result clears cheap mark and next turn has no model change.
test('a cheap turn ending with an error result clears cheap turn and next turn has no model change', async ($, on) => {
  const c = tierEngine(on)
  await $.prompt.submit(composer('what is 1 + 1?'))
  await $.turn.start({ turnId: 't1', text: 'what is 1 + 1?' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[0].model).toBe('claude-sonnet-5-5')
  await $.turn.complete({ turnId: 't1', answer: 'err', durationMs: 10, isAborted: true, reason: 'error' })

  // A late step of the errored turn is not cheap
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[1].model).toBe('claude-opus-5-5')

  // Next turn has no model change
  c.simple = false
  await $.prompt.submit(composer('retry task'))
  await $.turn.start({ turnId: 't2', text: 'retry task' })
  await finishTurnStep($, 't2', 'claude-opus-5-5')
  expect(c.stepModels[2].model).toBe('claude-opus-5-5')
})

// 2026-10-09: Spec 05 - /router tier toggles tier in config.json and replies.
test('/router tier toggles tier in config.json and replies', async ($, on) => {
  const calls = engineBeneath(on)
  calls.files.set(log.ROOT + '/config.json', JSON.stringify({ jobs: true }))

  const off = await $.command.run({ command: 'router', args: 'tier' })
  expect(off.text).toBe('Simple tier off.')
  expect(JSON.parse(calls.files.get(log.ROOT + '/config.json')!).tier).toBe(false)

  const onCmd = await $.command.run({ command: 'router', args: 'tier' })
  expect(onCmd.text).toBe('Simple tier on.')
  expect(JSON.parse(calls.files.get(log.ROOT + '/config.json')!).tier).toBe(true)
})

// 2026-10-09: Spec 05 - resumed session of unknown history sets isMainModelUsed when state file absent and tokens above 0.
test('resumed session of unknown history sets isMainModelUsed when state file is absent and tokens above 0', async ($, on) => {
  const c = tierEngine(on)
  c.contextTokens = 5000

  // First composer prompt
  await $.prompt.submit(composer('what is 1 + 1?'))
  expect(c.state().isMainModelUsed).toBe(true)

  await $.turn.start({ turnId: 't1', text: 'what is 1 + 1?' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[0].model).toBe('claude-opus-5-5')
})


// 2026-10-09: Spec 05 (review) - a saved state with no isMainModelUsed and tokens above 0 is a used session.
test('a saved state without isMainModelUsed and tokens above 0 gets no cheap tier', async ($, on) => {
  const c = tierEngine(on)
  c.files.set(c.stateFile, JSON.stringify({ phase: 'ok', limit: 150000, tokens: 5000, grace: 0, round: 0, isInformed: false, isAsked: false, isNoteWritten: false }))
  c.contextTokens = 5000
  await $.prompt.submit(composer('what is 1 + 1?'))
  await $.turn.start({ turnId: 't1', text: 'what is 1 + 1?' })
  await finishTurnStep($, 't1', 'claude-opus-5-5')
  expect(c.stepModels[0].model).toBe('claude-opus-5-5')
})

// 2026-10-09: Spec 05 (review) - /router more keeps the planning mark, so a reload stays a planning session.
test('/router more keeps isPlanning in the saved state', async ($, on) => {
  const c = tierEngine(on)
  await $.tool.call({ tool: 'Skill', skill: 'planning-daily' } as never)
  await $.prompt.submit(composer('plan my day'))
  expect(c.state().isPlanning).toBe(true)
  await $.command.run({ command: 'router', args: 'more' })
  expect(c.state().isPlanning).toBe(true)
})

// 2026-10-09: Spec 05 (review) - a step with an undefined turn id is never cheap.
test('a step with no turn id is not sent to the cheap tier', async ($, on) => {
  const c = tierEngine(on)
  const stream = $.turn.step({ index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)
  let item = await stream.next()
  while (!item.done) item = await stream.next()
  expect(c.stepModels[0].model).toBe('claude-opus-5-5')
})

// 2026-10-14: Spec 06 - pure gates.
test('readGate refuses a large full read once and passes ranges, small files and binaries', () => {
  expect(context.readGate('/a.md', 40000, false, false)?.deny).toContain('/a.md')
  expect(context.readGate('/a.md', 40000, true, false)).toBeUndefined()
  expect(context.readGate('/a.md', 40000, false, true)).toBeUndefined()
  expect(context.readGate('/a.md', 1000, false, false)).toBeUndefined()
  expect(context.readGate('/a.pdf', 40000, false, false)).toBeUndefined()
})

test('browserGate passes 5 calls, denies the 6th, and passes after a refusal', () => {
  expect(context.browserGate(5, false)).toBeUndefined()
  expect(context.browserGate(6, false)).toEqual({ deny: context.BROWSER_GATE })
  expect(context.browserGate(6, true)).toBeUndefined()
})

// 2026-10-14: Spec 06 - browser gate in the engine.
test('the 7th main browser call of a turn is refused once; subagents and new turns are not counted', async ($, on) => {
  const calls = engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  const tool = 'mcp__claude-in-chrome__computer'

  await $.turn.start({ text: 'drive the browser', turnId: 't1' })
  for (let i = 0; i < 6; i++) expect((await $.tool.call({ tool, action: 'screenshot' } as never)).deny).toBeUndefined()
  for (let i = 0; i < 5; i++) expect((await $.tool.call({ tool, agentId: 'sub-1' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ tool } as never)).deny).toBe(context.BROWSER_GATE)
  expect((await $.tool.call({ tool } as never)).deny).toBeUndefined()

  await $.turn.start({ text: 'again', turnId: 't2' })
  for (let i = 0; i < 6; i++) expect((await $.tool.call({ tool } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ tool } as never)).deny).toBe(context.BROWSER_GATE)

  const lines = calls.written.flatMap(w => w.trim().split('\n')).filter(Boolean).map(l => JSON.parse(l))
  expect(lines.filter(l => l.verdict === 'browser-refused').length).toBe(2)
})

// 2026-10-14: Spec 06 - read gate in the engine.
test('a full Read of a large file is refused once; a range or the second try passes', async ($, on) => {
  const calls = engineBeneath(on)
  on('tool.call', () => ({ result: { stdout: '', stderr: '' } } as never))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  calls.files.set('/big.md', 'x'.repeat(40000))
  calls.files.set('/small.md', 'x'.repeat(100))

  await $.turn.start({ text: 'read files', turnId: 't1' })
  expect((await $.tool.call({ tool: 'Read', file_path: '/small.md' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'Read', file_path: '/big.md', offset: 1, limit: 50 } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'Read', file_path: '/big.md' } as never)).deny).toContain('/big.md')
  expect((await $.tool.call({ tool: 'Read', file_path: '/big.md' } as never)).deny).toBeUndefined()
})
