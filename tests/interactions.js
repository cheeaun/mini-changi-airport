// Run after npm run build. Measures frame pacing and response time for the
// main map interactions. This is a responsiveness benchmark, not a unit test.
import { chromium } from 'playwright'
import { preview } from 'vite'

const args = process.argv.slice(2)
const strict = args.includes('--strict')
const builds = args.filter((arg) => !arg.startsWith('--')).concat('dist')
const servers = new Map()
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const results = new Map(builds.map((name) => [name, {}]))
try {
  for (const outDir of builds)
    servers.set(
      outDir,
      await preview({
        configFile: false,
        build: { outDir },
        preview: { host: '127.0.0.1', port: 0 },
      }),
    )

  async function startFrames(page) {
    await page.evaluate(() => {
      const state = { frames: [], long: [], running: true }
      const tick = (now) => {
        if (!state.running) return
        state.frames.push(now)
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      state.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) state.long.push(entry.duration)
      })
      state.observer.observe({ entryTypes: ['longtask'] })
      window.__interaction = state
    })
  }
  async function stopFrames(page) {
    return page.evaluate(() => {
      const state = window.__interaction
      state.running = false
      state.observer?.disconnect()
      const gaps = []
      for (let i = 1; i < state.frames.length; i++)
        gaps.push(state.frames[i] - state.frames[i - 1])
      const span =
        state.frames.length > 1
          ? (state.frames.at(-1) - state.frames[0]) / 1000
          : 0
      const budget = 1000 / 45
      return {
        fps: span > 0 ? (state.frames.length - 1) / span : 0,
        maxGap: gaps.length ? Math.max(...gaps) : 0,
        longFrames: gaps.filter((gap) => gap > budget * 1.5).length,
        longTasks: state.long.length,
        longTaskMs: state.long.reduce((sum, ms) => sum + ms, 0),
      }
    })
  }
  function round(result) {
    return Object.fromEntries(
      Object.entries(result).map(([key, value]) => [
        key,
        typeof value === 'number' ? Math.round(value) : value,
      ]),
    )
  }

  async function drag(page, { steps, dx, dy, delay = 8, shift = false }) {
    await page.mouse.move(640, 400)
    if (shift) await page.keyboard.down('Shift')
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(640 + i * dx, 400 + i * dy)
      if (delay) await page.waitForTimeout(delay)
    }
    await page.mouse.up()
    if (shift) await page.keyboard.up('Shift')
    await page.waitForTimeout(300)
  }

  for (const name of builds) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route(
      /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
      (r) => r.fulfill({ json: null, status: 503 }),
    )
    await page.addInitScript(() => {
      Date.now = () => Date.UTC(2026, 11, 10, 5)
    })
    await page.goto(servers.get(name).resolvedUrls.local[0])
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('loading'),
    )
    const level = (text) =>
      page.locator('#levels button').getByText(text, { exact: true })

    // First indoor click: lazy data and geometry are both cold.
    await startFrames(page)
    let start = Date.now()
    await level('L2').click()
    await page.waitForFunction(
      () => document.querySelector('#levels .active')?.textContent === 'L2',
    )
    const firstClick = Date.now() - start
    await page.waitForTimeout(800)
    results.get(name).firstLevel = {
      clickToActive: firstClick,
      ...(await stopFrames(page)),
    }

    // Cached floor change.
    await level('Roof').click()
    await page.waitForFunction(
      () => document.querySelector('#levels .active')?.textContent === 'Roof',
    )
    await startFrames(page)
    start = Date.now()
    await level('L2').click()
    await page.waitForFunction(
      () => document.querySelector('#levels .active')?.textContent === 'L2',
    )
    const cachedClick = Date.now() - start
    await page.waitForTimeout(500)
    results.get(name).cachedLevel = {
      clickToActive: cachedClick,
      ...(await stopFrames(page)),
    }

    // Pan, long pan, rotate and zoom on the indoor floor.
    await startFrames(page)
    await drag(page, { steps: 30, dx: 8, dy: 2 })
    results.get(name).indoorPan = await stopFrames(page)

    await startFrames(page)
    await drag(page, { steps: 60, dx: 5, dy: 1, delay: 12 })
    results.get(name).indoorLongPan = await stopFrames(page)

    await startFrames(page)
    await drag(page, { steps: 30, dx: 5, dy: 1, shift: true })
    results.get(name).indoorRotate = await stopFrames(page)

    await startFrames(page)
    await page.mouse.move(640, 400)
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, -120)
      await page.waitForTimeout(24)
    }
    await page.waitForTimeout(300)
    results.get(name).indoorZoom = await stopFrames(page)

    // A continuous sequence of actions, as a user might combine them.
    await startFrames(page)
    await drag(page, { steps: 30, dx: 4, dy: 1 })
    await drag(page, { steps: 20, dx: 4, dy: 1, shift: true })
    await page.mouse.move(640, 400)
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, 100)
      await page.waitForTimeout(24)
    }
    await page.waitForTimeout(300)
    results.get(name).indoorSequence = await stopFrames(page)

    // Back to the outdoor roof view.
    await level('Roof').click()
    await page.waitForFunction(
      () => document.querySelector('#levels .active')?.textContent === 'Roof',
    )
    await page.waitForTimeout(300)
    await startFrames(page)
    await drag(page, { steps: 30, dx: -5, dy: 3 })
    results.get(name).outdoorPan = await stopFrames(page)

    await startFrames(page)
    await drag(page, { steps: 60, dx: -4, dy: 1, delay: 12 })
    results.get(name).outdoorLongPan = await stopFrames(page)

    await startFrames(page)
    await drag(page, { steps: 30, dx: -4, dy: 2, shift: true })
    results.get(name).outdoorRotate = await stopFrames(page)

    await startFrames(page)
    await page.mouse.move(640, 400)
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 120)
      await page.waitForTimeout(24)
    }
    await page.waitForTimeout(300)
    results.get(name).outdoorZoom = await stopFrames(page)

    for (const [key, value] of Object.entries(results.get(name)))
      results.set(name, { ...results.get(name), [key]: round(value) })
    const result = results.get(name)
    if (strict) {
      if (result.cachedLevel.clickToActive > 400)
        throw Error(
          'Cached level click took ' + result.cachedLevel.clickToActive + ' ms',
        )
      for (const key of [
        'indoorPan',
        'indoorLongPan',
        'indoorRotate',
        'indoorZoom',
        'indoorSequence',
        'outdoorPan',
        'outdoorLongPan',
        'outdoorRotate',
        'outdoorZoom',
      ]) {
        if (result[key].maxGap > 100 || result[key].fps < 40)
          throw Error(key + ' dropped frames: ' + JSON.stringify(result[key]))
      }
    }
    if (errors.length) throw Error(name + ': ' + errors.join('\n'))
    console.log(name, JSON.stringify(result))
    await page.close()
  }
} finally {
  await browser.close()
  for (const server of servers.values()) await server.close()
}
