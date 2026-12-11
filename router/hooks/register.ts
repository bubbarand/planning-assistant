// 2026-10-09: pure job policy is shared with the detached worker.
import { hasSecret, isRefusal, promptPaths, secretPath, jobId, jobFolder, jobStarted, jobDone, jobFailed, isFollowUp } from './jobs.js'
import type { Job } from './jobs.js'
import type { EngineInterface, Register } from 'claude-code'
import { isHigh, maxIssues, MIN_REVIEW_CHARS, numberingIssue, parseIssues, reviewPrompt, revisionPrompt, skipReview } from './checker.js'
import { lastRouterLine, LOG_FILE, ROOT, usedPercent } from './log.js'
import type { Config, ContextState } from './router.js'
import {
  breakerDenial,
  breakerNotice,
  breakerWindow,
  capDenial,
  CONFIG,
  CONTEXT_NUDGE,
  CONTEXT_LIMIT_TOKENS,
  CONTEXT_MORE_TOKENS,
  newContextState,
  noteFrom,
  stepTokens,
  handoffPath,
  agentsPath,
  statePath,
  contextGate,
  contextDenial,
  handoffPrompt,
  stoppedNotice,
  fallbackNote,
  definitionModel,
  DELEGATE,
  LAST_ANSWER_CHARS,
  needsConversation,
  ANSWER_SHOWN,
  RELAY_CHARS,
  RESEARCH_SPAWN,
  ROUTER_TIMEOUT_MS,
  routerSystem,
  SPAWN_GATE,
  spawnDenial,
  spawnModel,
  // 2026-10-09: Spec 05 - evaluate cheaper tier for simple prompts.
  tierFor,
  wantsBots,
  webGate,
  // 2026-10-14: Spec 06 - read and browser gates.
  browserGate,
  BROWSER_TOOL,
  readGate,
  WEB_GATE,
} from './router.js'

/**
 * agent-router: every prompt typed at the composer is classified by a cheap
 * Claude model against the model-router skill's rules and either answered by
 * an external CLI (GPT, Gemini, any provider in CONFIG) or passed on to
 * Claude. Once a rate-limit window is inside the reserve, only Claude-only work
 * reaches Claude. After each Claude answer the reviewer provider checks it, and
 * real issues go back to Claude for one revision.
 */

// 2026-10-09: append each decision, falling back to read/write without interrupting callers.
async function logDecision($: EngineInterface, entry: Record<string, unknown>): Promise<string> {
  const at = new Date().toISOString()
  try {
    const line = JSON.stringify({ ...entry, at }) + '\n'
    try {
      const result = await $.process.run(['/bin/sh', '-c', 'cat >> "$0"', LOG_FILE], { stdin: line, timeoutMs: 5000 })
      if (result.exitCode === 0) return at
    } catch {}
    const old = await $.fs.read(LOG_FILE).catch(() => '')
    await $.fs.write(LOG_FILE, old + line)
  } catch {}
  return at
}

// 2026-10-08: keep the engine helper at top level so the module can load.
async function breakerStop($: EngineInterface, window: { kind: string; percentUsed: number; resetsAt?: string }, tool: string) {
  $.ui.log(breakerNotice(window))
  await logDecision($, { part: 'breaker', verdict: 'stopped', session: await $.session.id(), window: window.kind, percent: window.percentUsed, tool })
}

async function reserveHit($: EngineInterface, config: Config) {
  const { rateLimits } = await $.session.usage()
  return rateLimits.some(l => l.percentUsed >= 100 - config.reservePercent)
}

// 2026-10-09: failures carry a safe reason and never masquerade as answers.
async function runProvider($: EngineInterface, config: Config, name: string, prompt: string): Promise<{ ok: true; answer: string } | { ok: false; reason: string }> {
  const provider = config.providers[name]
  if (!provider) return { ok: false, reason: 'unknown provider' }
  const start = Date.now()
  let exitCode: number | null = null, answer = '', reason = ''
  try {
    const result = await $.process.run(provider.argv.map(a => a === '{prompt}' ? prompt : a), { timeoutMs: 600000 })
    exitCode = result.exitCode
    answer = result.stdout.trim()
    reason = exitCode !== 0 ? `exit ${exitCode}` : /jetski: no output produced/i.test(answer + result.stderr) ? 'jetski: no output produced' : !answer ? 'empty answer' : isRefusal(answer) ? 'refusal' : ''
  } catch { reason = 'provider threw or timed out' }
  await logDecision($, { part: 'provider', name, ms: Date.now() - start, chars: answer.length, exitCode, ok: !reason, ...(reason ? { reason } : {}) })
  return reason ? { ok: false, reason } : { ok: true, answer }
}

// 2026-10-09: read fresh records so handled flags survive registration reloads.
async function sessionJobs($: EngineInterface, session: string): Promise<Job[]> {
  const entries = await $.fs.list(ROOT + '/jobs').catch(() => [])
  const jobs: Job[] = []
  for (const entry of entries) {
    if (!entry.name.endsWith('.json') || entry.name.endsWith('.result.json')) continue
    try {
      const job = JSON.parse(await $.fs.read(ROOT + '/jobs/' + entry.name))
      if (job.session === session) jobs.push(job)
    } catch {}
  }
  return jobs
}
// 2026-10-09: all job record writes stay in the hook.
async function saveJob($: EngineInterface, job: Job) { await $.fs.write(ROOT + '/jobs/' + job.id + '.json', JSON.stringify(job)) }
// 2026-10-09: only validated worker pids may be signaled.
async function jobPid($: EngineInterface, job: Job): Promise<string> {
  const pid = (await $.fs.read(ROOT + '/jobs/' + job.id + '.pid').catch(() => '')).trim()
  return /^[1-9][0-9]*$/.test(pid) && Number(pid) > 1 ? pid : ''
}
// 2026-10-09: recover file names when a worker could not publish a result.
async function jobChanges($: EngineInterface, job: Job): Promise<string[]> {
  try {
    const result = await $.process.run(['find', job.folder, '-type', 'f', '-newer', ROOT + '/jobs/' + job.id + '.pid'], { timeoutMs: 5000 })
    return result.stdout.split('\n').filter(p => p.startsWith(job.folder + '/') && !p.startsWith(job.folder + '/input/')).map(p => p.slice(job.folder.length + 1)).slice(0, 50)
  } catch { return [] }
}
// 2026-10-09: the recovery note is in the text: a plugin's submit takes no context and skips this plugin's own submit hook.
async function returnJob($: EngineInterface, ctx: ContextSession, job: Job, reason: string, changed: string[]) {
  const message = jobFailed(job, reason, changed)
  if (ctx.context.phase !== 'ok') { $.ui.log(message + '\nRecord: ' + ROOT + '/jobs/' + job.id + '.json'); return }
  // 2026-10-09: a failed submit must not lose the task; show it to Isaac.
  try { await $.prompt.submit({ text: job.prompt + '\n\n' + message }) } catch { $.ui.log(message + '\nThe task did not reach Claude. Type it again: ' + job.prompt) }
}
// 2026-10-09: catch each poll failure and persist handled flags before notifying Claude.
async function pollJobs($: EngineInterface, ctx: ContextSession, onRelay?: (job: Job) => void) {
  try {
    await loadContext($, ctx)
    for (const job of await sessionJobs($, ctx.sessionId)) {
      if (job.state !== 'running' || job.isRelayed || job.isReturned) continue
      try {
        const resultFile = ROOT + '/jobs/' + job.id + '.result.json'
        const readResult = async (): Promise<{ ok: boolean; reason?: string; answer?: string; changed?: string[]; providerSession?: string } | undefined> => await $.fs.exists(resultFile) ? JSON.parse(await $.fs.read(resultFile)) : undefined
        let result = await readResult()
        const age = Date.now() - Date.parse(job.startedAt)
        const pid = await jobPid($, job)
        let reason = ''
        if (!result) {
          if (age > 27 * 60000) {
            reason = 'timeout'
            if (pid) await $.process.run(['kill', '-KILL', '--', '-' + pid], { timeoutMs: 5000 }).catch(() => {})
          // 2026-10-09: a new worker has no pid file yet; a worker can end between the two checks.
          } else if (pid ? (await $.process.run(['kill', '-0', pid], { timeoutMs: 5000 })).exitCode !== 0 : age > 30000) {
            result = await readResult()
            if (!result) reason = 'worker not alive'
          }
        }
        if (result && !result.ok) reason = result.reason || 'provider failed'
        const changed = result?.changed ?? (reason ? await jobChanges($, job) : [])
        if (result?.ok) {
          Object.assign(job, { state: 'done', isRelayed: true, providerSession: result.providerSession, finishedAt: new Date().toISOString() })
          await saveJob($, job)
          onRelay?.(job)
          const message = jobDone(job, changed, result.answer ?? '')
          // 2026-10-09: the log line shows no line breaks; the status of the running job is removed.
          $.ui.log(message.replace(/\n+/g, ' | '))
          $.ui.status(`job ${job.id}: done`)
          await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: message }] } })
          // 2026-10-26: the job report was only a collapsed $.ui.log line, so Isaac never saw it.
          // The worker saved the full report; the answer-row mod draws it like a question answer.
          const answerFile = ROOT + '/jobs/' + job.id + '.answer.txt'
          const canDraw = ((await $.command.list().catch(() => [])) ?? []).some(c => c.name === 'answer')
          if (canDraw) $.clock.after(1, () => $.command.run({ command: 'answer', args: answerFile }).then(() => {}, () => $.ui.log(`(the job report was not drawn; read ${answerFile})`)))
        } else if (reason) {
          Object.assign(job, { state: 'failed', isReturned: true, reason, finishedAt: new Date().toISOString() })
          await saveJob($, job)
          await returnJob($, ctx, job, reason, changed)
        } else $.ui.status(`job ${job.id}: ${job.provider}, ${Math.floor(age / 60000)} min`)
      } catch {}
    }
  } catch {}
}

