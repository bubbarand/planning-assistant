export const MIN_REVIEW_CHARS = 200

// Isaac (2026-10-02): review only final deliverables. Progress updates and answers that end
// by asking him something are skipped; reviewing them cost Claude turns and added nothing.
const PROGRESS = /\b(is|are) still (running|drafting|working)\b|\bwhen (it|the \w+) (finishes|is done)\b|\bI will send you\b/i

// Rewritten 2026-10-05. The old reviewer ("list the concrete errors or gaps, at most 5 bullets")
// flagged 13 of 21 answers, mostly with "does not establish…" points on side details and with
// steps the answer had already reported as blocked. The revisions got longer and more hedged, and
// some dropped facts from the first answer. The reviewer is now a gate with three issue kinds,
// and the revision starts from the first answer.
const SMALL_ANSWER_CHARS = 1200

export function maxIssues(answer: string) {
  return answer.length < SMALL_ANSWER_CHARS ? 1 : 3
}

// 2026-10-08: provide reply context and require issues to be marked HIGH or LOW severity.
export function reviewPrompt(prompt: string, answer: string, previousAnswerTail = '') {
  const max = maxIssues(answer)
  return (
    "You are a gate on another AI assistant's answer, not its editor. You see only the final text, not the tools it ran, " +
    'the files it read, or the earlier conversation.\n\n' +
    `The user asked:\n<request>\n${prompt}\n</request>\n\n` +
    (previousAnswerTail
      ? `The request is a reply. The end of the assistant's previous answer, for context only (do not review it):\n<previous_answer>\n${previousAnswerTail}\n</previous_answer>\n\n`
      : '') +
    `The answer:\n<answer>\n${answer}\n</answer>\n\n` +
    'Flag an issue only if the fix would change what the user does, decides, or believes. There are three kinds:\n' +
    'GOAL: a part of the request is not done or not answered and the answer does not say so, or the answer goes against ' +
    'a specific thing the user asked for (a time, a number, a name, a format, a scope).\n' +
    'ERROR: a fact, a calculation, or a piece of logic is wrong, or two parts of the answer contradict each other.\n' +
    'RIGOR: the main conclusion or recommendation is given as certain, the evidence in the answer does not support it, ' +
    'and the user could act on it wrongly.\n\n' +
    'Do not flag:\n' +
    '- Wording, tone, format, length, or a misquote that changes nothing.\n' +
    '- A step that is not done when the answer says so plainly and gives the reason (a login, an approval it asks the ' +
    'user for, a wait). To ask the user before a risky or outward-facing action is correct.\n' +
    '- What the assistant says it did, read, or saw. Take that as true; you cannot see it.\n' +
    '- A claim the answer already marks as a guess, an assumption, or not verified.\n' +
    '- Side details, and extras that would be nice to have.\n' +
    '- Context you cannot see. If the request reads like a reply ("yes", "do it", "fill them"), flag only an answer ' +
    'that goes against its words.\n\n' +
    'Work in this order and keep it short:\n' +
    'PARTS: one line for each thing the request asks for, marked DONE, SAID NOT DONE (the answer says so and why), or MISSING.\n' +
    'CHECKS: do again each sum, time, and count that the user will act on. Name each one that is wrong, each place where ' +
    'two parts of the answer disagree, and each factual error you are sure of.\n' +
    `VERDICT: a line with only PASS, or at most ${max} issue${max === 1 ? '' : 's'}, most important first, one line each:\n` +
    '[GOAL] or [ERROR] or [RIGOR], then [HIGH] or [LOW], then what is wrong with the exact words or numbers from the answer, then " -> ", ' +
    'then what the corrected answer must say or do.\n' +
    'Mark each issue [HIGH] or [LOW]. HIGH means the user would act wrongly: a wrong time, amount, fact or name, a part of the request not done and not reported, or an action the user rejected. All other issues are LOW.\n' +
    'If you are not sure that an issue is real, do not list it.'
  )
}

// Only tagged lines count, capped by answer size. A reviewer failure or loose commentary gives
// no issues, so it never starts a revision.
export function parseIssues(feedback: string, max: number) {
  return feedback
    .split('\n')
    .map(l => l.replace(/^[\s\-*\d.)]+/, '').trim())
    .filter(l => /^\[(GOAL|ERROR|RIGOR)\]/.test(l))
    .slice(0, max)
}

export function revisionPrompt(reviewer: string, issues: string[]) {
  return (
    `Reviewer (${reviewer}) feedback on your last answer:\n${issues.join('\n')}\n\n` +
    'Judge each point: fix it if it is right, ignore it if it is wrong. If a fix needs new work (a check, an edit, a ' +
    'recalculation), do that work first. Then reply with the complete final answer to the user\'s last request. ' +
    'The user does not see this review and reads only this reply, so:\n' +
    '- Start from your last answer and change only the parts that the fixes touch.\n' +
    '- Keep every fact, number, link, file path, caveat, and next step from your last answer that is still true. Keep ' +
    'its order and headings.\n' +
    '- Do not add hedges, apologies, or new sections that the fixes do not need. Do not mention the reviewer or the review.\n' +
    'If no point is right, reply with your last answer unchanged. ' +
    'If the fix is self-contained work another model does better, dispatch it per the model-router skill.'
  )
}

// 2026-10-08: true when the line starts with a kind tag and then [HIGH].
export function isHigh(issue: string) {
  return /^\[(GOAL|ERROR|RIGOR)\]\s*\[HIGH\]/.test(issue)
}

// 2026-10-08: answers ending in a question only skip review when under 600 characters.
const OFFER_SKIP_MAX_CHARS = 600

export function skipReview(answer: string) {
  const lastLine = answer.trim().split('\n').filter(l => l.trim()).pop() ?? ''
  return (lastLine.trim().endsWith('?') && answer.length < OFFER_SKIP_MAX_CHARS) || PROGRESS.test(answer)
}

// 2026-10-20 (Isaac): numbered items must run 1, 2, 3 ... through the whole answer. Restarting at 1
// under a new heading makes "item 2" ambiguous. Code check, no reviewer call. It counts as HIGH so it revises.
export function numberingIssue(answer: string) {
  let sawHeading = false
  let restarts = 0
  let items = 0
  let inFence = false
  for (const line of answer.split('\n')) {
    if (/^\s*```/.test(line)) inFence = !inFence
    if (inFence) continue
    if (/^#{1,6}\s/.test(line)) sawHeading = true
    const m = /^(\d+)[.)]\s/.exec(line)
    if (!m) continue
    items++
    if (m[1] === '1' && items > 1 && sawHeading) restarts++
    if (m[1] === '1') sawHeading = false
  }
  return restarts > 0
    ? '[ERROR] [HIGH] Numbered items restart at 1 after a heading. -> Number every item in one run (1, 2, 3, ...) through the whole answer, whatever the headings.'
    : ''
}
