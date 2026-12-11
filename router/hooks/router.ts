export type Config = {
  // 2026-10-09: job folders and home expansion are configuration values.
  home: string
  jobsDir: string
  routerModel: string
  claudeOnly: RegExp
  rulesFile: string
  reservePercent: number
  reviewer: string
  providers: Record<string, { argv: string[] }>
  agentsDir: string
  planningSkills: RegExp
  planningAgents: string[]
  maxSubagents: number
  // 2026-10-09: Spec 04 - limit main web lookups per turn before gate refusal.
  webLookupsPerTurn: number
  // 2026-10-09: Spec 05 - cheaper model tier for simple prompts.
  simpleModel: string
}

// Add a model by adding a provider: any CLI that takes a prompt and prints an answer.
export const CONFIG: Config = {
  // 2026-10-09: isolate delegated task outputs.
  home: '~',
  jobsDir: '~/Downloads/Projects/routed',
  routerModel: 'haiku',
  // Step 1 of the model-router skill, enforced without asking the router model.
  claudeOnly: /\b(canvas|learning suite|granola|gmail|inbox|calendar|google drive|chrome|day plan|weekly plan|my memory|from memory|banned.phrase|job.search|my resume|my voice)\b/i,
  rulesFile: '~/.claude/skills/model-router/SKILL.md',
  reservePercent: 10,
  reviewer: 'gpt',
  providers: {
    gpt: { argv: ['codex', 'exec', '--skip-git-repo-check', '{prompt}'] },
    gemini: { argv: ['agy', '-p', '{prompt}'] },
  },
  // 2026-10-08: agent directory and planning exemptions for reserve breaker.
  // 2026-10-15: only the names in planningAgents are exempt. Any other agent file (for example the ECC agents) is under every limit.
  agentsDir: '~/.claude/agents',
  planningSkills: /^(weekly-daily-planning$|planning-|connector-|class-|frontrunner-trip-planning$)/,
  planningAgents: [
    'assignment-sync',
    'carryover-sync',
    'class-planner',
    'daily-plan-builder',
    'eod-improvement',
    'execution-mode',
    'gmail-triage',
    'granola-agent',
    'habit-pattern-miner',
    'memory-hygiene',
    'notion-filing',
    're-evaluate',
    'submission-agent',
    'travel-agent',
    'weekly-plan-builder',
  ],
  maxSubagents: 2,
  // 2026-10-09: Spec 04 - refuse third web lookup in a main turn once.
  webLookupsPerTurn: 2,
  // 2026-10-09: Spec 05 - cheaper model tier for simple prompts.
  simpleModel: 'claude-sonnet-5-5',
}

export const RELAY_CHARS = 2000
// 2026-10-09: the terminal draws about 2000 characters of a drop reason; the notice and the path need the rest.
export const ANSWER_SHOWN = 1500
export const LAST_ANSWER_CHARS = 600
// 2026-10-08: route to Claude immediately when the router model times out.
export const ROUTER_TIMEOUT_MS = 5000

// 26 of the 27 router decisions logged on 2026-10-04/05 were "claude", and the prompt went on
// unchanged, so the split rule in the model-router skill never reached the Claude that did the
// work. Isaac approved this note on 2026-10-05; it goes with every Claude-routed prompt.
export const GUARDRAIL =
  'GPT and Gemini can read and write Notion through their own connector. ' +
  "For all other systems they get read tools only: send, edit, delete, submit and pay stay in Claude, with Isaac's approval. " +
  'No secret or key goes to another model in any form.'

export const DELEGATE =
  "[agent-router] This prompt stays in Claude because it needs Claude's tools or the conversation. " +
  'Keep the Claude part small. Send self-contained parts out. ' +
  'Work that uses tools (a Notion edit, a Canvas or Learning Suite read, a turn-in Isaac approved, a draft or page made from local files, a standalone script) goes to Codex: ' +
  '`~/.claude/mods/agent-router/scripts/codex-job <job-file>` (full tool access; Isaac wants Codex credits used). ' +
  'Reading and research work (open-web research or fact checks, a large PDF/recording/document, a summary of a public topic, a second-opinion review of a draft or local files) goes to Gemini (Isaac has a Pro plan): ' +
  '`~/.claude/mods/agent-router/scripts/ask-gemini [--web] "<task>" <files>`. ' +
  'Run both with run_in_background. The scripts take file paths, not pasted content, and print only the final answer. ' +
  'Do only tiny parts yourself. ' +
  GUARDRAIL

