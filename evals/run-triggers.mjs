#!/usr/bin/env node
// Skill trigger eval: runs each prompt headlessly and records which skill fired first.
// Usage: node evals/run-triggers.mjs [--tool claude|pi|all] [--runs N] [--filter text] [--jobs N] [--check]
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const TIMEOUT_MS = 120_000

const args = process.argv.slice(2)
const fail = (message) => { console.error(message); process.exit(2) }
const opt = (name, fallback) => {
    const i = args.indexOf(`--${name}`)
    if (i === -1) return fallback
    if (i + 1 >= args.length || args[i + 1].startsWith('--')) fail(`--${name} needs a value`)
    return args[i + 1]
}
const config = JSON.parse(readFileSync(join(here, 'triggers.json'), 'utf8'))
const runs = Number(opt('runs', config.runs))
const jobs = Number(opt('jobs', 4))
const filter = opt('filter', '')
const toolArg = opt('tool', 'all')
const tools = toolArg === 'all' ? ['claude', 'pi'] : [toolArg]
if (!Number.isInteger(runs) || runs < 1) fail('--runs must be an integer >= 1')
if (!Number.isInteger(jobs) || jobs < 1) fail('--jobs must be an integer >= 1')

const skillNames = new Set(
    // every directory under skills/ that has a SKILL.md
    readdirSync(join(here, '..', 'skills'), { withFileTypes: true })
        .filter((e) => e.isDirectory() && existsSync(join(here, '..', 'skills', e.name, 'SKILL.md')))
        .map((e) => e.name),
)

// Each adapter returns the argv for one headless run and extracts the first skill from stdout.
const adapters = {
    claude: {
        argv: (prompt) => ['claude', ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--allowedTools', 'Skill', '--max-turns', '2']],
        firstSkill(stdout) {
            for (const event of jsonLines(stdout)) {
                if (event.type !== 'assistant') continue
                for (const block of event.message?.content ?? []) {
                    if (block.type === 'tool_use' && block.name === 'Skill') return block.input?.skill ?? null
                }
            }
            return null
        },
    },
    pi: {
        // Pi has no skill tool: the model loads a skill by reading its SKILL.md.
        argv: (prompt) => ['pi', ['-p', '--mode', 'json', '--no-session', '--tools', 'read', prompt]],
        firstSkill(stdout) {
            for (const event of jsonLines(stdout)) {
                if (event.type !== 'tool_execution_start' || event.toolName !== 'read') continue
                const match = /[\\/]skills[\\/]([^\\/]+)[\\/]SKILL\.md$/.exec(event.args?.path ?? '')
                if (match) return match[1]
            }
            return null
        },
    },
}

function* jsonLines(text) {
    for (const line of text.split('\n')) {
        if (!line.startsWith('{')) continue
        try { yield JSON.parse(line) } catch { /* partial or non-JSON line */ }
    }
}

function runOnce(tool, prompt) {
    const { argv, firstSkill } = adapters[tool]
    const [cmd, cmdArgs] = argv(prompt)
    // Empty cwd: nothing real can be edited, and Pi will not load project-local packages.
    const cwd = mkdtempSync(join(tmpdir(), 'skill-eval-'))
    return new Promise((resolve) => {
        let settled = false
        let timedOut = false
        let stdout = ''
        let stderr = ''
        const done = (error) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            live.delete(killGroup)
            rmSync(cwd, { recursive: true, force: true })
            resolve(error ? { error } : { skill: firstSkill(stdout) })
        }
        // detached: own process group, so a kill also reaches grandchildren holding the pipe open.
        const child = spawn(cmd, cmdArgs, { cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
        const killGroup = () => {
            try { process.platform === 'win32' ? child.kill('SIGKILL') : process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ }
        }
        live.add(killGroup)
        const timer = setTimeout(() => { timedOut = true; killGroup() }, TIMEOUT_MS)
        child.stdout.setEncoding('utf8')
        child.stderr.setEncoding('utf8')
        child.stdout.on('data', (chunk) => { stdout += chunk })
        child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-300) })
        child.on('error', (e) => done(e.message))
        child.on('close', (code, signal) => {
            // A run that died or timed out proves nothing, so it must not count as "no skill fired".
            if (timedOut) return done('timeout')
            if (code !== 0 && firstSkill(stdout) === null) {
                return done(`exit ${code ?? signal}${stderr ? `: ${stderr.trim().split('\n').pop()}` : ''}`)
            }
            done(null)
        })
    })
}

