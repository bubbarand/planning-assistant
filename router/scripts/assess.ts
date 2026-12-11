declare const process: any

// 2026-10-08: summarize decision metrics across 5 sections.
export function summarize(text: string): string {
  const lines: any[] = []
  for (const raw of text.split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    try {
      lines.push(JSON.parse(trimmed))
    } catch {}
  }

  // Section 1: ROUTES
  const routerLines = lines.filter(l => l.part === 'router')
  const routes: Record<string, number> = {}
  const bys: Record<string, number> = {}
  for (const l of routerLines) {
    if (l.route) routes[l.route] = (routes[l.route] ?? 0) + 1
    if (l.by) bys[l.by] = (bys[l.by] ?? 0) + 1
  }
  const markCount = lines.filter(l => l.part === 'mark').length
  // 2026-10-08: report classifier latency using only router readings.
  const classifierMs = routerLines.map(l => l.ms).filter(ms => typeof ms === 'number').sort((a, b) => a - b)
  const middle = Math.floor(classifierMs.length / 2)
  const median = classifierMs.length ? (classifierMs[Math.floor((classifierMs.length - 1) / 2)] + classifierMs[middle]) / 2 : 'no readings yet'
  const routesSection = [
    'ROUTES',
    `total: ${routerLines.length}`,
    ...Object.keys(routes).sort().map(r => `${r}: ${routes[r]}`),
    ...Object.keys(bys).sort().map(b => `by ${b}: ${bys[b]}`),
    `marked wrong: ${markCount}`,
    `classifier ms (median): ${median}`,
  ]

  // Section 2: FAILURES
  const routerModelReasons: Record<string, number> = {}
  let emptyAnswerCount = 0
  for (const l of routerLines) {
    if (typeof l.reason === 'string') {
      if (l.reason.startsWith('router model')) {
        routerModelReasons[l.reason] = (routerModelReasons[l.reason] ?? 0) + 1
      }
      if (l.reason.endsWith('gave an empty answer')) {
        emptyAnswerCount++
      }
    }
  }
  const providerErrors = lines.filter(l => l.part === 'provider' && l.exitCode !== 0).length
  const noUsableReview = lines.filter(l => l.part === 'checker' && l.verdict === 'no usable review').length
  const failuresSection = [
    'FAILURES',
    ...Object.keys(routerModelReasons).sort().map(r => `${r}: ${routerModelReasons[r]}`),
    `gave an empty answer: ${emptyAnswerCount}`,
    `provider non-zero exit: ${providerErrors}`,
    `no usable review: ${noUsableReview}`,
  ]

  // Section 3: FLAGS
  const checkerLines = lines.filter(l => l.part === 'checker')
  const verdicts: Record<string, number> = {}
  let sumHigh = 0
  let sumLow = 0
  let sumIssues = 0
  let changed = 0
  let unchanged = 0
  for (const l of checkerLines) {
    if (l.verdict) verdicts[l.verdict] = (verdicts[l.verdict] ?? 0) + 1
    if (typeof l.high === 'number') sumHigh += l.high
    if (typeof l.low === 'number') sumLow += l.low
    if (typeof l.issues === 'number') sumIssues += l.issues
    if (l.outcome === 'changed') changed++
    if (l.outcome === 'unchanged') unchanged++
  }
  const flagsSection = [
    'FLAGS',
    ...Object.keys(verdicts).sort().map(v => `${v}: ${verdicts[v]}`),
    `high: ${sumHigh}`,
    `low: ${sumLow}`,
    `unmarked (before 2026-10-08): ${sumIssues}`,
    `changed: ${changed}, unchanged: ${unchanged}`,
  ]

  // Section 4: DELEGATION
  const turnLines = lines.filter(l => l.part === 'turn')
  let sumCodex = 0
  let sumAgy = 0
  let turnsWithDelegation = 0
  const agentModels: Record<string, number> = {}
  for (const l of turnLines) {
    const codex = typeof l.codex === 'number' ? l.codex : 0
    const agy = typeof l.agy === 'number' ? l.agy : 0
    sumCodex += codex
    sumAgy += agy
    if (codex > 0 || agy > 0) turnsWithDelegation++
    if (Array.isArray(l.agents)) {
      for (const m of l.agents) {
        if (typeof m === 'string') {
          agentModels[m] = (agentModels[m] ?? 0) + 1
        }
      }
    }
  }
  const delegationSection = [
    'DELEGATION',
    `turns: ${turnLines.length}`,
    `codex: ${sumCodex}`,
    `agy: ${sumAgy}`,
    `turns with delegation: ${turnsWithDelegation}`,
    ...Object.keys(agentModels).sort().map(m => `Agent calls on ${m}: ${agentModels[m]}`),
  ]

  // Section 5: PERCENT USED
  const days: Record<string, Record<string, number>> = {}
  let hasLimits = false
  for (const l of lines) {
    if (l.limits && typeof l.limits === 'object' && typeof l.at === 'string' && l.at.length >= 10) {
      const day = l.at.slice(0, 10)
      for (const [window, val] of Object.entries(l.limits)) {
        if (typeof val === 'number') {
          hasLimits = true
          if (!days[day]) days[day] = {}
          days[day][window] = Math.max(days[day][window] ?? 0, val)
        }
      }
    }
  }
  const percentUsedLines = ['PERCENT USED']
  if (!hasLimits) {
    percentUsedLines.push('no readings yet')
  } else {
    for (const day of Object.keys(days).sort()) {
      const windows = Object.keys(days[day]).sort()
      const parts = windows.map(w => `${w} ${days[day][w]}`)
      percentUsedLines.push(`${day}  ${parts.join('  ')}`)
    }
  }

  return [
    ...routesSection,
    '',
    ...failuresSection,
    '',
    ...flagsSection,
    '',
    ...delegationSection,
    '',
    ...percentUsedLines,
  ].join('\n')
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('assess.ts')) {
  console.log(summarize(process.getBuiltinModule('node:fs').readFileSync(new URL('../decisions.jsonl', import.meta.url), 'utf8')))
}