// 2026-10-08: mark the session's last router decision as wrong.
async function markLastBad($: EngineInterface): Promise<string> {
  const text = await $.fs.read(LOG_FILE).catch(() => '')
  const sessionId = await $.session.id()
  const last = lastRouterLine(text, sessionId)
  if (!last) {
    return 'No router decision from this session is in the log.'
  }
  await logDecision($, {
    part: 'mark',
    verdict: 'bad',
    decisionAt: last.at,
    route: last.route,
    prompt: last.prompt,
  })
  return `Marked as wrong: ${last.route} for "${(last.prompt ?? '').slice(0, 60)}"`
}

// 2026-10-09: top-level engine helpers operate on per-registration state.
type ContextSession = {
  context: ContextState
  contextReady?: Promise<void>
  handoff: boolean
  webGate: boolean
  // 2026-10-09: Spec 05 - track simple tier toggle.
  tier: boolean
  sessionId: string
  notePath: string
  contextFile: string
  isPlanningSession: boolean
  isContextNudged: boolean
}

// 2026-10-09: planning sessions are always exempt from the context stop.
function contextStopActive(ctx: ContextSession) {
  return ctx.handoff && !ctx.isPlanningSession
}

// 2026-10-09: load config and validate persisted state once per registration.
function loadContext($: EngineInterface, ctx: ContextSession) {
  if (!ctx.contextReady) ctx.contextReady = (async () => {
    ctx.sessionId = await $.session.id()
    ctx.notePath = handoffPath(ROOT, ctx.sessionId)
    ctx.contextFile = statePath(ROOT, ctx.sessionId)
    try {
      const config = JSON.parse(await $.fs.read(ROOT + '/config.json'))
      ctx.handoff = config.handoff !== false
      ctx.webGate = config.webGate !== false
      ctx.tier = config.tier !== false
      if (Number.isFinite(config.contextLimit) && config.contextLimit > 0) ctx.context = newContextState(config.contextLimit)
    } catch {}
    try {
      const saved = JSON.parse(await $.fs.read(ctx.contextFile))
      if (['ok', 'stopping', 'stopped'].includes(saved.phase) &&
        Number.isFinite(saved.limit) && saved.limit > 0 &&
        Number.isFinite(saved.tokens) && saved.tokens >= 0 &&
        Number.isInteger(saved.grace) && saved.grace >= 0 && saved.grace <= 5 &&
        ['isInformed', 'isAsked', 'isNoteWritten'].every(key => typeof saved[key] === 'boolean')) {
        ctx.context = {
          ...saved,
          round: Number.isInteger(saved.round) && saved.round >= 0 ? saved.round : 0,
          isMainModelUsed: saved.isMainModelUsed === true,
        }
      }
    } catch {}
    ctx.notePath = handoffPath(ROOT, ctx.sessionId, ctx.context.round)
    if (ctx.context.isPlanning) ctx.isPlanningSession = true
  })().catch(() => {
    ctx.handoff = false
    $.ui.status('context handoff: off (state not loaded)')
  })
  return ctx.contextReady
}

// 2026-10-09: persist every allowance and flag update.
function saveContext($: EngineInterface, ctx: ContextSession) {
  return $.fs.write(ctx.contextFile, JSON.stringify(ctx.context)).catch(() => {})
}

// 2026-10-09: context decisions share consistent metrics.
function logContext($: EngineInterface, ctx: ContextSession, verdict: string) {
  return logDecision($, { part: 'context', verdict, session: ctx.sessionId, tokens: ctx.context.tokens, limit: ctx.context.limit }).catch(() => {})
}

// 2026-10-17: /clear or compaction shrinks the context below the limit, so the stop from the old context must end. A new round gives a new note path.
async function resetIfShrunk($: EngineInterface, ctx: ContextSession, tokens: number) {
  if (ctx.context.phase === 'ok' || tokens >= ctx.context.limit) return
  const { limit, round, isPlanning, isMainModelUsed } = ctx.context
  ctx.context = { ...newContextState(limit), tokens, round: round + 1, isPlanning, isMainModelUsed: isMainModelUsed ?? false }
  ctx.notePath = handoffPath(ROOT, ctx.sessionId, ctx.context.round)
  ctx.isContextNudged = false
  await saveContext($, ctx)
  await logContext($, ctx, 'reset-after-shrink')
}

// 2026-10-09: both usage sources stop non-planning sessions or nudge exempt sessions.
async function measureContext($: EngineInterface, ctx: ContextSession, tokens: number) {
  await resetIfShrunk($, ctx, tokens)
  if (tokens > 0) {
    ctx.context = { ...ctx.context, tokens }
    await saveContext($, ctx)
  }
  if (tokens >= ctx.context.limit && ctx.context.phase === 'ok') {
    if (contextStopActive(ctx)) {
      ctx.context = { ...ctx.context, phase: 'stopping', isPlanning: ctx.isPlanningSession }
      await saveContext($, ctx)
      await logContext($, ctx, 'stopping')
      $.ui.log(`Context limit reached (${tokens} tokens). Claude writes a handoff note and stops.`)
    } else if (!ctx.isContextNudged) {
      ctx.isContextNudged = true
      $.ui.status(CONTEXT_NUDGE)
    }
  } else if (tokens > 0 && tokens < ctx.context.limit) ctx.isContextNudged = false
}

// 2026-10-09: the engine requires dollar-taking helpers at module scope.
function startJobPoll($: EngineInterface, ctx: ContextSession, runtime: { started: boolean; poll: Promise<void>; onRelay?: (job: Job) => void }) {
  if (runtime.started) return
  runtime.started = true
  $.clock.every(15000, () => { runtime.poll = runtime.poll.then(() => pollJobs($, ctx, runtime.onRelay)).catch(() => {}); return runtime.poll })
}

