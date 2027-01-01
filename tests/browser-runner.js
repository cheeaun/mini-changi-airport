// Run selected Chrome checks with one Vite server and one browser.
import { browserTests } from '../scripts/test-manifest.js'
import { withBrowser } from './harness.js'

const suites = {}
for (const { id, file } of browserTests)
  suites[id] = (await import('../' + file)).run

const args = process.argv.slice(2)
const selected = args.length ? args : Object.keys(suites)
for (const name of selected)
  if (!(name in suites))
    throw Error(
      'Unknown Chrome check: ' +
        name +
        '. Use: ' +
        Object.keys(suites).join(', '),
    )
const jobs = Math.max(1, Number(process.env.CHANGI_BROWSER_JOBS || 2) || 2)
const passed = []
const failed = []
let next = 0

await withBrowser(async (context) => {
  console.log('Chrome checks:', selected.join(', '))
  async function worker() {
    while (next < selected.length) {
      const name = selected[next++]
      const start = performance.now()
      try {
        await suites[name](context)
        const ms = Math.round(performance.now() - start)
        passed.push(name)
        console.log('PASS', name, ms + ' ms')
      } catch (error) {
        failed.push({ name, error })
        console.error('FAIL', name)
      }
    }
  }
  const count = Math.min(jobs, selected.length)
  await Promise.all(Array.from({ length: count }, worker))
})
if (failed.length) {
  for (const { name, error } of failed) {
    console.error('\n' + name + ' failed:')
    console.error(error?.stack || String(error))
  }
  throw Error(
    failed.length +
      ' Chrome check' +
      (failed.length === 1 ? '' : 's') +
      ' failed: ' +
      failed.map(({ name }) => name).join(', '),
  )
}
console.log('Chrome checks passed:', passed.join(', '))
