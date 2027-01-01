// Run after npm run build. Profile the phone layout in Chromium and WebKit.
// Chromium uses mobile emulation with 4x CPU throttle. WebKit uses the
// iPhone profile without a CPU throttle.
import { chromium, webkit, devices } from 'playwright'
import { launchOptions } from '../scripts/browser.js'
import { preview } from 'vite'

const args = process.argv.slice(2)
const report = args.includes('--report')
const only = args.find((arg) => arg.startsWith('--engine='))?.slice(9)
const engines = only ? [only] : ['chromium', 'webkit']
const phone = devices['iPhone 13']
const server = await preview({
  configFile: false,
  build: { outDir: 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
})
const url = server.resolvedUrls.local[0]

const init = () => {
  const g = (window.__gl = { calls: 0, tris: 0 })
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
    if (!C) continue
    for (const name of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
    ]) {
      const orig = C.prototype[name]
      if (!orig) continue
      C.prototype[name] = function (...args) {
        g.calls++
        if (args[0] === 4) {
          const count =
            name.includes('Elements')
              ? args[1]
              : name.includes('Instanced')
                ? args[2]
                : args[2]
          const instances = name.includes('Instanced') ? args[4] : 1
          g.tris += (count / 3) * (instances ?? 1)
        }
        return orig.apply(this, args)
      }
    }
  }
  window.__frames = []
  window.__draw = { frames: 0, calls: 0, tris: 0, lastCalls: 0, lastTris: 0 }
  const raf = window.requestAnimationFrame
  const tick = (now) => {
    window.__frames.push(now)
    const calls = window.__gl.calls,
      tris = window.__gl.tris,
      draw = window.__draw
    const delta = calls - draw.lastCalls
    if (delta > 0) {
      draw.frames++
      draw.calls += delta
      draw.tris += tris - draw.lastTris
    }
    draw.lastCalls = calls
    draw.lastTris = tris
    raf(tick)
  }
  raf(tick)
  window.__long = []
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__long.push(entry.duration)
    }).observe({ entryTypes: ['longtask'] })
  } catch {}
}

async function sample(page, ms) {
  await page.evaluate(() => {
    const g = window.__gl
    g.calls = g.tris = 0
    window.__draw = {
      frames: 0,
      calls: 0,
      tris: 0,
      lastCalls: 0,
      lastTris: 0,
    }
    window.__frames.length = 0
    window.__long.length = 0
  })
  const start = Date.now()
  await page.waitForTimeout(ms)
  const elapsed = (Date.now() - start) / 1000
  return page.evaluate(
    ({ elapsed }) => {
      const g = window.__gl,
        draw = window.__draw,
        f = window.__frames,
        long = window.__long,
        gaps = []
      for (let i = 1; i < f.length; i++) gaps.push(f[i] - f[i - 1])
      const span = f.length > 1 ? (f.at(-1) - f[0]) / 1000 : elapsed
      return {
        rafFps: span > 0 ? Math.round((f.length - 1) / span) : 0,
        maxGap: gaps.length ? Math.round(Math.max(...gaps)) : 0,
        longTasks: long.length,
        longTaskMs: Math.round(long.reduce((a, b) => a + b, 0)),
        maxTask: long.length ? Math.round(Math.max(...long)) : 0,
        drawFrames: draw.frames,
        callsPerFrame: draw.frames
          ? Math.round(draw.calls / draw.frames)
          : 0,
        trisPerFrame: draw.frames ? Math.round(draw.tris / draw.frames) : 0,
        callsPerSecond: Math.round(g.calls / span),
        trisPerSecond: Math.round(g.tris / span),
      }
    },
    { elapsed },
  )
}

async function soak(page, cdp) {
  const metrics = async () => {
    const values = (await cdp.send('Performance.getMetrics')).metrics
    const value = Object.fromEntries(
      values.map(({ name, value }) => [name, value]),
    )
    return {
      heapMB: +(value.JSHeapUsedSize / 1048576).toFixed(1),
      nodes: value.Nodes,
    }
  }
  await cdp.send('Performance.enable')
  await cdp.send('HeapProfiler.collectGarbage')
  await page.waitForTimeout(300)
  const before = await metrics()
  for (const level of ['L1', 'L2', 'L3', 'L4', 'B1', 'B2', 'B3', 'Roof']) {
    await page.evaluate((level) => {
      const b = [...document.querySelectorAll('#levels button')].find(
        (b) => b.textContent === level,
      )
      if (b && !b.disabled) b.click()
    }, level)
    await page.waitForTimeout(350)
  }
  await page.waitForTimeout(800)
  await cdp.send('HeapProfiler.collectGarbage')
  await page.waitForTimeout(400)
  const after = await metrics()
  return {
    beforeHeapMB: before.heapMB,
    heapMB: after.heapMB,
    beforeNodes: before.nodes,
    nodes: after.nodes,
  }
}

