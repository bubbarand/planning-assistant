// 2026-10-09: remove common credentials before clipping or publishing prompts.
export function redact(text: string): string {
  return text
    .replace(/sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|Bearer\s+[A-Za-z0-9._-]{20,}/g, '[REDACTED]')
    .replace(/((?:password|passwd|secret|token|api[_-]?key)["']?\s*[=:]\s*)\S+/gi, '$1[REDACTED]')
    .replace(/[A-Za-z0-9+/=_-]{32,}/g, value => /[A-Za-z]/.test(value) && /\d/.test(value) ? '[REDACTED]' : value)
}

// 2026-10-09: persisted records belong exclusively to the hook.
export type Job = {
  id: string; session: string; provider: string; prompt: string; folder: string; inputs: string[]
  state: 'running' | 'done' | 'failed' | 'kept'; startedAt: string; isRelayed: boolean; isReturned: boolean
  providerSession?: string; reason?: string; finishedAt?: string
  parent?: string; resumeSession?: string
}
// 2026-10-09: short apologies and refusals are failures, not answers.
export function isRefusal(text: string): boolean {
  const answer = text.trim()
  return answer.length < 400 && /^(I'm sorry|I am sorry|Sorry,|I can't|I cannot|I'm unable|I am unable|I won't)/i.test(answer.replace(/’/g, "'"))
}
// 2026-10-09: use precisely the extraction redactor's secret patterns.
export function hasSecret(text: string): boolean { return redact(text) !== text }
// 2026-10-09: secret filenames are blocked even when absent.
export function secretPath(path: string): boolean { return /\.env\b|credential|\.ssh\/|keychain|secret|token|\.pem$|\.key$|id_rsa/i.test(path) }
// 2026-10-09: collect bounded absolute and home paths from prompt text.
export function promptPaths(text: string): string[] {
  return [...text.matchAll(/(?:^|[\s"'`(])((?:~\/|\/)[^\s"'`]+)/g)].map(m => m[1].replace(/[.,;:)]+$/, '')).slice(0, 10)
}
// 2026-10-09: stable job names combine time and four base-36 random digits.
export function jobId(now = Date.now(), random = Math.random()): string { return now.toString(36) + Math.floor(random * 1679616).toString(36).padStart(4, '0') }
// 2026-10-09: outputs have dated directories under the configured root.
export function jobFolder(dir: string, id: string, date = new Date().toISOString().slice(0, 10)): string { return dir.replace(/\/$/, '') + '/' + date + '-' + id }
// 2026-10-09: provider instructions bound work and request an auditable report.
export function jobPrompt(provider: string, task: string, inputs: string[]): string {
  return [task, 'Work only in this folder. Write each output file here.' + (inputs.length ? ' Input files are in input/.' : ''), 'Do not send, edit, delete, submit or pay in any account or system. Notion read and write is permitted.', ...(provider === 'gemini' ? ['Run no shell command. Only read and edit files in this folder.'] : []), 'End with a short report: the files you made, and what you did not do.'].join('\n\n')
}
// 2026-10-09: job messages expose the working folder, recovery command, and parentage.
export function jobStarted(job: Job): string {
  return `Job ${job.id} started with ${job.provider}${job.parent ? ` (follow-up to ${job.parent})` : ''}. Folder: ${job.folder}. "/router job" shows the status. "/router keep" moves the task to Claude.`
}
// 2026-10-09: completion is context only and invites next short prompt to the same job.
export function jobDone(job: Job, changed: string[], answer: string): string {
  return `[agent-router] Job ${job.id}. The user asked: ${job.prompt}\n${job.provider} did the task in ${job.folder}.\nFiles: ${changed.join(', ') || 'none'}\nReport:\n${answer.slice(0, 2000)}${job.providerSession ? '\nYour next short prompt goes to this job. Start a prompt with "claude:" to give it to Claude.' : ''}`
}
// 2026-10-09: returned tasks explicitly prohibit another delegation and name parentage.
export function jobFailed(job: Job, reason: string, changed: string[]): string {
  return `[agent-router] Job ${job.id}${job.parent ? ` (follow-up to ${job.parent})` : ''} with ${job.provider} failed (${reason}). Folder: ${job.folder}. Changed files: ${changed.join(', ') || 'none'}. Do the task yourself. Read the changed files first; keep or replace them. Do not send this task to another model.`
}
// 2026-10-09: replies or short prompts qualify as job follow-ups.
const REPLY = /^\s*(\d+[.)]\s|(yes|yep|yup|yeah|no|nope|ok|okay|sure|do it|go ahead|let'?s|sounds good|approved?|correct|right|thanks)\b)/i
export function isFollowUp(text: string): boolean {
  return REPLY.test(text) || text.length < 300
}