// Kill any in-flight runs on Ctrl-C so no headless agents or temp dirs are left behind.
const live = new Set()
for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => { live.forEach((kill) => kill()); process.exit(130) })
}

async function pool(items, limit, fn) {
    const results = new Array(items.length)
    let next = 0
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const i = next++
            results[i] = await fn(items[i])
        }
    }))
    return results
}

// Validate the case file against the skills actually present.
const cases = config.cases.filter((c) => c.prompt.toLowerCase().includes(filter.toLowerCase()))
const unknownTools = tools.filter((t) => !adapters[t])
if (unknownTools.length) fail(`unknown --tool: ${unknownTools.join(', ')} (use claude, pi or all)`)
if (cases.length === 0) fail(`no cases match --filter "${filter}"`)
const problems = config.cases
    .filter((c) => c.expect !== null && !skillNames.has(c.expect))
    .map((c) => `unknown skill "${c.expect}" in case: ${c.prompt}`)
if (problems.length) {
    console.error(problems.join('\n'))
    process.exit(2)
}
if (args.includes('--check')) {
    console.log(`${config.cases.length} cases valid; ${skillNames.size} skills present`)
    process.exit(0)
}

let failed = false
for (const tool of tools) {
    const jobsList = cases.flatMap((c, caseIndex) => Array.from({ length: runs }, () => ({ c, caseIndex })))
    const started = Date.now()
    const secs = (ms) => `${Math.round(ms / 1000)}s`
    let finished = 0
    console.error(`[${tool}] starting ${jobsList.length} runs (${cases.length} cases x ${runs}, ${jobs} at a time, ${TIMEOUT_MS / 1000}s timeout each)`)
    const outcomes = await pool(jobsList, jobs, async ({ c }) => {
        const runStart = Date.now()
        const outcome = await runOnce(tool, c.prompt)
        finished++
        const elapsed = Date.now() - started
        const eta = secs((elapsed / finished) * (jobsList.length - finished))
        const result = outcome.error ? `ERROR ${outcome.error}` : `fired ${outcome.skill ?? 'none'}`
        const verdict = outcome.error ? '' : ((outcome.skill ?? null) === (c.expect ?? null) ? ' ok' : ' MISS')
        console.error(`[${tool}] ${finished}/${jobsList.length} ${secs(Date.now() - runStart)} ${result}${verdict} | want ${c.expect ?? 'none'} | ${c.prompt.slice(0, 50)} | eta ~${eta}`)
        return outcome
    })
    console.error(`[${tool}] done in ${secs(Date.now() - started)}`)

    console.log(`\n== ${tool} (${runs} run${runs === 1 ? '' : 's'} per case, pass at >= ${Math.round(config.threshold * 100)}%) ==`)
    let passed = 0
    cases.forEach((c, caseIndex) => {
        const mine = outcomes.filter((_, i) => jobsList[i].caseIndex === caseIndex)
        const want = c.expect ?? null
        const hits = mine.filter((o) => !o.error && (o.skill ?? null) === want).length
        const errors = mine.filter((o) => o.error).length
        const got = [...new Set(mine.map((o) => o.error ? `ERROR(${o.error})` : (o.skill ?? 'none')))].join(',')
        const ok = hits / runs >= config.threshold
        if (ok) passed++; else failed = true
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${hits}/${runs} want=${want ?? 'none'} got=${got}${errors ? ` [${errors} errored]` : ''}  ${c.prompt.slice(0, 60)}`)
    })
    console.log(`${passed}/${cases.length} cases passed`)
}
process.exit(failed ? 1 : 0)
