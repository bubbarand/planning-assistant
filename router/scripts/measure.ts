declare const process: any

// 2026-10-09: keep default paths safe when loaded without Node built-ins.
function homePath(path: string): string {
  if (typeof process === 'undefined' || typeof process.getBuiltinModule !== 'function') return path
  const { join } = process.getBuiltinModule('node:path')
  const { homedir } = process.getBuiltinModule('node:os')
  return join(homedir(), path)
}

export const FROM = '2026-10-02'
export const TO = '2026-10-09'
export const TIME_ZONE = 'America/Denver'
export const PROJECTS_DIR = homePath('.claude/projects')
export const LOG = homePath('.claude/mods/agent-router/decisions.jsonl')
export const TOP = 15
export const PRICES = { opus: { input: 5, output: 25 }, sonnet: { input: 3, output: 15 }, haiku: { input: 1, output: 5 } }

export type Call = { id: string, session: string, at: string, model: string, isSubagent: boolean, input: number, output: number, cacheRead: number, cacheWrite5m: number, cacheWrite1h: number }

// 2026-10-09: ignore malformed transcript and decision lines.
export function jsonLines(text: string): any[] {
  const rows: any[] = []
  for (const line of text.split('\n')) {
    try {
      const row = JSON.parse(line)
      if (row && typeof row === 'object') rows.push(row)
    } catch {}
  }
  return rows
}

// 2026-10-09: normalize missing or invalid token counts.
function tokens(value: any): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

