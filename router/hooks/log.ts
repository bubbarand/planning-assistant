// 2026-10-09: resolve the module root only from a file URL directly inside hooks.
export function rootFrom(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'file:' && !parsed.hostname && !parsed.search && !parsed.hash) {
      const path = decodeURIComponent(parsed.pathname)
      const match = path.match(/^(.*)\/hooks\/[^/]+$/)
      if (match) return match[1]
    }
  } catch {}
  return '~/.claude/mods/agent-router'
}

// 2026-10-09: copied modules write decisions beside their own hooks directory.
export const ROOT = rootFrom(import.meta.url)
export const LOG_FILE = ROOT + '/decisions.jsonl'

// 2026-10-08: map rate-limit windows to kind -> percentUsed.
export function usedPercent(rateLimits: readonly { kind: string; percentUsed: number }[] = []) {
  const result: Record<string, number> = {}
  for (const l of rateLimits ?? []) {
    result[l.kind] = l.percentUsed
  }
  return result
}

// 2026-10-08: find the last router line for a session in jsonl text.
export function lastRouterLine(text: string, session: string) {
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed?.part === 'router' && parsed?.session === session) {
        return parsed
      }
    } catch {}
  }
  return undefined
}