async function profile(page, engine) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(
    /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
    (route) => route.fulfill({ json: null, status: 503 }),
  )
  await page.addInitScript(init)
  await page.addInitScript(() => {
    Date.now = () => Date.UTC(2026, 11, 10, 4)
  })
  const cdp =
    engine === 'chromium'
      ? await page.context().newCDPSession(page)
      : null
  if (cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto(url)
  await page.waitForFunction(
    () => !document.documentElement.classList.contains('loading'),
    null,
    { timeout: 60000 },
  )
  const startup = await page.evaluate(() => ({
    readyMs: Math.round(performance.now()),
    longTasks: window.__long.length,
    longTaskMs: Math.round(
      window.__long.reduce((sum, value) => sum + value, 0),
    ),
    maxTask: window.__long.length
      ? Math.round(Math.max(...window.__long))
      : 0,
    floorsLoaded: performance
      .getEntriesByType('resource')
      .some(
        (entry) =>
          entry.name.includes('/floors-') && (entry.transferSize || 0) > 1000,
      ),
    viewport: [innerWidth, innerHeight],
    css: (() => {
      const c = document.getElementById('map')
      return [c.clientWidth, c.clientHeight]
    })(),
    buffer: (() => {
      const c = document.getElementById('map')
      return [c.width, c.height]
    })(),
  }))
  await page.evaluate(() => {
    window.__long.length = 0
    window.__frames.length = 0
  })
  const start = Date.now()
  await page
    .locator('#levels button')
    .getByText('L2', { exact: true })
    .evaluate((b) => b.click())
  await page.waitForFunction(
    () => document.querySelector('#levels .active')?.textContent === 'L2',
    null,
    { timeout: 60000 },
  )
  const clickMs = Date.now() - start
  await page.waitForFunction(
    () => document.documentElement.dataset.floorReady === 'L2',
    null,
    { timeout: 60000 },
  )
  const settledMs = Date.now() - start
  await page.waitForTimeout(1000)
  const firstLevel = await page.evaluate(
    ({ clickMs, settledMs }) => {
      const long = window.__long,
        f = window.__frames,
        gaps = []
      for (let i = 1; i < f.length; i++) gaps.push(f[i] - f[i - 1])
      return {
        clickMs,
        settledMs,
        maxGap: gaps.length ? Math.round(Math.max(...gaps)) : 0,
        longTasks: long.length,
        longTaskMs: Math.round(long.reduce((a, b) => a + b, 0)),
        maxTask: long.length ? Math.round(Math.max(...long)) : 0,
      }
    },
    { clickMs, settledMs },
  )
  const floorFit = await sample(page, 1500)
  for (let i = 0; i < 8; i++) {
    await page
      .locator('#plus')
      .evaluate((b) => b.click())
      .catch(() => {})
    await page.waitForTimeout(80)
  }
  await page.waitForTimeout(500)
  const closeZoom = await sample(page, 1200)
  const cache = cdp ? await soak(page, cdp) : null
  if (errors.length) throw Error(engine + ' page errors: ' + errors.join('\n'))
  return { engine, startup, firstLevel, floorFit, closeZoom, cache }
}

try {
  for (const engine of engines) {
    let browser
    try {
      browser =
        engine === 'chromium'
          ? await chromium.launch(launchOptions)
          : engine === 'webkit'
            ? await webkit.launch()
            : null
    } catch (error) {
      console.log(engine, 'skipped:', error.message.split('\n')[0])
      if (engine === 'webkit')
        console.log('Run npx playwright install webkit to enable WebKit checks.')
      continue
    }
    if (!browser) {
      console.log(engine, 'skipped: unknown engine')
      continue
    }
    try {
      const context = await browser.newContext({
        ...phone,
        timezoneId: 'UTC',
      })
      const page = await context.newPage()
      const outcome = await profile(page, engine)
      console.log(engine, JSON.stringify(outcome))
      if (!report) {
        const [width, height] = outcome.startup.viewport
        if (
          outcome.startup.css[0] !== width ||
          outcome.startup.css[1] !== height ||
          outcome.startup.buffer[0] !== Math.floor(width * 1.5) ||
          outcome.startup.buffer[1] !== Math.floor(height * 1.5)
        )
          throw Error(engine + ' canvas size is wrong')
        if (outcome.firstLevel.clickMs > 15000)
          throw Error(engine + ' first floor click exceeded 15s')
        if (outcome.firstLevel.settledMs > 15000)
          throw Error(engine + ' first floor build exceeded 15s')
        if (outcome.firstLevel.clickMs >= outcome.firstLevel.settledMs)
          throw Error(engine + ' first floor did not appear before the build')
        if (outcome.cache && outcome.cache.heapMB > 120)
          throw Error(
            engine +
              ' floor cache heap exceeded 120MB: ' +
              outcome.cache.heapMB +
              'MB',
          )
      }
      await context.close()
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
