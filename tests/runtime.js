// Run after npm run build. Measures main-thread work while the map is idle
// and during a drag. Supply a previous build directory for comparison.
import { chromium } from 'playwright'
import { launchOptions } from '../scripts/browser.js'
import { preview } from 'vite'

const args = process.argv.slice(2)
const builds = args.filter((arg) => !arg.startsWith('--')).concat('dist')
const servers = new Map()
const browser = await chromium.launch(launchOptions)
const results = new Map(builds.map((name) => [name, {}]))
try {
  for (const outDir of builds) {
    const server = await preview({
      configFile: false,
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0 },
    })
    servers.set(outDir, server)
  }
  for (const name of builds) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route(
      /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
      (r) => r.fulfill({ json: null, status: 503 }),
    )
    await page.addInitScript(() => {
      Date.now = () => Date.UTC(2026, 11, 10, 5)
      new MutationObserver((_, observer) => {
        if (
          !document.body ||
          document.documentElement.classList.contains('loading')
        )
          return
        observer.disconnect()
        performance.mark('ready')
      }).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
      })
    })
    await page.goto(servers.get(name).resolvedUrls.local[0])
    await page.waitForFunction(
      () => performance.getEntriesByName('ready').length,
    )
    const client = await page.context().newCDPSession(page)
    await client.send('Performance.enable')
    const metrics = async () =>
      Object.fromEntries(
        (await client.send('Performance.getMetrics')).metrics.map((m) => [
          m.name,
          m.value,
        ]),
      )

    // A paused map should do almost no work between frames.
    await page.click('#play')
    await page.waitForTimeout(700)
    let before = await metrics()
    await page.waitForTimeout(2000)
    let after = await metrics()
    const idle = (after.TaskDuration - before.TaskDuration) * 1000

    // Drag the view. This is the common interaction path.
    await page.mouse.move(640, 400)
    await page.mouse.down()
    before = await metrics()
    for (let i = 1; i <= 30; i++) {
      await page.mouse.move(640 + i * 8, 400 + i * 2)
      await page.waitForTimeout(8)
    }
    await page.mouse.up()
    after = await metrics()
    const drag = (after.TaskDuration - before.TaskDuration) * 1000

    // Opening a floor builds and shades a new interior.
    await page.evaluate(() => {
      window.longTasks = 0
      window.longTaskTime = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.longTasks++
          window.longTaskTime += entry.duration
        }
      }).observe({ entryTypes: ['longtask'] })
    })
    before = await metrics()
    await page
      .locator('#levels button')
      .getByText('L2', { exact: true })
      .click()
    await page.waitForTimeout(1200)
    after = await metrics()
    const floor = (after.TaskDuration - before.TaskDuration) * 1000
    const long = await page.evaluate(() => ({
      count: window.longTasks,
      time: Math.round(window.longTaskTime),
    }))
    results.set(name, { idle, drag, floor, long })
    console.log(
      name,
      'idle',
      Math.round(idle),
      'ms / 2s · drag',
      Math.round(drag),
      'ms · floor',
      Math.round(floor),
      'ms · long tasks',
      long.count + '/' + long.time + ' ms',
    )
    if (errors.length) throw Error(errors.join('\n'))
    await page.close()
  }
} finally {
  await browser.close()
  for (const server of servers.values()) await server.close()
}
