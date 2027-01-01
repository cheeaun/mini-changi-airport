// Run selected offline checks in parallel.
import { spawn } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { browserTests, nodeTests } from './test-manifest.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const nodeById = new Map(nodeTests.map((test) => [test.id, test]))
const browserById = new Map(browserTests.map((test) => [test.id, test]))
const allIds = [...nodeTests, ...browserTests].map((test) => test.id)

function usage() {
  console.log(
    'Usage: node scripts/test-runner.js [--jobs=N] [--verbose] [test ...]',
  )
  console.log('Tests: ' + allIds.join(', '))
}

function parseArgs(argv) {
  let jobs = Math.max(1, Math.min(4, availableParallelism() - 1))
  let verbose = false
  const ids = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--verbose' || arg === '-v') verbose = true
    else if (arg === '--help' || arg === '-h') {
      usage()
      process.exit(0)
    } else if (arg.startsWith('--jobs=')) {
      jobs = Number(arg.slice('--jobs='.length))
    } else if (arg === '--jobs') {
      jobs = Number(argv[++i])
    } else if (arg.startsWith('-')) throw Error('Unknown option: ' + arg)
    else ids.push(...arg.split(','))
  }
  if (!Number.isInteger(jobs) || jobs < 1)
    throw Error('Jobs must be a positive whole number')
  const unknown = ids.filter((id) => !nodeById.has(id) && !browserById.has(id))
  if (unknown.length)
    throw Error(
      'Unknown test: ' + unknown.join(', ') + '. Choose: ' + allIds.join(', '),
    )
  return {
    jobs,
    verbose,
    ids: ids.length ? [...new Set(ids)] : allIds,
  }
}

function startProcess(id, label, command, args, env) {
  return new Promise((resolve) => {
    const start = performance.now()
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', (error) => {
      resolve({
        id,
        label,
        ok: false,
        output,
        error,
        ms: performance.now() - start,
      })
    })
    child.on('close', (code, signal) => {
      resolve({
        id,
        label,
        ok: code === 0,
        output,
        code,
        signal,
        ms: performance.now() - start,
      })
    })
  })
}

const { jobs, verbose, ids } = parseArgs(process.argv.slice(2))
const browserIds = ids.filter((id) => browserById.has(id))
const tasks = []
if (browserIds.length)
  tasks.push({
    id: browserIds.join(','),
    label: 'browser: ' + browserIds.join(', '),
    command: process.execPath,
    args: ['tests/browser-runner.js', ...browserIds],
    env: { CHANGI_BROWSER_JOBS: String(Math.min(2, browserIds.length)) },
  })
const shared = ['geometry', 'stack']
const shareWorld = shared.every((id) => ids.includes(id))
if (shareWorld) {
  const files = shared.map((id) => nodeById.get(id).file)
  tasks.push({
    id: shared.join(','),
    label: 'geometry + stack (shared world)',
    command: process.execPath,
    args: ['--max-semi-space-size=64', 'scripts/node-group.js', ...files],
    env: {},
  })
}
for (const test of nodeTests) {
  if (!ids.includes(test.id)) continue
  if (shareWorld && shared.includes(test.id)) continue
  tasks.push({
    id: test.id,
    label: test.id,
    command: process.execPath,
    args: [
      '--max-semi-space-size=64',
      ...(test.test ? ['--test', test.file] : [test.file]),
    ],
    env: {},
  })
}

const workers = Math.min(jobs, tasks.length)
console.log(
  `Running ${ids.length} ${ids.length === 1 ? 'check' : 'checks'} with ${workers} ${workers === 1 ? 'worker' : 'workers'}`,
)
const started = performance.now()
const queue = [...tasks]
const results = []
async function worker() {
  while (queue.length) {
    const task = queue.shift()
    const result = await startProcess(
      task.id,
      task.label,
      task.command,
      task.args,
      task.env,
    )
    results.push(result)
    const time = (result.ms / 1000).toFixed(1) + 's'
    if (result.ok) console.log(`PASS ${result.label} (${time})`)
    else console.log(`FAIL ${result.label} (${time})`)
    if (verbose && result.output.trimEnd()) console.log(result.output.trimEnd())
  }
}
await Promise.all(Array.from({ length: workers }, () => worker()))
const failed = results.filter((result) => !result.ok)
if (failed.length) {
  for (const result of failed) {
    console.error('\n' + result.label + ' failed:')
    if (result.error) console.error(result.error.stack || String(result.error))
    if (result.output.trimEnd()) console.error(result.output.trimEnd())
    if (result.signal) console.error('Signal: ' + result.signal)
  }
  console.error(
    `\n${failed.length} of ${tasks.length} test ${tasks.length === 1 ? 'group' : 'groups'} failed in ${(
      (performance.now() - started) /
      1000
    ).toFixed(1)}s`,
  )
  process.exitCode = 1
} else {
  console.log(
    `All ${ids.length} ${ids.length === 1 ? 'check' : 'checks'} passed in ${(
      (performance.now() - started) /
      1000
    ).toFixed(1)}s`,
  )
}