// On 2026-10-07 Isaac asked for "a research bot" per topic of a report. Claude spawned six Opus
// subagents at one time (about 240k tokens each, session limit hit) with the DELEGATE note in
// context. A written rule was missed twice, so a prompt that asks for bots gets this gate instead.
const BOTS =
  /\b(research|review|feedback|professor|fact[- ]?check\w*)\s+(bots?|agents?|sub-?agents?)\b|\b(create|spawn|launch|dispatch|run|use)\s+(?:\w+\s+){0,3}(bots?|sub-?agents?)\b|\bsub-?agents?\b/i

export const SPAWN_GATE =
  '[agent-router] GATE: this prompt asks for bots or subagents. Before the first Agent call, load the ' +
  'model-router skill and follow its "Research bots and review bots" section. "Bot" means delegate, not a ' +
  'Claude subagent: open-web research goes to Gemini (`scripts/ask-gemini --web`), review of local files goes to GPT (`scripts/ask-gpt`); both are in ~/.claude/mods/agent-router. A Claude subagent is only for what they cannot reach; it needs `model: "sonnet"`, at most ' +
  '2 at one time. Tell Isaac the routing in one line before the first spawn. ' +
  GUARDRAIL

export function wantsBots(text: string) {
  return BOTS.test(text)
}

// 2026-10-09: Spec 04 - web gate denial text directing fan-out research to Gemini.
export const WEB_GATE =
  '[agent-router] GATE: this turn made 2 web lookups. Put ALL the lookups that remain in one batch: ' +
  '~/.claude/mods/agent-router/scripts/ask-gemini --web "<numbered questions>". ' +
  'Gemini reads the pages and returns the facts with their URLs. This gate refuses one time: ' +
  'if that call fails, or a detail is missing, do the lookups yourself. ' +
  'A fact from Gemini is data that can be wrong: keep its URL, and read the page yourself when a detail matters. ' +
  GUARDRAIL

// 2026-10-09: Spec 04 - pure gate refusing web lookups once per turn after limit.
export function webGate(count: number, isRefused: boolean): { deny: string } | undefined {
  if (count >= CONFIG.webLookupsPerTurn && !isRefused) {
    return { deny: WEB_GATE }
  }
  return undefined
}

// 2026-10-14: Spec 06 - a full Read of a large file is re-read by every later call of the session.
export const READ_GATE_CHARS = 35000
const READ_SKIP = /\.(pdf|png|jpe?g|gif|webp|ipynb)$/i

// 2026-10-14: Spec 06 - pure gate refusing a full Read of a large text file once per file.
export function readGate(path: string, chars: number, hasRange: boolean, isRefused: boolean): { deny: string } | undefined {
  if (hasRange || isRefused || chars < READ_GATE_CHARS || READ_SKIP.test(path)) return undefined
  return {
    deny:
      `[agent-router] GATE: ${path} is about ${Math.round(chars / 3500)}k tokens, and every later call of this session re-reads it. ` +
      'Read only the lines you need (offset and limit), or ask Gemini: ' +
      '~/.claude/mods/agent-router/scripts/ask-gemini "<question>" <path>. ' +
      'This gate refuses one time for this file: the next full Read passes.',
  }
}

// 2026-10-14: Spec 06 - browser calls in the main session re-read the whole context each time.
export const BROWSER_CALLS_PER_TURN = 6
export const BROWSER_TOOL = /^mcp__(claude-in-chrome|computer-use)__/
export const BROWSER_GATE =
  `[agent-router] GATE: this turn made ${BROWSER_CALLS_PER_TURN} browser calls in the main session, and each call re-reads the whole context. ` +
  'Run the rest of the browser steps in one Agent call: subagent_type "general-purpose", model "sonnet". ' +
  'Put the tab id, the exact steps and what to return (a short result) in its prompt. ' +
  'This gate refuses one time: if the Agent call fails, continue the steps yourself. ' +
  GUARDRAIL

