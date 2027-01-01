// Run after npm run build. Measures frame pacing and response time for the
// main map interactions. The test gates frame pacing by default. Add --report
// to print the results without the gate. Add --quick for noon only. Add
// --time=day,sunset to choose times.
import { chromium } from 'playwright'
import { launchOptions } from '../scripts/browser.js'
import { preview } from 'vite'

const args = process.argv.slice(2)
const strict = !args.includes('--report')
const quick = args.includes('--quick')
// Fixed Singapore times on 10 December 2026: noon, sunset, midnight and
// sunrise. The clock label is the expected footer time at each timestamp.
const times = {
  day: { timestamp: Date.UTC(2026, 11, 10, 4), clock: '12:00' },
  sunset: { timestamp: Date.UTC(2026, 11, 10, 10, 45), clock: '18:45' },
  night: { timestamp: Date.UTC(2026, 11, 10, 15), clock: '23:00' },
  sunrise: { timestamp: Date.UTC(2026, 11, 9, 23, 10), clock: '07:10' },
}
const timeArg = args.find((arg) => arg.startsWith('--time='))
const timeNames = timeArg
  ? timeArg.slice('--time='.length).split(',').filter(Boolean)
  : quick
    ? ['day']
    : Object.keys(times)
if (!timeNames.length) throw Error('Choose at least one time')
for (const name of timeNames)
  if (!(name in times)) throw Error('Unknown time: ' + name)
const builds = args.filter((arg) => !arg.startsWith('--')).concat('dist')
const servers = new Map()
const browser = await chromium.launch(launchOptions)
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
        maxTask: state.long.length ? Math.max(...state.long) : 0,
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
    for (const timing of timeNames) {
      const { timestamp, clock } = times[timing]
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        timezoneId: 'UTC',
      })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route(
        /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
        (r) => r.fulfill({ json: null, status: 503 }),
      )
      await page.addInitScript((time) => {
        const NativeDate = Date
        function FixedDate(...args) {
          if (!new.target) return new NativeDate(time).toString()
          return args.length ? new NativeDate(...args) : new NativeDate(time)
        }
        FixedDate.prototype = NativeDate.prototype
        FixedDate.now = () => time
        FixedDate.parse = NativeDate.parse
        FixedDate.UTC = NativeDate.UTC
        globalThis.Date = FixedDate
      }, timestamp)
      await page.goto(servers.get(name).resolvedUrls.local[0])
      await page.waitForFunction(
        () => !document.documentElement.classList.contains('loading'),
      )
      const seen = await page.evaluate(() => [
        Date.now(),
        new Date().toISOString(),
        document.querySelector('#time').textContent.replace(/\s+/g, ' ').trim(),
      ])
      if (
        seen[0] !== timestamp ||
        seen[1] !== new Date(timestamp).toISOString() ||
        seen[2] !== clock + ' SGT'
      )
        throw Error(timing + ' clock mismatch: ' + JSON.stringify(seen))
      const outcome = {}
      results.get(name)[timing] = outcome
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
      outcome.firstLevel = {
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
      outcome.cachedLevel = {
        clickToActive: cachedClick,
        ...(await stopFrames(page)),
      }

      // Pan, long pan, rotate and zoom on the indoor floor.
      await startFrames(page)
      await drag(page, { steps: 30, dx: 8, dy: 2 })
      outcome.indoorPan = await stopFrames(page)

      await startFrames(page)
      await drag(page, { steps: 60, dx: 5, dy: 1, delay: 12 })
      outcome.indoorLongPan = await stopFrames(page)

      await startFrames(page)
      await drag(page, { steps: 30, dx: 5, dy: 1, shift: true })
      outcome.indoorRotate = await stopFrames(page)

      await startFrames(page)
      await page.mouse.move(640, 400)
      for (let i = 0; i < 12; i++) {
        await page.mouse.wheel(0, -120)
        await page.waitForTimeout(24)
      }
      await page.waitForTimeout(300)
      outcome.indoorZoom = await stopFrames(page)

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
      outcome.indoorSequence = await stopFrames(page)

      // Back to the outdoor roof view.
      await level('Roof').click()
      await page.waitForFunction(
        () => document.querySelector('#levels .active')?.textContent === 'Roof',
      )
      await page.waitForTimeout(300)
      await startFrames(page)
      await drag(page, { steps: 30, dx: -5, dy: 3 })
      outcome.outdoorPan = await stopFrames(page)

      await startFrames(page)
      await drag(page, { steps: 60, dx: -4, dy: 1, delay: 12 })
      outcome.outdoorLongPan = await stopFrames(page)

      await startFrames(page)
      await drag(page, { steps: 30, dx: -4, dy: 2, shift: true })
      outcome.outdoorRotate = await stopFrames(page)

      await startFrames(page)
      await page.mouse.move(640, 400)
      for (let i = 0; i < 12; i++) {
        await page.mouse.wheel(0, 120)
        await page.waitForTimeout(24)
      }
      await page.waitForTimeout(300)
      outcome.outdoorZoom = await stopFrames(page)

      if (strict) {
        const first = round(outcome.firstLevel)
        if (first.maxGap > first.clickToActive * 0.75)
          throw Error(
            timing +
              ' first floor did not yield: ' +
              JSON.stringify(first) +
              ' (limit 75% of click time)',
          )
        if (outcome.cachedLevel.clickToActive > 400)
          throw Error(
            timing +
              ' cached level click slowed: ' +
              Math.round(outcome.cachedLevel.clickToActive) +
              ' ms (limit 400 ms)',
          )
        for (const key of [
          'cachedLevel',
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
          const value = outcome[key]
          if (value.maxGap > 50 || value.fps < 55 || value.longTasks > 0)
            throw Error(
              timing +
                ' ' +
                key +
                ' slowed down: ' +
                JSON.stringify(round(value)) +
                ' (limits: 55 fps, 50 ms gap, 0 long tasks)',
            )
        }
      }
      for (const [key, value] of Object.entries(outcome))
        outcome[key] = round(value)
      if (errors.length)
        throw Error(name + ' ' + timing + ': ' + errors.join('\n'))
      console.log(name, timing, JSON.stringify(outcome))
      await page.close()
    }
  }
  // A coarse-pointer phone must not expand the layout viewport or buffer.
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      screen: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route(
      /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
      (r) => r.fulfill({ json: null, status: 503 }),
    )
    await page.goto(servers.get('dist').resolvedUrls.local[0])
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('loading'),
    )
    const phone = await page.evaluate(() => {
      const canvas = document.getElementById('map')
      return {
        width: innerWidth,
        height: innerHeight,
        canvasWidth: canvas.clientWidth,
        canvasHeight: canvas.clientHeight,
        bufferWidth: canvas.width,
        bufferHeight: canvas.height,
        scrollWidth: document.documentElement.scrollWidth,
        coarse: matchMedia('(pointer: coarse)').matches,
      }
    })
    if (
      !phone.coarse ||
      phone.width !== 390 ||
      phone.height !== 844 ||
      phone.canvasWidth !== 390 ||
      phone.canvasHeight !== 844 ||
      phone.bufferWidth !== 780 ||
      phone.bufferHeight !== 1688 ||
      phone.scrollWidth > 390
    )
      throw Error('Mobile canvas size is wrong: ' + JSON.stringify(phone))
    if (errors.length) throw Error('Mobile page errors: ' + errors.join('\n'))
    console.log('mobile canvas', JSON.stringify(phone))
    await context.close()
  }
} finally {
  await browser.close()
  for (const server of servers.values()) await server.close()
}