// 2026-10-09: combine repeated content blocks using per-field token maxima.
export function dedupe(calls: Call[]): Call[] {
  const found = new Map<string, Call>()
  for (const call of calls) {
    const old = found.get(call.id)
    if (!old) found.set(call.id, { ...call })
    else {
      for (const key of ['input', 'output', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h'] as const) old[key] = Math.max(old[key], call[key])
      old.isSubagent ||= call.isSubagent
    }
  }
  return [...found.values()]
}

// 2026-10-09: extract API usage without counting synthetic assistant messages.
export function parseCalls(text: string, isSubagentFile: boolean): Call[] {
  const calls: Call[] = []
  for (const row of jsonLines(text)) {
    const m = row.message
    if (row.type !== 'assistant' || !m?.usage || typeof m.usage !== 'object' || !m.id || m.model === '<synthetic>') continue
    const u = m.usage
    const split = u.cache_creation
    const hasSplit = split && (split.ephemeral_5m_input_tokens != null || split.ephemeral_1h_input_tokens != null)
    calls.push({ id: m.id, session: row.sessionId ?? '', at: row.timestamp ?? '', model: m.model ?? 'unknown', isSubagent: row.isSidechain === true || row.agentId != null || isSubagentFile,
      input: tokens(u.input_tokens), output: tokens(u.output_tokens), cacheRead: tokens(u.cache_read_input_tokens),
      cacheWrite5m: hasSplit ? tokens(split.ephemeral_5m_input_tokens) : 0,
      cacheWrite1h: hasSplit ? tokens(split.ephemeral_1h_input_tokens) : tokens(u.cache_creation_input_tokens) })
  }
  return dedupe(calls)
}

// 2026-10-09: retain unknown model names while recognizing priced families.
export function family(model: string): string {
  return ['opus', 'sonnet', 'haiku'].find(name => model.toLowerCase().includes(name)) ?? model
}

// 2026-10-09: calculate the fixed dollar proxy for plan usage.
export function cost(call: Call): { input: number, output: number, cacheRead: number, cacheWrite: number, total: number } {
  const price = PRICES[family(call.model) as keyof typeof PRICES] ?? PRICES.opus
  const input = call.input * price.input / 1e6
  const output = call.output * price.output / 1e6
  const cacheRead = call.cacheRead * price.input * 0.1 / 1e6
  const cacheWrite = (call.cacheWrite5m * 1.25 + call.cacheWrite1h * 2) * price.input / 1e6
  return { input, output, cacheRead, cacheWrite, total: input + output + cacheRead + cacheWrite }
}

// 2026-10-09: determine the calendar day using Denver daylight saving rules.
export function dayOf(at: string): string {
  const date = new Date(at)
  if (!Number.isFinite(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

// 2026-10-09: filter inclusive local calendar dates.
export function inInterval(at: string, from: string, to: string): boolean {
  const day = dayOf(at)
  return day !== '' && day >= from && day <= to
}

// 2026-10-09: total context excludes generated output.
export function context(call: Call): number {
  return call.input + call.cacheRead + call.cacheWrite5m + call.cacheWrite1h
}

// 2026-10-09: sum raw token kinds and their weighted costs.
function totals(calls: Call[]) {
  return calls.reduce((sum, call) => {
    sum.input += call.input
    sum.output += call.output
    sum.cacheRead += call.cacheRead
    sum.cacheWrite += call.cacheWrite5m + call.cacheWrite1h
    sum.total += cost(call).total
    return sum
  }, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 })
}

// 2026-10-09: format comparable shares even for empty datasets.
export function percent(value: number, total: number): string {
  return `${(total ? value / total * 100 : 0).toFixed(1)}%`
}

// 2026-10-09: group calls deterministically for reporting and extraction.
export function groups(calls: Call[], key: (call: Call) => string): [string, Call[]][] {
  const result = new Map<string, Call[]>()
  for (const call of calls) {
    const name = key(call)
    if (!result.has(name)) result.set(name, [])
    result.get(name)!.push(call)
  }
  return [...result.entries()].sort(([a], [b]) => a.localeCompare(b))
}

// 2026-10-09: share a stable session ranking between the two scripts.
export function rankedSessions(calls: Call[]): [string, Call[]][] {
  return groups(calls, call => call.session).sort((a, b) => totals(b[1]).total - totals(a[1]).total || a[0].localeCompare(b[0]))
}

// 2026-10-09: render raw usage alongside its weighted share.
function rawRow(calls: Call[], total: number): string {
  const t = totals(calls)
  return `calls ${calls.length} | input ${t.input} | output ${t.output} | cache read ${t.cacheRead} | cache write ${t.cacheWrite} | share ${percent(t.total, total)}`
}

// 2026-10-09: summarize usage and external invocations in six sections.
export function report(calls: Call[], logText: string, from: string, to: string, top: number): string {
  calls = calls.filter(call => inInterval(call.at, from, to))
  const total = totals(calls)
  const lines = ['TOTAL', `${from} through ${to} | ${TIME_ZONE} | ${rawRow(calls, total.total)} | weighted total $${total.total.toFixed(6)}`, '', 'BY MODEL AND SIDE']
  for (const [name, rows] of groups(calls, call => `${family(call.model)} ${call.isSubagent ? 'subagent' : 'main'}`)) lines.push(`${name} | ${rawRow(rows, total.total)}`)
  lines.push('', 'BY TOKEN KIND')
  for (const [key, label] of [['input', 'input'], ['output', 'output'], ['cacheRead', 'cache read'], ['cacheWrite', 'cache write']] as const) {
    lines.push(`${label} | tokens ${total[key]} | share ${percent(calls.reduce((sum, call) => sum + cost(call)[key], 0), total.total)}`)
  }
  lines.push('', 'BY DAY')
  for (const [day, rows] of groups(calls, call => dayOf(call.at))) lines.push(`${day} | calls ${rows.length} | tokens ${rows.reduce((sum, call) => sum + context(call) + call.output, 0)} | share ${percent(totals(rows).total, total.total)}`)
  lines.push('', 'TOP SESSIONS')
  let cumulative = 0
  for (const [session, rows] of rankedSessions(calls).slice(0, top)) {
    const contexts = rows.filter(call => !call.isSubagent).map(context).sort((a, b) => a - b)
    const median = contexts.length ? (contexts[Math.floor((contexts.length - 1) / 2)] + contexts[Math.floor(contexts.length / 2)]) / 2 : 0
    const weighted = totals(rows).total
    cumulative += weighted
    lines.push(`${session} | calls ${rows.length} | main calls ${contexts.length} | median ctx ${median} | max ctx ${contexts.at(-1) ?? 0} | tokens ${rows.reduce((sum, call) => sum + context(call) + call.output, 0)} | share ${percent(weighted, total.total)} | cumulative ${percent(cumulative, total.total)}`)
  }
  lines.push('', 'OTHER MODELS (invocations)')
  const logs = jsonLines(logText).filter(row => typeof row.at === 'string' && inInterval(row.at, from, to))
  for (const part of ['delegate', 'provider', 'job']) {
    const counts = new Map<string, number>()
    for (const row of logs.filter(row => row.part === part)) {
      const name = part === 'job' ? row.provider : row.name
      if (typeof name === 'string') counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    lines.push(`${part}:`, ...[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => `${name}: ${count}`))
  }
  lines.push('internal model calls of codex and agy: unknown')
  return lines.join('\n')
}

// 2026-10-09: validate CLI options shared by measurement and extraction.
export function options(args: string[], allowed: string[]): Record<string, string> {
  const result: Record<string, string> = {}
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].replace(/^--/, '')
    if (!args[i].startsWith('--') || !allowed.includes(key) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Invalid option: ${args[i]}`)
    result[key] = args[i + 1]
  }
  for (const key of ['from', 'to']) {
    if (result[key] && (!/^\d{4}-\d{2}-\d{2}$/.test(result[key]) || !Number.isFinite(Date.parse(result[key])) || new Date(result[key]).toISOString().slice(0, 10) !== result[key])) throw new Error(`Invalid date: ${result[key]}`)
  }
  if ((result.from ?? FROM) > (result.to ?? TO)) throw new Error('FROM must not follow TO')
  if (result.top && !/^\d+$/.test(result.top)) throw new Error('TOP must be a nonnegative integer')
  return result
}

// 2026-10-09: walk transcript files whose local modification day reaches FROM.
export function transcriptFiles(dir: string, from: string): string[] {
  const { existsSync, readdirSync, statSync } = process.getBuiltinModule('node:fs')
  const { join } = process.getBuiltinModule('node:path')
  if (!existsSync(dir)) return []
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...transcriptFiles(path, from))
    else if (entry.isFile() && path.endsWith('.jsonl') && dayOf(statSync(path).mtime.toISOString()) >= from) files.push(path)
  }
  return files.sort()
}

// 2026-10-09: read, deduplicate, filter, and print the requested usage report.
function main() {
  const { existsSync, readFileSync } = process.getBuiltinModule('node:fs')
  const args = options(process.argv.slice(2), ['from', 'to', 'session', 'top', 'dir', 'log'])
  const from = args.from ?? FROM
  const to = args.to ?? TO
  const calls = dedupe(transcriptFiles(args.dir ?? PROJECTS_DIR, from).flatMap(path => parseCalls(readFileSync(path, 'utf8'), path.includes('/subagents/')))).filter(call => inInterval(call.at, from, to) && (!args.session || call.session === args.session))
  const log = args.log ?? LOG
  let logText = existsSync(log) ? readFileSync(log, 'utf8') : ''
  if (args.session) logText = jsonLines(logText).filter(row => (row.session ?? row.sessionId) === args.session).map(row => JSON.stringify(row)).join('\n')
  console.log(report(calls, logText, from, to, Number(args.top ?? TOP)))
}

if (typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function' && process.argv?.[1]) {
  const { resolve } = process.getBuiltinModule('node:path')
  const { fileURLToPath } = process.getBuiltinModule('node:url')
  if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
}