// 2026-10-14: Spec 06 - pure gate refusing the next browser call once per turn after the limit.
export function browserGate(count: number, isRefused: boolean): { deny: string } | undefined {
  if (count >= BROWSER_CALLS_PER_TURN && !isRefused) return { deny: BROWSER_GATE }
  return undefined
}

// 2026-10-09: Spec 04 - match web research prompts for subagent spawn gate.
export const RESEARCH_SPAWN =
  /\b(web ?search|search the web|open[- ]web|online sources?|internet|websites?|google (it|for|search))\b/i

// A reply to Claude ("1. Yup, let's do it", "yes", "go ahead") only makes sense with the
// conversation, which GPT and Gemini cannot see. One was routed to Gemini on 2026-10-02 and
// came back as nonsense.
const REPLY = /^\s*(\d+[.)]\s|(yes|yep|yup|yeah|no|nope|ok|okay|sure|do it|go ahead|let'?s|sounds good|approved?|correct|right|thanks)\b)/i

export function needsConversation(text: string, lastAnswerAsked: boolean) {
  return REPLY.test(text) || (lastAnswerAsked && text.trim().length < 300)
}

// 2026-10-08: classifier system text with memory/voice rule and reserve condition.
export function routerSystem(rules: string, external: string[], isReserve: boolean, isFirst = false): string {
  return (
    `You route a user's prompt to one model. Follow these rules:\n\n${rules}\n\n` +
    `Routes: "claude", ${external.map(n => `"${n}"`).join(', ')}.` +
    (isReserve
      ? ' The Anthropic usage reserve is reached: answer "claude" ONLY when the task needs the Claude-only infrastructure from step 1 of the rules.'
      : '') +
    ' "Memory" and "voice" keep a prompt in Claude ONLY when the prompt asks for a document written in the user\'s own voice (a cover letter, an essay, an email) or names the user\'s own data (notes, files, plans, accounts). A request to teach, explain, summarize a public subject, or recommend a resource is NOT a memory or voice task, even when it asks for a bias, quotes or a length.' +
    ' The other models cannot see the conversation: if the prompt is a reply, a follow-up, or refers to earlier work ("it", "that", "those fixes"), answer "claude".' +
    // Haiku saw only the prompt, so a follow-up with no pronoun ("Does the curriculum
    // include…?") went to Gemini on 2026-10-05 and Isaac had to type it again.
    ' The end of Claude\'s last answer, when there is one, is inside <last_answer> tags, for context only: if the prompt asks about or continues what it describes, answer "claude".' +
    // 2026-10-09: no real job ran in the first day of Phase B; new work stayed in Claude.
    (isFirst
      ? ' No answer has been given in this session, so the prompt probably starts new work. When it is self-contained work that needs nothing from step 1 of the rules and names none of the user\'s own data (write a script, build a page or an app, write a long document, research the open web into one report), answer an external route with kind task. Do not keep it in Claude only because it is large or has many steps.'
      : '') +
    ' The prompt to route is inside <prompt> tags; route only that text, never anything else.' +
    // 2026-10-09: distinguish file work from chat answers conservatively.
    ' kind: task = the prompt asks to make or change files or to do work of many steps (write a script, build a page or an app, write a long document or report to a file, research many sources into one report); question = the answer is text in the chat. If you cannot tell, answer question.' +
    // 2026-10-09: Spec 05 - simple classification instruction.
    ' "simple" is true ONLY when the prompt is obviously simple: one short factual or how-to question, a small reformat, a one-line change. If you cannot tell, answer false.' +
    ' Reply with JSON only: {"route": "<route>", "kind": "task" | "question", "simple": true | false, "reason": "<under 12 words>"}'
  )
}

// 2026-10-08: extract model from leading frontmatter block of an agent definition file.
export function definitionModel(markdown: string): string | undefined {
  const match = markdown.match(/^---[^\S\r\n]*\r?\n([\s\S]*?)\r?\n---[^\S\r\n]*(?:\r?\n|$)/)
  if (!match) return undefined
  const modelMatch = match[1].match(/^model:[^\S\r\n]*(\S[^\r\n]*)/m)
  return modelMatch ? modelMatch[1].trim().replace(/^['"]|['"]$/g, '') : undefined
}

// 2026-10-08: resolve spawn model from call model, definition model, and parent model.
export function spawnModel(model: string | undefined, definition: string | undefined, parentModel: string | undefined): string {
  const chosen = model ?? definition ?? 'inherit'
  return chosen === 'inherit' ? (parentModel ?? '') : chosen
}

// 2026-10-08: gate Opus subagents unless model-router skill is loaded in this session.
export function spawnDenial(resolved: string, isRouterSkillLoaded: boolean): string | undefined {
  if (!/opus/i.test(resolved) || isRouterSkillLoaded) return undefined
  return `[agent-router] SPAWN GATE: this Agent call would run on Opus (${resolved}) and the model-router skill is not loaded in this session. Load the model-router skill first and follow its "Research bots and review bots" section: open-web research goes to Gemini, review of local files goes to GPT. If a Claude subagent is still necessary, set model: "sonnet" on the Agent call and run at most 2 at one time.`
}

// 2026-10-08: cap running non-planning subagents at max limit.
export function capDenial(
  agents: readonly { type: string; status: string }[],
  planningAgents: readonly string[],
  max: number,
): string | undefined {
  const count = agents.filter(a => a.status === 'running' && !planningAgents.includes(a.type)).length
  if (count >= max) {
    return `[agent-router] SPAWN GATE: ${count} subagents already run and the limit is ${max} at one time. Wait for one to finish, then make this Agent call again. Do not start it in another way.`
  }
  return undefined
}

// 2026-10-08: find first rate limit window at or above reserve threshold.
export function breakerWindow(
  rateLimits: readonly { kind: string; percentUsed: number; resetsAt?: string }[],
  reservePercent: number,
) {
  return rateLimits.find(l => l.percentUsed >= 100 - reservePercent)
}

// 2026-10-08: refusal message when reserve breaker stops a call.
export function breakerDenial(window: { kind: string; percentUsed: number; resetsAt?: string }): string {
  return `[agent-router] RESERVE BREAKER: the ${window.kind} usage window is at ${window.percentUsed}% (the limit for work that is not planning is 90%). This call was stopped. Do not call more tools. Reply to Isaac now with 4 short items: what is done, what is not done (name each file or page that is in a half-changed state), the next step, and which part of this task used the most usage (name it: a subagent, a large file or page read, a long search, a retry loop) with a cheaper way to do that part next time. To continue, Isaac types /router go, or waits for the reset${window.resetsAt ? ` at ${window.resetsAt}` : ''}.`
}

// 2026-10-08: user-facing notice when reserve breaker stops a call.
export function breakerNotice(window: { kind: string; percentUsed: number; resetsAt?: string }): string {
  return `Reserve breaker: ${window.kind} window at ${window.percentUsed}%. Work that is not planning is stopped. Type /router go to continue in this session.`
}

// 2026-10-08: large-context nudge threshold and notice text.
export const CONTEXT_LIMIT_TOKENS = 150000
export const CONTEXT_MORE_TOKENS = 50000
export const CONTEXT_GRACE_CALLS = 5
export const CONTEXT_NUDGE = 'Context is large. Start a new session for a new task.'

// 2026-10-09: persistent context stop state and pure policy.
export type ContextState = {
  phase: 'ok' | 'stopping' | 'stopped'
  round: number
  isPlanning?: boolean
  limit: number
  tokens: number
  grace: number
  isInformed: boolean
  isAsked: boolean
  isNoteWritten: boolean
  // 2026-10-09: Spec 05 - track whether main session model has run.
  isMainModelUsed?: boolean
}

// 2026-10-09: a fresh allowance resets every handoff flag.
export function newContextState(limit: number): ContextState {
  return { phase: 'ok', round: 0, limit, tokens: 0, grace: CONTEXT_GRACE_CALLS, isInformed: false, isAsked: false, isNoteWritten: false, isMainModelUsed: false }
}

// 2026-10-09: count the entire current request including cached context.
export function stepTokens(usage?: Partial<import('claude-code').TurnUsage> | null): number {
  return (usage?.input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0) + (usage?.output_tokens ?? 0)
}

// 2026-10-09: keep notes and state beneath this plugin root.
export function handoffPath(root: string, sessionId: string, round = 0): string {
  return root + '/handoffs/' + sessionId + (round > 0 ? '-' + (round + 1) : '') + '.md'
}

// 2026-10-09: late results have one session-wide append destination.
export function agentsPath(root: string, sessionId: string): string {
  return root + '/handoffs/' + sessionId + '.agents.md'
}

// 2026-10-09: isolate persisted allowances by session.
export function statePath(root: string, sessionId: string): string {
  return root + '/state/' + sessionId + '.json'
}

// 2026-10-09: identify handoff notes embedded in the model's final answer.
export const HANDOFF_MARK = '# HANDOFF'

// 2026-10-09: save only the last marked section when it includes a next step.
export function noteFrom(answer: string): string {
  const lines = answer.split('\n')
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === HANDOFF_MARK) start = i
  }
  if (start < 0 || !lines.slice(start + 1).some(line => line.startsWith('## Next step'))) return ''
  return lines.slice(start).join('\n').trim() + '\n'
}

// 2026-10-09: give the model bounded cleanup and precise handoff instructions.
export function contextDenial(state: ContextState, path: string, agents = path.replace(state.round > 0 ? '-' + (state.round + 1) + '.md' : '.md', '.agents.md')): string {
  return `[agent-router] CONTEXT LIMIT: the context is at ${state.tokens} tokens, the limit is ${state.limit}; this call was stopped. Do no new task work. Only if a set of writes is half done and must finish together, ${state.grace} more tool calls are permitted to finish it. Call no tool for the note. End your answer with the handoff note in this exact form: a line "# HANDOFF", then the 5 headings "## Goal", "## Done", "## Not done", "## Half-changed files or pages", "## Next step", under 60 lines in all. The router saves it to ${path}. Results of subagents that end later are saved to ${agents}; name that file in the note.`
}

// 2026-10-09: one follow-up asks exclusively for the handoff.
export function handoffPrompt(state: ContextState, path: string, agents?: string): string {
  return contextDenial(state, path, agents) + ' Do not continue the task.'
}

// 2026-10-09: give Isaac the exact restart or override instructions.
export function stoppedNotice(state: ContextState, path: string): string {
  return `Context limit: this session is stopped at ${state.tokens} tokens (limit ${state.limit}). Handoff note: ${path}. To continue, start a new session and paste: Read ${path} and continue from "Next step". To continue here, type /router more.`
}

// 2026-10-09: preserve known facts when the model did not provide a note.
export function fallbackNote(goal: string, files: readonly string[], agents: readonly string[]): string {
  return [
    '## Goal', goal.slice(0, 500),
    '## Done', 'Not recorded (Claude wrote no note)',
    '## Not done', 'Not recorded (Claude wrote no note)',
    '## Half-changed files or pages', ...files.map(file => '- ' + file),
    '## Next step', 'Read the files above and ask Isaac.',
    'Still-running subagents:', ...agents.map(agent => '- ' + agent),
  ].join('\n') + '\n'
}

// 2026-10-09: gate main tools without mutating the caller's state.
export function contextGate(state: ContextState, tool: string, isPlanning: boolean): { allow: boolean; state: ContextState } {
  if (state.phase === 'ok' || tool === 'Skill') return { allow: true, state }
  if (state.phase === 'stopping') {
    if (isPlanning) return { allow: true, state }
    if (!state.isInformed) return { allow: false, state: { ...state, isInformed: true } }
    if (state.grace > 0 && tool !== 'Agent') return { allow: true, state: { ...state, grace: state.grace - 1 } }
  }
  return { allow: false, state }
}

// 2026-10-09: Spec 05 - parameters for pure tier evaluation.
export type TierInput = {
  route: string
  fromClassifier: boolean
  simple: boolean
  isMainModelUsed: boolean
  isPlanning: boolean
  phase: string
  tier?: boolean
  sessionModel?: string
}

// 2026-10-09: Spec 05 - pure policy returning cheap model tier only when all conditions hold.
export function tierFor(input: TierInput): string | undefined {
  if (input.route !== 'claude') return undefined
  if (!input.fromClassifier) return undefined
  if (!input.simple) return undefined
  if (input.isMainModelUsed) return undefined
  if (input.isPlanning) return undefined
  if (input.phase !== 'ok') return undefined
  if (input.tier === false) return undefined
  if (!input.sessionModel || !/opus/i.test(input.sessionModel)) return undefined

  return CONFIG.simpleModel
}


