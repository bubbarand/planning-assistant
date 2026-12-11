import { expect, test } from 'claude-code/testing'
import { isRefusal, hasSecret, promptPaths, jobPrompt, jobId, jobFolder, isFollowUp, jobStarted, jobDone, jobFailed } from '../hooks/jobs.js'
import type { Job } from '../hooks/jobs.js'
declare const process: any

// 2026-10-09: refusal boundaries do not reject long substantive answers.
test('job refusal and secret checks', () => {
  for (const text of ["I'm sorry about that", 'I CAN’T do that', 'Sorry, no']) expect(isRefusal(text)).toBe(true)
  for (const text of ['Here is the answer', 'Sorry about the delay', "I can't " + 'a'.repeat(400)]) expect(isRefusal(text)).toBe(false)
  expect(hasSecret('token=abc')).toBe(true)
  expect(hasSecret('ordinary text')).toBe(false)
})
// 2026-10-09: paths and prompts preserve the bounded job contract.
test('job paths prompts ids and folders', () => {
  expect(promptPaths('read /a/b.,;:) and "~/file"')).toEqual(['/a/b', '~/file'])
  expect(promptPaths(Array.from({ length: 12 }, (_, i) => '/file' + i).join(' ')).length).toBe(10)
  for (const provider of ['gpt', 'gemini']) {
    expect(jobPrompt(provider, 'build', ['a'])).toContain('Input files are in input/.')
    expect(jobPrompt(provider, 'build', [])).toContain('Notion read and write is permitted.')
  }
  expect(jobPrompt('gemini', 'build', [])).toContain('Run no shell command. Only read and edit files in this folder.')
  expect(/^[a-z0-9]+$/.test(jobId())).toBe(true)
  expect(jobFolder('/home/routed', 'abc', '2026-10-09')).toBe('/home/routed/2026-10-09-abc')
})
// 2026-10-09: follow-up classification recognizes short prompts and conversational replies.
test('isFollowUp checks', () => {
  expect(isFollowUp('fix the bug')).toBe(true)
  expect(isFollowUp('1. do this next')).toBe(true)
  expect(isFollowUp('yes, and ' + 'x'.repeat(350))).toBe(true)
  expect(isFollowUp('yup, also update the README ' + 'x'.repeat(300))).toBe(true)
  expect(isFollowUp('x'.repeat(300))).toBe(false)
  expect(isFollowUp('create a new full application with multiple modules and tests ' + 'x'.repeat(250))).toBe(false)
})
// 2026-10-09: job messages include parent context and completion instructions.
test('job completion suffix and follow-up formatting', () => {
  const parentJob: Job = { id: 'p1', session: 's1', provider: 'gpt', prompt: 'initial build', folder: '/work', inputs: [], state: 'done', startedAt: '2026-10-09T00:00:00Z', isRelayed: true, isReturned: false, providerSession: 'sess-1' }
  const followJob: Job = { id: 'c1', parent: 'p1', resumeSession: 'sess-1', session: 's1', provider: 'gpt', prompt: 'fix typo', folder: '/work', inputs: [], state: 'running', startedAt: '2026-10-09T00:01:00Z', isRelayed: false, isReturned: false }
  expect(jobStarted(followJob)).toContain('(follow-up to p1)')
  expect(jobDone(parentJob, ['out.txt'], 'all done')).toContain('Your next short prompt goes to this job. Start a prompt with "claude:" to give it to Claude.')
  expect(jobDone(followJob, [], 'all done')).not.toContain('Your next short prompt')
  expect(jobFailed(followJob, 'timeout', ['mod.txt'])).toContain('(follow-up to p1)')
  expect(jobFailed(followJob, 'timeout', ['mod.txt'])).toContain('mod.txt')
  expect(jobFailed(followJob, 'timeout', ['mod.txt'])).toContain('/work')
})
// 2026-10-09: run through Node separately because the plugin test VM has no process API.
export const launcherTestScript = "const mode = process.argv[1]; (async () => {\n    const expect = value => ({ toBe: wanted => { if (value !== wanted) throw new Error(JSON.stringify({value,wanted})) }, toContain: wanted => { if (!value.includes(wanted)) throw new Error('missing '+wanted) }, notToContain: unwanted => { if (value.includes(unwanted)) throw new Error('unexpected '+unwanted) } }); const fs = process.getBuiltinModule('fs'), cp = process.getBuiltinModule('child_process'), path = process.getBuiltinModule('path')\n    const root = fs.mkdtempSync(path.join(process.cwd(), '.job-test-'))\n    try {\n      fs.mkdirSync(root + '/work')\n      fs.mkdirSync(root + '/bin')\n      const body = `#!/usr/bin/env node\\nconst fs=require('fs');\\nfs.writeFileSync('${root}/call-' + require('path').basename(process.argv[1]) + '.json', JSON.stringify({argv: process.argv.slice(2), cwd: process.cwd()}));\\n${mode === 'slow' ? 'setTimeout(run,3000)' : 'run()'}\\nfunction run(){\\n${mode === 'exit' ? 'process.exit(1)' : ''}\\nfs.writeFileSync('made.txt','done');\\nconst answer=${JSON.stringify(mode === 'empty' ? '' : mode === 'jetski' ? 'jetski: no output produced' : 'completed')};\\nif(process.argv.includes('-o')){fs.writeFileSync(process.argv[process.argv.indexOf('-o')+1],answer);console.log(JSON.stringify({type:'thread.started',thread_id:'session-123'}));console.log(JSON.stringify({type:'turn.completed',usage:{total:1}}))}else console.log(JSON.stringify({status:'SUCCESS',conversation_id:'session-123',response:answer,usage:{total:1}}))\\n}`\n      for (const binary of ['codex', 'agy']) fs.writeFileSync(root + '/bin/' + binary, body, { mode: 0o755 })\n      const isResume = mode && mode.startsWith('resume-')\n      const isGemini = mode === 'gemini' || mode === 'resume-gemini'\n      fs.writeFileSync(root + '/id.json', JSON.stringify({ id: 'id', provider: isGemini ? 'gemini' : 'gpt', prompt: 'build', folder: root + '/work', inputs: [], startedAt: new Date().toISOString(), ...(isResume ? { resumeSession: 'session-prev' } : {}) }))\n      const start = Date.now()\n      const launched = cp.spawnSync('node', [process.cwd() + '/scripts/run-job', root + '/id.json'], { env: { ...process.env, PATH: root + '/bin:' + process.env.PATH, AGENT_ROUTER_LOG: root + '/log' }, encoding: 'utf8' })\n      expect(launched.status).toBe(0)\n      expect(Date.now() - start < 2000).toBe(true)\n      for (let i = 0; i < 120 && !fs.existsSync(root + '/id.result.json'); i++) await new Promise(resolve => setTimeout(resolve, 50))\n      const result = JSON.parse(fs.readFileSync(root + '/id.result.json', 'utf8'))\n      expect(result.ok).toBe(!['exit', 'empty', 'jetski'].includes(mode))\n      if (result.ok) {\n        expect(result.providerSession).toBe('session-123')\n        expect(result.answer).toBe('completed')\n        expect(result.changed).toContain('made.txt')\n      }\n      if (isResume) {\n        const binName = isGemini ? 'agy' : 'codex'\n        const call = JSON.parse(fs.readFileSync(root + '/call-' + binName + '.json', 'utf8'))\n        expect(call.cwd).toBe(root + '/work')\n        if (isGemini) {\n          expect(call.argv).toContain('--conversation')\n          expect(call.argv).toContain('session-prev')\n          expect(call.argv).toContain('--mode')\n          expect(call.argv).toContain('accept-edits')\n          expect(call.argv).toContain('-p')\n        } else {\n          expect(call.argv).toContain('exec')\n          expect(call.argv).toContain('resume')\n          expect(call.argv).toContain('session-prev')\n          expect(call.argv).toContain('--skip-git-repo-check')\n          expect(call.argv).toContain('-o')\n          expect(call.argv.some(a => a.includes('sandbox_mode=\"workspace-write\"'))).toBe(true)\n          expect(call.argv).notToContain('-s')\n          expect(call.argv).notToContain('-C')\n        }\n      }\n      expect(JSON.parse(fs.readFileSync(root + '/log', 'utf8').trim()).part).toBe('job')\n    } finally { fs.rmSync(root, { recursive: true, force: true }) }\n})().catch(e => { console.error(e); process.exitCode = 1 })"
