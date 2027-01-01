// Select tests from changed files and static imports, then run them.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, relative, resolve, sep } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { allTests, browserTests } from './test-manifest.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const toPosix = (path) => path.split(sep).join('/')
const allIds = allTests.map((test) => test.id)
const browserIds = browserTests.map((test) => test.id)
const extraRoots = {
  ui: ['index.html', 'src/main.js'],
}

const jsPatterns = [
  /\bimport\s+(?:type\s+)?(?:[\w$]+\s*,?\s*)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+)?\s*from\s*['"]([^'"]+)['"]/g,
  /\bimport\s*(?:\(\s*(?:\/\*[\s\S]*?\*\/\s*)?)?['"]([^'"]+)['"]/g,
  /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/g,
  /new\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g,
]
const cssPatterns = [
  /@import\s+(?:url\(\s*)?['"]([^'"]+)['"]/g,
  /url\(\s*['"]?([^'")]+)['"]?\s*\)/g,
]
const htmlPattern = /(?:src|href)\s*=\s*['"]([^'"]+)['"]/g

function resolveImport(specifier, importer) {
  let clean = specifier.trim().split(/[?#]/)[0]
  if (!clean || clean.startsWith('#') || clean.startsWith('data:')) return null
  if (clean.startsWith('virtual:') || clean.startsWith('node:')) return null
  if (!clean.startsWith('.') && !clean.startsWith('/')) return null
  let target = clean.startsWith('/')
    ? resolve(root, '.' + clean)
    : resolve(dirname(importer), clean)
  if (target !== root && !target.startsWith(root + sep)) return null
  if (!existsSync(target) && clean.startsWith('/')) {
    const pub = resolve(root, 'public', '.' + clean)
    if (existsSync(pub)) target = pub
  }
  return toPosix(relative(root, target))
}

const cache = new Map()
function importsOf(file) {
  if (cache.has(file)) return cache.get(file)
  const path = resolve(root, file)
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    cache.set(file, [])
    return []
  }
  const ext = extname(file)
  const patterns =
    ext === '.html'
      ? [htmlPattern]
      : ext === '.css'
        ? cssPatterns
        : ['.js', '.mjs'].includes(ext)
          ? jsPatterns
          : []
  const found = new Set()
  if (patterns.length) {
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        const dep = resolveImport(match[1], path)
        if (dep && dep !== file) found.add(dep)
      }
    }
  }
  const list = [...found]
  cache.set(file, list)
  return list
}

function dependencies(file, roots = []) {
  const seen = new Set()
  const stack = [file, ...roots]
  while (stack.length) {
    const item = stack.pop()
    if (seen.has(item)) continue
    seen.add(item)
    for (const dep of importsOf(item)) if (!seen.has(dep)) stack.push(dep)
  }
  return seen
}

const deps = new Map()
for (const test of allTests)
  deps.set(test.id, dependencies(test.file, extraRoots[test.id] || []))

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

function normalize(path) {
  return toPosix(path).replace(/^\.\//, '')
}

function changedFiles(base) {
  if (base) {
    let mergeBase
    try {
      mergeBase = git(['merge-base', base, 'HEAD'])[0]
    } catch {
      throw Error('Cannot compare with base ref: ' + base)
    }
    return [
      ...git(['diff', '--name-only', '--no-renames', mergeBase, '--']),
      ...git(['ls-files', '--others', '--exclude-standard']),
    ].map(normalize)
  }
  let tracked = []
  try {
    tracked = git(['diff', '--name-only', '--no-renames', 'HEAD', '--'])
  } catch {
    tracked = git(['diff', '--name-only', '--no-renames', '--cached', '--'])
  }
  return [
    ...tracked,
    ...git(['ls-files', '--others', '--exclude-standard']),
  ].map(normalize)
}

function parseArgs(argv) {
  const options = { list: false, files: null, base: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--list' || arg === '--dry-run') options.list = true
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/related-tests.js [--list] [--base REF] [--files FILE,FILE]',
      )
      console.log('Run checks that depend on the changed files.')
      process.exit(0)
    } else if (arg === '--base' || arg === '--files') {
      const value = argv[++i]
      if (!value || value.startsWith('-'))
        throw Error('Missing value for ' + arg)
      options[arg.slice(2)] = value
    } else if (arg.startsWith('--base=') || arg.startsWith('--files=')) {
      const value = arg.slice(arg.indexOf('=') + 1)
      if (!value)
        throw Error('Missing value for ' + arg.slice(0, arg.indexOf('=')))
      options[arg.slice(2, arg.indexOf('='))] = value
    } else throw Error('Unknown option: ' + arg)
  }
  return options
}

let options
try {
  options = parseArgs(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
let changed
try {
  changed = options.files
    ? options.files.split(',').map(normalize).filter(Boolean)
    : changedFiles(options.base)
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
changed = [...new Set(changed)]

const runnerFiles = new Set([
  'scripts/test-manifest.js',
  'scripts/test-runner.js',
  'scripts/related-tests.js',
  'scripts/node-group.js',
])
const liveryTests = allTests
  .filter((test) => deps.get(test.id).has('src/livery.js'))
  .map((test) => test.id)

const selected = new Set()
for (const file of changed) {
  for (const test of allTests)
    if (deps.get(test.id).has(file)) selected.add(test.id)
  if (file === 'package.json' || file === 'package-lock.json')
    allIds.forEach((id) => selected.add(id))
  else if (runnerFiles.has(file)) allIds.forEach((id) => selected.add(id))
  else if (file === 'tests/browser-runner.js' || file === 'vite.config.js')
    browserIds.forEach((id) => selected.add(id))
  else if (file.startsWith('public/airlines/'))
    liveryTests.forEach((id) => selected.add(id))
  else if (file.startsWith('data/')) selected.add('model')
}

const ids = allTests.map((test) => test.id).filter((id) => selected.has(id))
const mapFiles = changed.filter(
  (file) =>
    file.startsWith('scripts/map/') ||
    file.endsWith('.py') ||
    file === 'scripts/map-requirements.txt',
)

if (options.list) {
  if (ids.length) console.log(ids.join('\n'))
  process.exit(0)
}
if (!changed.length) {
  console.log('No changed files')
  process.exit(0)
}
console.log('Changed files: ' + changed.join(', '))
if (!ids.length) {
  console.log('No automated check matches the changed files')
  if (mapFiles.length)
    console.log(
      'Map files changed. Run npm run test:map and npm run map -- verify.',
    )
  process.exit(0)
}
console.log('Related checks: ' + ids.join(', '))
if (mapFiles.length)
  console.log(
    'Map files changed. Run npm run test:map and npm run map -- verify.',
  )
const result = spawnSync(process.execPath, ['scripts/test-runner.js', ...ids], {
  cwd: root,
  stdio: 'inherit',
})
process.exit(result.status ?? 1)
