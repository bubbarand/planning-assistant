import { parseCalls, dedupe, cost, dayOf, FROM, TO, TOP, PROJECTS_DIR, context, inInterval, jsonLines, options, percent, rankedSessions, transcriptFiles } from './measure.ts'
import type { Call } from './measure.ts'

declare const process: any

// 2026-10-09: share credential detection with routed jobs.
import { redact } from '../hooks/jobs.ts'
export { redact } from '../hooks/jobs.ts'

// 2026-10-09: expose only the permitted tool category and argument label.
export function toolLabel(name: string, input: any): string {
  if (name === 'Bash') return `Bash:${String(input?.command ?? '').trim().split(/\s+/)[0].replace(/^["']|["']$/g, '').replace(/\/+$/, '').split('/').at(-1) ?? ''}`
  if (name === 'Skill') return `Skill:${input?.skill ?? ''}`
  if (name === 'Agent') return `Agent:${input?.subagent_type ?? ''}/${input?.model ?? ''}`
  if (name.startsWith('mcp__')) return name.split('__').slice(0, 2).join('__')
  if (['Read', 'Write', 'Edit'].includes(name)) {
    const base = String(input?.file_path ?? '').replace(/\/+$/, '').split('/').at(-1) ?? ''
    const dot = base.lastIndexOf('.')
    return `${name}:${dot > 0 && base !== '..' ? base.slice(dot + 1) : ''}`
  }
  return name
}

// 2026-10-09: recognize typed main prompts while excluding tool results and metadata.
function promptOf(row: any): string | undefined {
  if (row.type !== 'user' || row.isSidechain !== false || row.isMeta === true || 'toolUseResult' in row) return undefined
  const content = row.message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return undefined
  const texts = content.filter(block => block?.type === 'text' && typeof block.text === 'string')
  return texts.length ? texts.map(block => block.text).join('\n') : undefined
}

// 2026-10-09: build safe turn summaries without emitting assistant text or tool results.
export function extractSession(session: string, calls: Call[], mainText: string, total: number): string {
  const rows = jsonLines(mainText)
  const starts: { index: number, at: number, prompt: string }[] = []
  for (let index = 0; index < rows.length; index++) {
    const prompt = promptOf(rows[index])
    if (prompt !== undefined) starts.push({ index, at: Date.parse(rows[index].timestamp), prompt })
  }
  const weighted = calls.reduce((sum, call) => sum + cost(call).total, 0)
  const first = [...calls].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0]
  const lines = [`SESSION ${session} | day ${first ? dayOf(first.at) : ''} | calls ${calls.length} | share of week ${percent(weighted, total)}`]
  const assigned = new Set<string>()
  for (let i = 0; i < starts.length; i++) {
    const turn = starts[i]
    const next = starts[i + 1]
    const turnRows = rows.slice(turn.index, next?.index ?? rows.length)
    const ids = new Set(turnRows.filter(row => row.type === 'assistant').map(row => row.message?.id))
    const main = calls.filter(call => !call.isSubagent && ids.has(call.id) && !assigned.has(call.id)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    for (const call of main) assigned.add(call.id)
    const sub = calls.filter(call => call.isSubagent && Date.parse(call.at) >= turn.at && Date.parse(call.at) < (next?.at ?? Infinity))
    const counts = new Map<string, number>()
    const seen = new Set<string>()
    for (const row of turnRows) {
      if (row.type !== 'assistant' || !main.some(call => call.id === row.message?.id) || !Array.isArray(row.message?.content)) continue
      for (const block of row.message.content) {
        if (block?.type !== 'tool_use') continue
        const key = block.id ?? `${row.message.id}:${JSON.stringify(block)}`
        if (seen.has(key)) continue
        seen.add(key)
        const label = redact(toolLabel(block.name, block.input)).replace(/[\r\n]/g, ' ')
        counts.set(label, (counts.get(label) ?? 0) + 1)
        if (block.name === 'Bash') {
          for (const word of ['ask-gpt', 'ask-gemini', 'codex', 'agy']) {
            if (new RegExp(`(^|[^A-Za-z0-9_-])${word}($|[^A-Za-z0-9_-])`).test(String(block.input?.command ?? ''))) {
              const delegate = `delegate:${word}`
              counts.set(delegate, (counts.get(delegate) ?? 0) + 1)
            }
          }
        }
      }
    }
    lines.push('', `T${i + 1} | calls ${main.length} | sub ${sub.length} | share ${percent([...main, ...sub].reduce((sum, call) => sum + cost(call).total, 0), weighted)} | ctx ${main.length ? context(main[main.length - 1]) : 0}`,
      `prompt: ${redact(turn.prompt).replace(/[\r\n]+/g, ' ').slice(0, 240)}`,
      `tools: ${[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => `${name}x${count}`).join(', ')}`)
  }
  return lines.join('\n') + '\n'
}

// 2026-10-09: extract the highest-cost sessions using the measurement ranking.
function main() {
  const { mkdirSync, readFileSync, writeFileSync } = process.getBuiltinModule('node:fs')
  const { basename, join, resolve } = process.getBuiltinModule('node:path')
  const args = options(process.argv.slice(2), ['from', 'to', 'top', 'out'])
  const from = args.from ?? FROM
  const to = args.to ?? TO
  const files = transcriptFiles(PROJECTS_DIR, from).map(path => ({ path, text: readFileSync(path, 'utf8'), sub: path.includes('/subagents/') }))
  const calls = dedupe(files.flatMap(file => parseCalls(file.text, file.sub))).filter(call => inInterval(call.at, from, to))
  const total = calls.reduce((sum, call) => sum + cost(call).total, 0)
  const out = resolve(args.out ?? './extract')
  mkdirSync(out, { recursive: true })
  let rank = 0
  for (const [session, sessionCalls] of rankedSessions(calls).slice(0, Number(args.top ?? TOP))) {
    const mainFiles = files.filter(file => !file.sub && (basename(file.path) === `${session}.jsonl` || jsonLines(file.text).some(row => row.sessionId === session)))
    const text = mainFiles.map(file => jsonLines(file.text).filter(row => row.sessionId === session || (!row.sessionId && basename(file.path) === `${session}.jsonl`)).map(row => JSON.stringify(row)).join('\n')).join('\n')
    const path = join(out, `${++rank}-${session.slice(0, 8).replace(/[^A-Za-z0-9_-]/g, '_')}.txt`)
    writeFileSync(path, extractSession(session, sessionCalls, text, total))
    console.log(path)
  }
}

if (typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function' && process.argv?.[1]) {
  const { resolve } = process.getBuiltinModule('node:path')
  const { fileURLToPath } = process.getBuiltinModule('node:url')
  if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
}
