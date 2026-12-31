import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { launchOptions } from './browser.js'
import { preview } from 'vite'

// Serve only the local build. The screenshot needs no live data.
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 0 },
})
let browser
try {
  browser = await chromium.launch(launchOptions)
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })

  // Fix the sun angle. Reduced motion starts the simulation on pause.
  const now = Date.parse('2026-12-22T16:00:00+08:00')
  await page.clock.setFixedTime(new Date(now))
  await page.route(
    /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
    (route) =>
      route.fulfill({
        json: route.request().url().includes('ca-appsync')
          ? { data: { getFlights: { flights: [] } } }
          : { now, ac: [] },
      }),
  )
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' })
  await page
    .locator('.label')
    .filter({ hasText: /^Jewel$/ })
    .waitFor({ state: 'attached' })

  async function settle() {
    await page.waitForLoadState('networkidle')
    await page.locator('#mapStatus').waitFor({ state: 'hidden' })
    await page.evaluate(async () => {
      await document.fonts.ready
      for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
    })
  }

  async function capture(floor, zoom) {
    await page.evaluate(() => {
      ;[...document.querySelectorAll('.label')]
        .find((b) => b.textContent === 'Jewel')
        .click()
    })
    await settle()
    await page.evaluate((floor) => {
      ;[...document.querySelectorAll('#levels button')]
        .find((b) => b.textContent === floor)
        .click()
    }, floor)
    await page.waitForFunction(
      (floor) =>
        document.querySelector('#levels button.active')?.textContent === floor,
      floor,
    )
    await settle()
    await page.evaluate((zoom) => {
      for (let i = 0; i < Math.abs(zoom); i++)
        document.querySelector(zoom > 0 ? '#plus' : '#minus').click()
    }, zoom)
    await settle()
    return page.screenshot({ type: 'jpeg', quality: 93, scale: 'device' })
  }

  const outside = await capture('Roof', -3)
  const jewel = await capture('L1', 1)
  if (errors.length) throw Error(errors.join('\n'))
  for (const [name, image] of Object.entries({ outside, jewel })) {
    const path = '../docs/screenshot-' + name + '.jpg'
    await writeFile(new URL(path, import.meta.url), image)
    console.log('Updated docs/screenshot-' + name + '.jpg')
  }
} finally {
  await browser?.close()
  await server.close()
}