export const register: Register = on => {
  // 2026-10-09: Spec 03b - track follow-up parent job across registration prompts.
  let followJob: Job | undefined
  // 2026-10-09: one serialized poll timer and recovery-context map per registration.
  const jobRuntime: { started: boolean; poll: Promise<void>; onRelay?: (job: Job) => void } = {
    started: false,
    poll: Promise.resolve(),
    onRelay: (job: Job) => {
      followJob = job.providerSession ? job : undefined
    },
  }
  let routing = true
  let checking = false // 2026-12-07 (Isaac): GPT output reviewer off by default; /checker turns it on
  let lastPrompt = ''
  let isRevising = false
  // 2026-10-08: track decision timestamps, turn delegation calls, and reviewed answers.
  let lastDecisionAt = ''
  let turnCalls = { codex: 0, agy: 0, agents: [] as string[] }
  let turnDecisionAt = ''
  let reviewedAnswer = ''
  // Only turns started by a prompt Isaac typed get reviewed. Subagent hand-backs, loop
  // wakeups and other non-composer turns made the reviewer judge the answer against the
  // wrong "question" (2026-10-02).
  let composerPending = false
  let reviewThisTurn = false
  let lastAnswerAsked = false
  let lastAnswerTail = ''
  // 2026-10-08: capture previous answer tail for reviewer context on replies.
  let replyContext = ''
  // 2026-10-08: Phase 3 state for spawn gate, reserve breaker, and context nudge.
  let isRouterSkillLoaded = false
  let agentTypes = new Map<string, string>()
  let limitsNow = [] as readonly { kind: string; percentUsed: number; resetsAt?: string }[]
  let isBreakerOff = false
  let isBreakerLogged = false
  // 2026-10-08: planning agents list populated from agents folder.
  let planningAgents = CONFIG.planningAgents

  // 2026-10-09: context state belongs to this registration, never module globals.
  const ctx: ContextSession = { context: newContextState(CONTEXT_LIMIT_TOKENS), handoff: true, webGate: true, tier: true, sessionId: '', notePath: '', contextFile: '', isContextNudged: false, isPlanningSession: false }
  // 2026-10-09: Spec 05 - track cheap turn binding and resumed session check.
  let cheapPending = false
  let cheapTurnId: string | undefined = undefined
  let checkedResumed = false
  // 2026-10-09: Spec 04 - track main-turn web lookup calls and one-time refusal flag.
  let isWebRefused = false
  let webTurn = { calls: 0, after: 0 }
  // 2026-10-14: Spec 06 - browser calls per main turn and files already refused in this session.
  let browserTurn = 0
  let isBrowserRefused = false
  const readRefused = new Set<string>()
  let currentTurnId = ''
  const touchedFiles = new Set<string>()
  const refusedTurns = new Set<string>()
  // 2026-10-09: serialize late result appends, including their read/write fallback.
  let agentResults = Promise.resolve()

  // 2026-10-09: stopped non-planning loops emit an answer without a model request.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId && e.turnId) currentTurnId = e.turnId
    if (e.agentId) return yield* next(e)
    await loadContext($, ctx)
    if (contextStopActive(ctx) && ctx.context.phase === 'stopped') {
      if (!refusedTurns.has(e.turnId)) {
        refusedTurns.add(e.turnId)
        await logContext($, ctx, 'refused')
      }
      const answer = stoppedNotice(ctx.context, ctx.notePath)
      yield { kind: 'text', index: 0, text: answer }
      yield { kind: 'stop', stopReason: 'end_turn', usage: null }
      return { turnId: e.turnId, index: e.index, answer, toolUses: [], usage: null, stopReason: 'end_turn' }
    }
    // 2026-10-09: Spec 05 - route cheap turns to simple model and track main model usage.
    const isCheap = !e.agentId && cheapTurnId !== undefined && e.turnId === cheapTurnId
    if (!e.agentId && !isCheap && !ctx.context.isMainModelUsed) {
      ctx.context = { ...ctx.context, isMainModelUsed: true }
      await saveContext($, ctx)
    }
    const stepInput = isCheap ? { ...e, model: CONFIG.simpleModel } : e
    const r = yield* next(stepInput)
    await measureContext($, ctx, stepTokens(r.usage))
    return r
  })

  on('session.start', async ($, e, next) => {
    // 2026-10-09: recover this session's jobs after reload.
    await loadContext($, ctx)
    startJobPoll($, ctx, jobRuntime)
    limitsNow = (await $.session.usage()).rateLimits
    await $.command.register({
      name: 'router',
      description: 'Toggle routing prompts to the best-fit model; "/router bad" marks the last decision as wrong; "/router go" turns the reserve breaker off for this session; "/router more" adds 50,000 context tokens; "/router handoff" toggles context handoff; "/router job" shows jobs; "/router keep" returns a job to Claude; "/router jobs" toggles jobs; "/router web" toggles web gate; "/router tier" toggles simple tier',
    })
    await $.command.register({ name: 'checker', description: "Toggle the second-model check on Claude's answers" })
    return next(e)
  })

  // 2026-10-08: handle /router bad command.
  on('command.run', { command: 'router' }, async ($, e) => {
    // 2026-10-09: context overrides are independent of reserve overrides.
    await loadContext($, ctx)
    // 2026-10-09: job commands preserve unrelated configuration and records.
    if (e.args?.trim() === 'jobs') {
      let config: Record<string, unknown> = {}
      try { config = JSON.parse(await $.fs.read(ROOT + '/config.json')) } catch {}
      const jobs = config.jobs === false
      await $.fs.write(ROOT + '/config.json', JSON.stringify({ ...config, jobs }))
      return { text: `Jobs ${jobs ? 'on' : 'off'}.` }
    }
    if (e.args?.trim() === 'job') {
      const jobs = await sessionJobs($, ctx.sessionId)
      return { text: jobs.length ? jobs.map(j => `${j.id} ${j.provider} ${j.state} ${Math.floor((Date.now() - Date.parse(j.startedAt)) / 60000)} min ${j.folder}`).join('\n') : 'No job in this session.' }
    }
    if (e.args?.trim() === 'keep') {
      // 2026-10-09: serialize keep with polling so only one return can win.
      await jobRuntime.poll
      const job = (await sessionJobs($, ctx.sessionId)).find(j => j.state === 'running' && !j.isReturned && !j.isRelayed)
      if (!job) return { text: 'No running job.' }
      followJob = undefined
      const pid = await jobPid($, job)
      if (pid) await $.process.run(['kill', '-KILL', '--', '-' + pid], { timeoutMs: 5000 }).catch(() => {})
      const changed = await jobChanges($, job)
      Object.assign(job, { state: 'kept', isReturned: true, reason: 'kept by Isaac', finishedAt: new Date().toISOString() })
      await saveJob($, job)
      // 2026-10-09: command hooks hold the turn; submit only after the command releases it.
      $.clock.after(1, () => returnJob($, ctx, job, 'kept by Isaac', changed).catch(() => {}))
      return { text: jobFailed(job, 'kept by Isaac', changed) }
    }
    if (e.args?.trim() === 'more') {
      const tokens = (await $.session.usage().catch(() => ({ context: { tokens: ctx.context.tokens } }))).context.tokens ?? ctx.context.tokens
      ctx.context = { ...newContextState(Math.max(ctx.context.limit, tokens) + CONTEXT_MORE_TOKENS), tokens, round: ctx.context.round + 1, isPlanning: ctx.context.isPlanning, isMainModelUsed: ctx.context.isMainModelUsed ?? false }
      ctx.notePath = handoffPath(ROOT, ctx.sessionId, ctx.context.round)
      await saveContext($, ctx)
      await logContext($, ctx, 'override')
      return { text: `Context limit for this session is now ${ctx.context.limit} tokens.` }
    }
    if (e.args?.trim() === 'handoff') {
      let config: Record<string, unknown> = {}
      try {
        const saved = JSON.parse(await $.fs.read(ROOT + '/config.json'))
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) config = saved
      } catch {}
      ctx.handoff = !ctx.handoff
      await $.fs.write(ROOT + '/config.json', JSON.stringify({ ...config, handoff: ctx.handoff })).catch(() => {})
      return { text: `Context handoff ${ctx.handoff ? 'on' : 'off'}.` }
    }
    // 2026-10-09: Spec 04 - /router web toggles webGate in config.json.
    if (e.args?.trim() === 'web') {
      let config: Record<string, unknown> = {}
      try {
        const saved = JSON.parse(await $.fs.read(ROOT + '/config.json'))
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) config = saved
      } catch {}
      ctx.webGate = !ctx.webGate
      await $.fs.write(ROOT + '/config.json', JSON.stringify({ ...config, webGate: ctx.webGate })).catch(() => {})
      return { text: `Web gate ${ctx.webGate ? 'on' : 'off'}.` }
    }
    // 2026-10-09: Spec 05 - /router tier toggles tier in config.json.
    if (e.args?.trim() === 'tier') {
      let config: Record<string, unknown> = {}
      try {
        const saved = JSON.parse(await $.fs.read(ROOT + '/config.json'))
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) config = saved
      } catch {}
      ctx.tier = !ctx.tier
      await $.fs.write(ROOT + '/config.json', JSON.stringify({ ...config, tier: ctx.tier })).catch(() => {})
      return { text: `Simple tier ${ctx.tier ? 'on' : 'off'}.` }
    }
    // 2026-10-09: Spec 03b - /router bad on a job keeps running jobs or returns done jobs to Claude.
    if (e.args?.trim() === 'bad') {
      const text = await $.fs.read(LOG_FILE).catch(() => '')
      const sessionId = await $.session.id()
      const last = lastRouterLine(text, sessionId)
      if (!last) {
        return { text: 'No router decision from this session is in the log.' }
      }
      const markText = await markLastBad($)
      if (last.job) {
        // 2026-10-09: wait for a poll in progress before the record is read, as /router keep does.
        await jobRuntime.poll
        let job: Job | undefined
        try { job = JSON.parse(await $.fs.read(ROOT + '/jobs/' + last.job + '.json')) } catch {}
        if (job?.state === 'running') {
          followJob = undefined
          const pid = await jobPid($, job)
          if (pid) await $.process.run(['kill', '-KILL', '--', '-' + pid], { timeoutMs: 5000 }).catch(() => {})
          const changed = await jobChanges($, job)
          Object.assign(job, { state: 'kept', isReturned: true, reason: 'kept by Isaac', finishedAt: new Date().toISOString() })
          await saveJob($, job)
          $.clock.after(1, () => returnJob($, ctx, job, 'kept by Isaac', changed).catch(() => {}))
          return { text: markText + ' The task goes to Claude.' }
        }
        if (job?.state === 'done' && !job.isReturned) {
          followJob = undefined
          job.isReturned = true
          await saveJob($, job)
          let changed: string[] = []
          try {
            const resultFile = ROOT + '/jobs/' + job.id + '.result.json'
            if (await $.fs.exists(resultFile)) changed = JSON.parse(await $.fs.read(resultFile)).changed ?? []
          } catch {}
          if (!changed.length) changed = await jobChanges($, job)
          $.clock.after(1, () => returnJob($, ctx, job, 'marked wrong by Isaac', changed).catch(() => {}))
          return { text: markText + ' The task goes to Claude.' }
        }
      }
      return { text: markText }
    }
    // 2026-10-08: allow an explicit session override of the reserve breaker.
    if (e.args?.trim() === 'go') {
      isBreakerOff = true
      await logDecision($, { part: 'breaker', verdict: 'override', session: await $.session.id() })
      return { text: 'Reserve breaker off for this session.' }
    }
    routing = !routing
    return { text: `Router ${routing ? 'on' : 'off'}.` }
  })

  on('command.run', { command: 'checker' }, () => {
    checking = !checking
    return { text: `Checker ${checking ? 'on' : 'off'}.` }
  })

  // 2026-10-08: track rate limits and context nudge on session.measure.
  on('session.measure', async ($, e, next) => {
    limitsNow = e.rateLimits
    // 2026-10-09: share the context transition with turn.step.
    await loadContext($, ctx)
    await measureContext($, ctx, e.context.tokens ?? 0)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {

    // 2026-10-09: refuse non-planning composer work even when routing is disabled.
    await loadContext($, ctx)
    if (e.origin.kind === 'composer' && !e.turnId && !e.text.trim().startsWith('/')) {
      // 2026-10-09: Spec 05 - resumed session with tokens above 0 and absent state file marks main model used.
      if (!checkedResumed) {
        checkedResumed = true
        if (!ctx.context.isMainModelUsed) {
          try {
            const usage = await $.session.usage()
            if ((usage.context.tokens ?? 0) > 0) {
              ctx.context = { ...ctx.context, isMainModelUsed: true }
              await saveContext($, ctx)
            }
          } catch {}
        }
      }
      cheapPending = false
      if (ctx.context.phase !== 'ok') await resetIfShrunk($, ctx, (await $.session.usage().catch(() => undefined))?.context?.tokens ?? ctx.context.limit)
      if (contextStopActive(ctx) && ctx.context.phase !== 'ok') {
        followJob = undefined
        // 2026-10-09: preserve the context stop while exposing its job exclusion.
        await logDecision($, { part: 'router', session: ctx.sessionId, route: 'claude', by: 'rule', kind: /^\s*(gpt|gemini)\s+task:/i.test(e.text) ? 'task' : 'question', simple: false, noJob: 'phase not ok', reason: 'context limit' })
        // 2026-10-09: idle limits use the pending composer turn to write the note.
        if (ctx.context.phase === 'stopping' && !e.turnId && !ctx.context.isNoteWritten && !ctx.context.isAsked) {
          ctx.context = { ...ctx.context, isAsked: true }
          await saveContext($, ctx)
          await logContext($, ctx, 'handoff-asked')
          const text = handoffPrompt(ctx.context, ctx.notePath, agentsPath(ROOT, ctx.sessionId)) + '\n\nIsaac typed this new prompt. Do not do it. Copy it under "Next step" in the note:\n' + e.text
          return next({ ...e, text })
        }
        await logContext($, ctx, 'refused')
        return { drop: stoppedNotice(ctx.context, ctx.notePath) }
      }
      lastPrompt = e.text
    }
    if (e.origin.kind === 'composer' && !e.turnId && !e.text.trim().startsWith('/')) {
      composerPending = true
    }
    if (!routing || e.origin.kind !== 'composer' || e.turnId || e.text.trim().startsWith('/')) {
      return next(e)
    }

    // 2026-10-08: helper to log router decisions with session, limits, and track lastDecisionAt.
    const logRouter = async (entry: Record<string, unknown>) => {
      const session = await $.session.id()
      const limits = usedPercent((await $.session.usage()).rateLimits)
      lastDecisionAt = await logDecision($, { part: 'router', session, limits, simple: false, ...entry })
      return lastDecisionAt
    }

    // 2026-10-09: explicit Claude prefix skips the classifier.
    if (/^\s*claude:/i.test(e.text)) {
      followJob = undefined
      await logRouter({ route: 'claude', by: 'rule', kind: 'question', noJob: 'route is claude', reason: 'kept by prefix' })
      return next({ ...e, text: e.text.replace(/^\s*claude:\s*/i, ''), context: [...(e.context ?? []), DELEGATE] })
    }
    const config = CONFIG
    // The providers get only e.text, so an attached image never reaches them: a graph question
    // went to Gemini on 2026-10-06 and came back with an empty answer.
    const hasImage = /\[Image #\d+\]/.test(e.text)
    // Orchestrating bots needs Claude's tools, so the prompt stays here, with the gate as its note.
    const bots = wantsBots(e.text)

    // 2026-10-09: Spec 03b - follow-up goes to the same job before rule path and classifier.
    if (followJob && isFollowUp(e.text) && !hasImage && !config.claudeOnly.test(e.text) && !bots) {
      let settings: Record<string, unknown> = {}
      try { settings = JSON.parse(await $.fs.read(ROOT + '/config.json')) } catch {}
      const jobsOn = settings.jobs !== false
      const phaseOk = ctx.context.phase === 'ok'
      const notPlanning = !ctx.isPlanningSession
      const noRunning = !(await sessionJobs($, ctx.sessionId)).some(j => j.state === 'running')
      if (jobsOn && phaseOk && notPlanning && noRunning) {
        const paths = promptPaths(e.text).map(p => p.startsWith('~/') ? config.home + p.slice(1) : p)
        let secret = hasSecret(e.text) || paths.some(secretPath)
        const inputs: string[] = []
        for (const path of paths) {
          const stat = await $.fs.stat(path).catch(() => undefined)
          if (stat?.kind !== 'file') continue
          secret ||= hasSecret(await $.fs.read(path).catch(() => ''))
          inputs.push(path)
        }
        if (secret) {
          followJob = undefined
          await logRouter({ route: 'claude', by: 'rule', kind: 'question', noJob: 'secret pattern', reason: 'secret pattern; kept in Claude' })
          return next({ ...e, context: [...(e.context ?? []), DELEGATE] })
        }
        const parentId = followJob.id
        const provider = followJob.provider
        const folder = followJob.folder
        const resumeSession = followJob.providerSession
        const id = jobId()
        let job: Job | undefined = {
          id,
          session: ctx.sessionId,
          provider,
          prompt: e.text,
          folder,
          inputs,
          state: 'running',
          startedAt: new Date().toISOString(),
          isRelayed: false,
          isReturned: false,
          parent: parentId,
          ...(resumeSession ? { resumeSession } : {}),
        }
        try {
          await saveJob($, job)
          const made = await $.process.run(['mkdir', '-p', folder + '/input'], { timeoutMs: 5000 })
          if (made.exitCode !== 0) throw new Error('mkdir')
          for (const input of inputs) {
            const copied = await $.process.run(['cp', input, folder + '/input/'], { timeoutMs: 5000 })
            if (copied.exitCode !== 0) throw new Error('copy')
          }
          const launched = await $.process.run(['node', ROOT + '/scripts/run-job', ROOT + '/jobs/' + id + '.json'], { timeoutMs: 10000 })
          if (launched.exitCode !== 0) throw new Error('launcher')
          followJob = undefined
          composerPending = false
          startJobPoll($, ctx, jobRuntime)
          await logRouter({
            route: provider,
            by: 'rule',
            kind: 'task',
            reason: `follow-up to job ${parentId}`,
            job: id,
            prompt: e.text.slice(0, 200),
          })
          return { drop: jobStarted(job) }
        } catch {
          if (job) {
            Object.assign(job, { state: 'failed', isReturned: true, reason: 'setup failed', finishedAt: new Date().toISOString() })
            await saveJob($, job).catch(() => {})
          }
          followJob = undefined
          await logRouter({
            route: 'claude',
            by: 'rule',
            kind: 'task',
            noJob: 'setup failed',
            reason: 'setup failed',
            prompt: e.text.slice(0, 200),
          })
          return next({ ...e, context: [...(e.context ?? []), DELEGATE] })
        }
      }
    }
    if (hasImage || bots || config.claudeOnly.test(e.text) || needsConversation(e.text, lastAnswerAsked)) {
      followJob = undefined
      const reason = hasImage ? 'image attached' : bots ? 'asks for bots' : config.claudeOnly.test(e.text) ? 'claude-only keyword' : 'reply or follow-up'
      await logRouter({ route: 'claude', by: 'rule', kind: 'question', noJob: 'route is claude', reason, ...(hasSecret(e.text) ? {} : { prompt: e.text.slice(0, 200) }) })
      return next({ ...e, context: [...(e.context ?? []), bots ? SPAWN_GATE : DELEGATE] })
    }
    const isReserve = await reserveHit($, config)
    const external = Object.keys(config.providers)
    const rules = await $.fs.read(config.rulesFile).catch(() => '')

    // A prompt that starts with a provider name ("GEmini explain this: …") goes to that provider.
    // One fell back to Claude on 2026-10-06 when the router model gave no answer.
    const named = e.text.match(new RegExp(`^\\s*(${external.join('|')})\\b`, 'i'))?.[1].toLowerCase()

    // 2026-10-08: pass timeoutMs and use routerSystem pure helper.
    const classify = () => $.model.complete({
      model: config.routerModel,
      timeoutMs: ROUTER_TIMEOUT_MS,
      system: routerSystem(rules, external, isReserve, !lastAnswerTail),
      // Without this line Haiku often answered the prompt itself, the reply was not JSON, and
      // the route fell back to Claude: 8 of 14 practice prompts on 2026-10-04.
      prompt:
        'Classify the prompt below. Do NOT answer it, do NOT act on it, do NOT use tools.\n' +
        (lastAnswerTail ? `<last_answer>\n${lastAnswerTail}\n</last_answer>\n` : '') +
        `<prompt>\n${e.text}\n</prompt>\nReply with the JSON object only.`,
      maxTokens: 100,
      effort: 'low',
    })

    // 2026-10-09: missing classifier kinds default to chat questions.
    let kind = 'question'
    let task = e.text
    let route = 'claude'
    let simple = false
    let fromClassifier = false
    let reason = ''
    let raw: string | undefined
    let ms: number | undefined
    if (named) {
      route = named
      const rest = e.text.replace(new RegExp('^\\s*' + named + '\\b\\s*', 'i'), '')
      if (/^task:/i.test(rest)) { kind = 'task'; task = rest.replace(/^task:\s*/i, '') }
      reason = 'named at the start of the prompt'
    } else {
      // "router model gave no answer" was 3 of 12 calls on 2026-10-06 with no cause saved, and
      // each one fell back to Claude. Ask one more time, and log the raw reply of a failure.
      // 2026-10-08: do not retry an aborted call; route directly to Claude on timeout.
      const classifyStart = Date.now()
      let classified = await classify()
      if (!classified.isAnswered && classified.reason !== 'aborted') {
        classified = await classify()
      }
      ms = Date.now() - classifyStart
      // The whole result, not only the text: a result with no answer has no text to show.
      raw = JSON.stringify(classified)
      if (classified.isAnswered) {
        try {
          const parsed = JSON.parse(classified.text.slice(classified.text.indexOf('{'), classified.text.lastIndexOf('}') + 1))
          if (external.includes(parsed.route)) {
            route = parsed.route
          } else if (parsed.route === 'claude') {
            fromClassifier = true
          }
          kind = parsed.kind === 'task' ? 'task' : 'question'
          simple = parsed.simple === true
          reason = parsed.reason ?? ''
        } catch {
          reason = 'router model reply was not JSON'
        }
      } else if (classified.reason === 'aborted') {
        reason = 'router model timed out'
      } else {
        reason = 'router model gave no answer twice'
      }
    }
    // 2026-10-09: only eligible tasks can leave as jobs; secrets are never logged.
    let noJob = route === 'claude' ? 'route is claude' : kind !== 'task' ? 'kind is question' : ''
    // 2026-10-09: a secret in an external question also stays in Claude.
    if (noJob === 'kind is question' && hasSecret(e.text)) { noJob = 'secret pattern'; reason = 'secret pattern; kept in Claude'; route = 'claude'; fromClassifier = false }
    let job: Job | undefined
    if (!noJob) {
      let settings: Record<string, unknown> = {}
      try { settings = JSON.parse(await $.fs.read(ROOT + '/config.json')) } catch {}
      noJob = settings.jobs === false ? 'jobs off' : ctx.context.phase !== 'ok' ? 'phase not ok' : ctx.isPlanningSession ? 'planning session' : (await sessionJobs($, ctx.sessionId)).some(j => j.state === 'running') ? 'running job' : ''
      if (!noJob) {
        try {
          const paths = promptPaths(task).map(p => p.startsWith('~/') ? config.home + p.slice(1) : p)
          const inputs: string[] = []
          let secret = hasSecret(task) || paths.some(secretPath)
          for (const path of paths) {
            const stat = await $.fs.stat(path).catch(() => undefined)
            if (stat?.kind !== 'file') continue
            secret ||= hasSecret(await $.fs.read(path))
            inputs.push(path)
          }
          if (secret) { noJob = 'secret pattern'; reason = 'secret pattern; kept in Claude'; route = 'claude'; fromClassifier = false }
          else {
            const id = jobId()
            job = { id, session: ctx.sessionId, provider: route, prompt: task, folder: jobFolder(config.jobsDir, id), inputs, state: 'running', startedAt: new Date().toISOString(), isRelayed: false, isReturned: false }
            await saveJob($, job)
            const made = await $.process.run(['mkdir', '-p', job.folder + '/input'], { timeoutMs: 5000 })
            if (made.exitCode !== 0) throw new Error('mkdir')
            for (const input of inputs) {
              const copied = await $.process.run(['cp', input, job.folder + '/input/'], { timeoutMs: 5000 })
              if (copied.exitCode !== 0) throw new Error('copy')
            }
            const launched = await $.process.run(['node', ROOT + '/scripts/run-job', ROOT + '/jobs/' + id + '.json'], { timeoutMs: 10000 })
            if (launched.exitCode !== 0) throw new Error('launcher')
          }
        } catch {
          noJob = 'setup failed'
          if (job) { Object.assign(job, { state: 'failed', isReturned: true, reason: noJob, finishedAt: new Date().toISOString() }); await saveJob($, job).catch(() => {}) }
          job = undefined
        }
      }
    }
    const isFailure = /^router model/.test(reason)
    await logRouter({
      route,
      kind,
      simple,
      ...(job ? { job: job.id } : { noJob }),
      by: reason === 'secret pattern; kept in Claude' ? 'rule' : named ? 'rule' : config.routerModel,
      reason,
      isReserve,
      ...(noJob === 'secret pattern' || hasSecret(e.text) ? {} : { prompt: e.text.slice(0, 200) }),
      ...(ms !== undefined ? { ms } : {}),
      ...(isFailure ? { raw: raw?.slice(0, 300) } : {}),
    })

    // 2026-10-09: a launched task drops immediately; excluded tasks stay in Claude.
    if (job) { followJob = undefined; composerPending = false; startJobPoll($, ctx, jobRuntime); return { drop: jobStarted(job) } }
    if (route === 'claude' || kind === 'task') {
      // 2026-10-09: Spec 05 - evaluate cheaper tier for simple classifier-routed prompts.
      if (fromClassifier && route === 'claude') {
        const sessionModel = await $.session.model().catch(() => undefined)
        const tierModel = tierFor({
          route,
          fromClassifier,
          simple,
          isMainModelUsed: ctx.context.isMainModelUsed ?? false,
          isPlanning: ctx.isPlanningSession,
          phase: ctx.context.phase,
          tier: ctx.tier,
          sessionModel,
        })
        if (tierModel) {
          cheapPending = true
        }
      }
      return next({ ...e, context: [...(e.context ?? []), DELEGATE] })
    }

    $.ui.log(`→ ${route}: ${reason}`)
    const provided = await runProvider($, config, route, e.text)
    // An empty answer with exit 0 was relayed as a good answer on 2026-10-06 and the prompt was
    // dropped. The prompt now goes to Claude instead.
    if (!provided.ok) {
      followJob = undefined
      $.ui.log(`(${route} failed: ${provided.reason}; sent to Claude)`)
      await logRouter({ route: 'claude', by: 'rule', kind, noJob, reason: `${route} failed: ${provided.reason}`, prompt: e.text.slice(0, 200) })
      return next({ ...e, context: [...(e.context ?? []), DELEGATE] })
    }
    const answer = provided.answer
    followJob = undefined
    composerPending = false
    await $.session
      .append({
        message: {
          type: 'user',
          content: [{ type: 'text', text: `[agent-router] The user asked: ${e.text}\n${route} answered:\n${answer.slice(0, RELAY_CHARS)}` }],
        },
      })
      .catch(() => $.ui.log(`(could not relay the ${route} answer into Claude's context)`))

    // The answer was a $.ui.log line and did not draw: Isaac saw only "Answered by gemini."
    // on 2026-10-06. The drop reason is the text that he does see, so the answer goes there.
    // 2026-10-09: the terminal cut that reason at about 2000 characters and drew no line break
    // (EVAL-LOG row 49). The reason is now one line; a long answer goes to a file in full.
    const full = answer.trim()
    const flat = full.replace(/\s*\n\s*/g, ' | ')
    // 2026-10-09: a command row draws markdown in full; a mod cannot run its own command, so the
    // answer-row mod owns "/answer <file>" (EVAL-LOG row 51). Without that mod, row 49 applies.
    const canDraw = flat !== full && ((await $.command.list().catch(() => [])) ?? []).some(c => c.name === 'answer')
    if (flat.length <= ANSWER_SHOWN && !canDraw) return { drop: `Answered by ${route}: ${flat}` }
    const folder = jobFolder(config.jobsDir, jobId())
    const isSaved = await $.process.run(['mkdir', '-p', folder], { timeoutMs: 5000 }).then(() => $.fs.write(folder + '/answer.md', full + '\n')).then(() => true, () => false)
    if (isSaved && canDraw) {
      $.clock.after(1, () => $.command.run({ command: 'answer', args: folder + '/answer.md' }).then(() => {}, () => $.ui.log(`(the ${route} answer was not drawn; read ${folder}/answer.md)`)))
      return { drop: `Answered by ${route} (${full.length} characters). The answer is below and in ${folder}/answer.md` }
    }
    if (flat.length <= ANSWER_SHOWN) return { drop: `Answered by ${route}: ${flat}` }
    return { drop: `Answered by ${route}${isSaved ? `. Full answer (${full.length} characters): ${folder}/answer.md |` : ' (full answer not saved):'} ${flat.slice(0, ANSWER_SHOWN)}…` }
  })

  // 2026-10-08: reset turnCalls and link turnDecisionAt to last router decision on main turns.
  on('turn.start', async ($, e, next) => {
    // 2026-10-09: Spec 03b - clear followJob when a main turn starts.
    if (!e.agentId) {
      followJob = undefined
      // 2026-10-09: Spec 04 - reset web lookups and refusal flag on main turn start.
      currentTurnId = e.turnId ?? ''
      isWebRefused = false
      webTurn = { calls: 0, after: 0 }
      browserTurn = 0
      isBrowserRefused = false
      // 2026-10-09: Spec 05 - bind cheap pending turn and log tier decision.
      cheapTurnId = undefined
      if (cheapPending) {
        cheapTurnId = e.turnId
        cheapPending = false
        await logDecision($, { part: 'tier', session: await $.session.id(), turnId: e.turnId, model: CONFIG.simpleModel })
      }
    }
    turnCalls = { codex: 0, agy: 0, agents: [] }
    isBreakerLogged = false
    if (!isRevising) {
      reviewThisTurn = composerPending
      composerPending = false
      if (reviewThisTurn) {
        lastPrompt = e.text
        turnDecisionAt = lastDecisionAt
        // 2026-10-08: capture previous answer context before turn.complete overwrites it.
        replyContext = needsConversation(e.text, lastAnswerAsked) ? lastAnswerTail : ''
      } else {
        turnDecisionAt = ''
      }
    } else {
      turnDecisionAt = ''
    }
    return next(e)
  })

  // 2026-10-08: reserve breaker and router skill tracking on tool calls.
  on('tool.call', async ($, e, next) => {
    if (e.tool === 'Skill') {
      if (e.skill === 'model-router') isRouterSkillLoaded = true
      // 2026-10-09: planning skills recover stopped sessions and persist the exemption.
      if (CONFIG.planningSkills.test(e.skill)) {
        await loadContext($, ctx)
        ctx.isPlanningSession = true
        const wasStopped = ctx.context.phase !== 'ok'
        const { limit, tokens, round } = ctx.context
        ctx.context = { ...(wasStopped ? newContextState(limit) : ctx.context), tokens, round, isPlanning: true, isMainModelUsed: ctx.context.isMainModelUsed ?? false }
        await saveContext($, ctx)
        if (wasStopped) {
          ctx.isContextNudged = false
          await logContext($, ctx, 'planning-exempt')
        }
      }
      return next(e)
    }
    // 2026-10-09: non-planning context policy runs before reserve policy for main tools.
    await loadContext($, ctx)
    const filePath = 'file_path' in e ? String(e.file_path) : undefined
    if (!e.agentId && contextStopActive(ctx)) {
      const decision = contextGate(ctx.context, e.tool, false)
      if (decision.state !== ctx.context) {
        ctx.context = decision.state
        await saveContext($, ctx)
      }
      if (!decision.allow) return { deny: contextDenial(ctx.context, ctx.notePath, agentsPath(ROOT, ctx.sessionId)) }
    }
    if (e.tool === 'Read' && e.file_path === CONFIG.rulesFile) {
      isRouterSkillLoaded = true
    }
    if (e.tool === 'Agent') {
      return next(e)
    }
    const window = isBreakerOff ? undefined : breakerWindow(limitsNow, CONFIG.reservePercent)
    const isPlanning = e.agentId ? planningAgents.includes(agentTypes.get(e.agentId) ?? '') : ctx.isPlanningSession
    if (window && !isPlanning) {
      // 2026-10-08: notify once per turn while keeping the flag inside register.
      if (!isBreakerLogged) {
        isBreakerLogged = true
        await breakerStop($, window, String(e.tool))
      }
      return { deny: breakerDenial(window) }
    }
    // 2026-10-09: Spec 04 - gate web lookups for main session outside planning.
    if (!e.agentId && (e.tool === 'WebSearch' || e.tool === 'WebFetch')) {
      if (!ctx.isPlanningSession && ctx.webGate !== false) {
        const gate = webGate(webTurn.calls, isWebRefused)
        if (gate) {
          isWebRefused = true
          await logDecision($, { part: 'gate', verdict: 'web-refused', session: await $.session.id(), turnId: currentTurnId, tool: e.tool })
          return gate
        }
      }
      webTurn.calls++
      if (isWebRefused) webTurn.after++
    }
    // 2026-10-14: Spec 06 - gate browser calls and full Reads of large files in the main session.
    if (!e.agentId && !ctx.isPlanningSession) {
      if (BROWSER_TOOL.test(String(e.tool))) {
        const gate = browserGate(browserTurn, isBrowserRefused)
        if (gate) {
          isBrowserRefused = true
          await logDecision($, { part: 'gate', verdict: 'browser-refused', session: await $.session.id(), turnId: currentTurnId, tool: e.tool })
          return gate
        }
        browserTurn++
      }
      if (e.tool === 'Read' && filePath) {
        const read = e as { offset?: number; limit?: number; pages?: string }
        const text = read.offset === undefined && read.limit === undefined && read.pages === undefined ? await $.fs.read(filePath).catch(() => '') : ''
        const gate = readGate(filePath, text.length, text === '', readRefused.has(filePath))
        if (gate) {
          readRefused.add(filePath)
          await logDecision($, { part: 'gate', verdict: 'read-refused', session: await $.session.id(), turnId: currentTurnId, tool: e.tool, chars: text.length })
          return gate
        }
      }
    }
    // 2026-10-09: track touched files without treating tool calls as saved notes.
    const result = await next(e)
    if (result.deny === undefined && (e.tool === 'Write' || e.tool === 'Edit') && filePath) {
      touchedFiles.add(filePath)
    }
    return result
  })

  // 2026-10-08: count codex and agy Bash calls during the turn.
  on('tool.call', { tool: 'Bash' }, (_$, e, next) => {
    if (/\bcodex\s+exec\b|\bask-gpt\b/.test(e.command)) turnCalls.codex++
    if (/\bagy\s[^|;&]*(-p|--print)\b|\bask-gemini\b/.test(e.command)) turnCalls.agy++
    return next(e)
  })

  // 2026-10-08: record spawned agent models during the turn.
  // 2026-10-08: check the reserve breaker and spawn gate before starting an agent.
  on('agent.spawn', async ($, e, next) => {
    // 2026-10-09: context stops block spawns only outside planning sessions.
    await loadContext($, ctx)
    if (contextStopActive(ctx) && ctx.context.phase !== 'ok') {
      return { deny: contextDenial(ctx.context, ctx.notePath, agentsPath(ROOT, ctx.sessionId)) }
    }
    const window = isBreakerOff ? undefined : breakerWindow(limitsNow, CONFIG.reservePercent)
    if (window && !planningAgents.includes(e.subagentType)) {
      // 2026-10-08: notify once per turn while keeping the flag inside register.
      if (!isBreakerLogged) {
        isBreakerLogged = true
        await breakerStop($, window, 'Agent')
      }
      return { deny: breakerDenial(window) }
    }
    if (!planningAgents.includes(e.subagentType)) {
      // 2026-10-08: cap running non-planning subagents.
      const cap = capDenial(await $.agent.list(), planningAgents, CONFIG.maxSubagents)
      if (cap) {
        await logDecision($, { part: 'gate', verdict: 'blocked', reason: 'cap', session: await $.session.id(), type: e.subagentType })
        return { deny: cap }
      }
      // 2026-10-08: planning agents exempt from Opus spawn gate.
      const definition = definitionModel(await $.fs.read(`${CONFIG.agentsDir}/${e.subagentType}.md`).catch(() => ''))
      const resolved = spawnModel(e.fork ? undefined : e.model, e.fork ? undefined : definition, e.parentModel)
      const denial = spawnDenial(resolved, isRouterSkillLoaded)
      if (denial) {
        await logDecision($, { part: 'gate', verdict: 'blocked', session: await $.session.id(), type: e.subagentType, model: resolved })
        return { deny: denial }
      }
      // 2026-10-09: Spec 04 - refuse research subagent spawn one time per turn.
      if (!ctx.isPlanningSession && ctx.webGate !== false && !isWebRefused && Boolean(e.prompt && RESEARCH_SPAWN.test(e.prompt))) {
        isWebRefused = true
        await logDecision($, { part: 'gate', verdict: 'web-refused', session: await $.session.id(), turnId: currentTurnId, tool: 'Agent' })
        return { deny: WEB_GATE }
      }
    }
    const started = await next(e)
    if (started.deny === undefined) {
      turnCalls.agents.push(started.model)
    }
    if (started.agentId) {
      agentTypes.set(started.agentId, e.subagentType)
    }
    return started
  })

  on('turn.complete', async ($, e, next) => {
    // 2026-10-09: Spec 05 - clear cheap turn id for this completed turn.
    if (!e.agentId && e.turnId === cheapTurnId) {
      cheapTurnId = undefined
    }
    // 2026-10-09: normalize absent subagent text before the engine validates next.
    const result = await next(e.agentId ? { ...e, answer: e.answer ?? '' } : e)

    // 2026-10-08: log turn metrics on main loop completion for every reason.
    if (!e.agentId) {
      const session = await $.session.id()
      await logDecision($, {
        part: 'turn',
        session,
        turnId: e.turnId,
        ...(turnDecisionAt ? { decisionAt: turnDecisionAt } : {}),
        reason: e.reason,
        ms: e.durationMs,
        isRevision: isRevising,
        codex: turnCalls.codex,
        agy: turnCalls.agy,
        agents: turnCalls.agents,
        // 2026-10-09: Spec 04 - log web lookup calls, refusal flag, and calls after refusal.
        web: { calls: webTurn.calls, refused: isWebRefused, after: webTurn.after },
        ...(e.usage ? { usage: e.usage } : {}),
      })
    }

    // 2026-10-09: only non-planning stops handle handoffs, late results, and checker skips.
    await loadContext($, ctx)
    if (contextStopActive(ctx) && ctx.context.phase !== 'ok') {
      if (e.agentId) {
        const path = agentsPath(ROOT, ctx.sessionId)
        const section = '\n## Subagent result (' + (agentTypes.get(e.agentId) ?? e.agentId) + ')\n' + (e.answer ?? '').slice(0, 1500) + '\n'
        agentResults = agentResults.then(async () => {
          const appended = await $.process.run(['/bin/sh', '-c', 'cat >> "$0"', path], { stdin: section, timeoutMs: 5000 }).catch(() => undefined)
          if (appended?.exitCode === 0) return
          const old = await $.fs.read(path).catch(() => '')
          await $.fs.write(path, old + section).catch(() => {})
        }).catch(() => {})
        await agentResults
        return result
      }
      isRevising = false
      $.ui.status('checker: skipped (context limit)')
      if (ctx.context.phase === 'stopping') {
        // 2026-10-09: only a resolved router write establishes an answer's handoff note.
        const note = noteFrom(e.answer ?? '')
        const exists = note ? await $.fs.write(ctx.notePath, note).then(() => true).catch(() => false) : false
        if (exists) ctx.context = { ...ctx.context, isNoteWritten: true }
        if (!exists && !ctx.context.isAsked) {
          ctx.context = { ...ctx.context, isAsked: true }
          await saveContext($, ctx)
          void $.prompt.submit({ text: handoffPrompt(ctx.context, ctx.notePath, agentsPath(ROOT, ctx.sessionId)) }).catch(() => {})
          return result
        }
        if (!exists) {
          const agents = (await $.agent.list().catch(() => [])).filter(a => a.status === 'running').map(a => a.type)
          await $.fs.write(ctx.notePath, fallbackNote(lastPrompt, [...touchedFiles], agents)).catch(() => {})
        }
        ctx.context = { ...ctx.context, phase: 'stopped' }
        await saveContext($, ctx)
        await logContext($, ctx, 'stopped')
        $.ui.log(stoppedNotice(ctx.context, ctx.notePath))
      }
      return result
    }

    if (e.agentId || e.reason !== 'answer') {
      return result
    }
    lastAnswerAsked = /\?\s*$/.test(e.answer.trim().split('\n').filter(l => l.trim()).pop() ?? '')
    lastAnswerTail = e.answer.trim().slice(-LAST_ANSWER_CHARS)
    if (isRevising) {
      isRevising = false
      const outcome = e.answer.trim() === reviewedAnswer.trim() ? 'unchanged' : 'changed'
      $.ui.status(`checker: revision shown (${outcome}, not re-checked)`)
      await logDecision($, { part: 'checker', verdict: 'revision', outcome })
      return result
    }
    if (!checking) {
      return result
    }
    // 2026-11-17 (Isaac): the voice (manager) window is not reviewed; the review text would be read aloud and dictated back.
    const voiceId = (await $.fs.read(ROOT + '/../../speak-on').catch(() => '')).trim()
    if (voiceId && voiceId === ctx.sessionId) {
      $.ui.status('checker: skipped (voice window)')
      return result
    }
    if (!reviewThisTurn) {
      $.ui.status('checker: skipped (turn not started by your prompt)')
      await logDecision($, { part: 'checker', verdict: 'skipped', reason: 'turn not started by your prompt' })
      return result
    }
    if (e.answer.length < MIN_REVIEW_CHARS) {
      $.ui.status('checker: skipped (short answer)')
      await logDecision($, { part: 'checker', verdict: 'skipped', reason: 'short answer' })
      return result
    }
    if (skipReview(e.answer)) {
      $.ui.status('checker: skipped (progress update or question to you)')
      await logDecision($, { part: 'checker', verdict: 'skipped', reason: 'progress update or question' })
      return result
    }

    void (async () => {
      const config = CONFIG
      $.ui.status(`checker: ${config.reviewer} reviewing…`)
      const review = await runProvider($, config, config.reviewer, reviewPrompt(lastPrompt, e.answer, replyContext))
      // 2026-10-09: unavailable reviews cannot become revision instructions.
      const feedback = review.ok ? review.answer : ''
      const numbering = numberingIssue(e.answer)
      const issues = [...parseIssues(feedback, maxIssues(e.answer)), ...(numbering ? [numbering] : [])]

      if (issues.length === 0) {
        const isPass = /^(VERDICT:\s*)?PASS\b/m.test(feedback)
        $.ui.status(isPass ? `checker: ✓ passed (${config.reviewer})` : `checker: no usable review from ${config.reviewer}`)
        await logDecision($, { part: 'checker', verdict: isPass ? 'pass' : 'no usable review', prompt: lastPrompt.slice(0, 200), ...(isPass ? {} : { feedback: feedback.slice(0, 500) }) })
        return
      }
      // 2026-10-08: only HIGH issues revise; LOW issues are logged and do not revise.
      const high = issues.filter(isHigh)
      const low = issues.filter(i => !isHigh(i))

      if (high.length === 0) {
        $.ui.status(`checker: ${config.reviewer} noted ${low.length} low issue${low.length === 1 ? '' : 's'} (not revised)`)
        await logDecision($, { part: 'checker', verdict: 'low only, not revised', high: 0, low: low.length, prompt: lastPrompt.slice(0, 200), feedback: issues.join('\n').slice(0, 500) })
        return
      }

      const count = `${high.length} issue${high.length === 1 ? '' : 's'}`
      if (await reserveHit($, config)) {
        $.ui.log(`${config.reviewer} feedback (not sent to Claude, usage reserve reached):\n${issues.join('\n')}`)
        $.ui.status(`checker: ${config.reviewer} flagged ${count} (reserve: not revised)`)
        await logDecision($, { part: 'checker', verdict: 'flagged, not revised (reserve)', high: high.length, low: low.length, prompt: lastPrompt.slice(0, 200), feedback: issues.join('\n').slice(0, 500) })
        return
      }

      // 2026-10-09: a detached checker respects context stops only outside planning.
      if (contextStopActive(ctx) && ctx.context.phase !== 'ok') {
        isRevising = false
        $.ui.status('checker: skipped (context limit)')
        await logDecision($, { part: 'checker', verdict: 'flagged, not revised (context limit)' })
        return
      }
      isRevising = true
      reviewedAnswer = e.answer
      $.ui.status(`checker: ${config.reviewer} flagged ${count} → revising`)
      await logDecision($, { part: 'checker', verdict: 'flagged, revising', high: high.length, low: low.length, prompt: lastPrompt.slice(0, 200), feedback: issues.join('\n').slice(0, 500) })
      await $.prompt.submit({ text: revisionPrompt(config.reviewer, high) }).catch(() => {})
    })()

    return result
  })
}
