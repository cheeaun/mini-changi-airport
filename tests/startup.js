// Run after npm run build. Supply a previous build directory for comparison.
import { chromium } from 'playwright'
import { launchOptions } from '../scripts/browser.js'
import { preview } from 'vite'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const hour = args.includes('--night') ? 21 : 13
const noWorker = args.includes('--no-worker')
const budget = Number(
  args.find((arg) => arg.startsWith('--budget='))?.slice(9) ||
    process.env.CHANGI_STARTUP_BUDGET ||
    0,
)
const builds = args.filter((arg) => !arg.startsWith('--')).concat('dist')
console.log('Singapore hour', hour, noWorker ? '· no worker' : '')
if (budget) console.log('Budget', budget, 'ms')
const servers = new Map()
const output = await mkdtemp(join(tmpdir(), 'changi-startup-'))
console.log('Screenshots', output)
const browser = await chromium.launch(launchOptions)

// Compare the screenshots in Chrome. This avoids an image dependency and
// still catches layout, color and missing-geometry changes.
async function sceneScreenshot(page, path) {
  // DOM overlays follow separate UI tests. Compare the rendered scene here.
  const style = await page.addStyleTag({
    content: 'body > :not(canvas){visibility:hidden!important}',
  })
  await page.screenshot({ animations: 'disabled', path })
  await style.evaluate((node) => node.remove())
}
async function compareScreenshots(viewport) {
  const page = await browser.newPage()
  try {
    for (const suffix of ['', '-indoor']) {
      const files = builds.map((_, i) =>
        join(output, viewport.width + '-' + i + suffix + '.png'),
      )
      const images = await Promise.all(
        files.map((file) => readFile(file, 'base64')),
      )
      const diff = await page.evaluate(
        async ({ images }) => {
          const load = (src) =>
            new Promise((resolve, reject) => {
              const image = new Image()
              image.onload = () => resolve(image)
              image.onerror = reject
              image.src = 'data:image/png;base64,' + src
            })
          const imagesLoaded = await Promise.all(images.map(load))
          const canvas = document.createElement('canvas')
          canvas.width = imagesLoaded[0].width
          canvas.height = imagesLoaded[0].height
          const context = canvas.getContext('2d')
          const read = (image) => {
            context.clearRect(0, 0, canvas.width, canvas.height)
            context.drawImage(image, 0, 0)
            return context.getImageData(0, 0, canvas.width, canvas.height).data
          }
          const first = read(imagesLoaded[0])
          const results = []
          for (let i = 1; i < imagesLoaded.length; i++) {
            if (
              imagesLoaded[i].width !== canvas.width ||
              imagesLoaded[i].height !== canvas.height
            ) {
              results.push({ mismatch: true })
              continue
            }
            const other = read(imagesLoaded[i])
            let changed = 0,
              max = 0
            for (let j = 0; j < first.length; j += 4) {
              const d = Math.max(
                Math.abs(first[j] - other[j]),
                Math.abs(first[j + 1] - other[j + 1]),
                Math.abs(first[j + 2] - other[j + 2]),
              )
              if (d) changed++
              if (d > max) max = d
            }
            results.push({ changed, max, total: first.length / 4 })
          }
          return results
        },
        { images },
      )
      diff.forEach((result, i) => {
        const name = builds[i + 1] + suffix
        if (result.mismatch) throw new Error(name + ' differs in size')
        const ratio = result.changed / result.total
        console.log(
          viewport.width,
          'visual diff',
          name,
          (ratio * 100).toFixed(3) + '%',
          'max',
          result.max,
        )
        if (ratio > 0.005)
          throw new Error(
            name + ' differs by ' + (ratio * 100).toFixed(2) + '%',
          )
      })
    }
  } finally {
    await page.close()
  }
}
try {
  for (const outDir of builds) {
    const server = await preview({
      configFile: false,
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0 },
    })
    servers.set(outDir, server)
  }
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    const results = new Map(builds.map((name) => [name, []]))
    // Pause the first run for the screenshot. Measure five runs with motion.
    for (let i = 0; i <= 5; i++) {
      for (const name of i % 2 ? [...builds].reverse() : builds) {
        const page = await browser.newPage({
          viewport,
          reducedMotion: i === 0 ? 'reduce' : 'no-preference',
        })
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message))
        await page.route(
          /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
          (r) => r.fulfill({ json: null, status: 503 }),
        )
        await page.addInitScript(
          ({ hour, noWorker }) => {
            Date.now = () => Date.UTC(2026, 11, 10, hour - 8)
            if (noWorker) window.Worker = undefined
            new MutationObserver((_, observer) => {
              if (
                !document.body ||
                document.documentElement.classList.contains('loading')
              )
                return
              observer.disconnect()
              performance.mark('submitted')
              requestAnimationFrame(() => performance.mark('next-frame'))
            }).observe(document, {
              subtree: true,
              attributes: true,
              attributeFilter: ['class'],
            })
          },
          { hour, noWorker },
        )
        await page.goto(
          servers.get(name).resolvedUrls.local[0] + (i === 0 ? '?nocull' : ''),
        )
        await page.waitForFunction(
          () => performance.getEntriesByName('next-frame').length,
        )
        const timing = await page.evaluate(() =>
          ['submitted', 'next-frame'].map((key) =>
            Math.round(performance.getEntriesByName(key)[0].startTime),
          ),
        )
        if (i) results.get(name).push(timing[1])
        console.log(viewport.width, name, ...timing)
        if (i === 0) {
          // Set one exact clock and pause, so animated interiors match.
          await page.click('#time')
          await page.locator('#hours button[value="' + hour + '"]').click()
          await page.click('#play')
          await page.waitForTimeout(2200)
          await page.evaluate(() => document.fonts.ready)
          const prefix = viewport.width + '-' + builds.indexOf(name)
          await sceneScreenshot(page, join(output, prefix + '.png'))
          // Search from the roof before any floor plan has opened.
          await page.fill('#query', 'Bacha Coffee T1')
          await page.press('#query', 'Enter')
          await page.waitForFunction(
            () =>
              document.querySelector('#levels .active')?.textContent === 'L2',
          )
          // Load the same hash view in both builds. This removes camera
          // easing and search timing from the visual diff.
          await page.waitForFunction(() => location.hash.includes('view='))
          await page.reload()
          await page.waitForFunction(
            () => !document.documentElement.classList.contains('loading'),
          )
          await page.click('#time')
          await page.locator('#hours button[value="' + hour + '"]').click()
          await page.click('#play')
          await page.waitForTimeout(2200)
          await sceneScreenshot(page, join(output, prefix + '-indoor.png'))
        }
        assert.deepEqual(errors, [])
        await page.close()
      }
    }
    if (builds.length > 1) await compareScreenshots(viewport)
    const medians = new Map()
    for (const [name, times] of results) {
      const median = times.sort((a, b) => a - b)[2]
      medians.set(name, median)
      console.log(viewport.width, name, 'median (ms)', median)
    }
    if (budget) {
      assert(
        medians.get('dist') <= budget,
        'Cold start ' + medians.get('dist') + ' ms exceeds ' + budget + ' ms',
      )
    }
  }
} finally {
  await browser.close()
  for (const server of servers.values()) await server.close()
}
