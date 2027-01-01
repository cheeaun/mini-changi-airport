// Shared Vite server and Chrome helpers for browser tests.
import { chromium } from 'playwright'
import { launchOptions } from '../scripts/browser.js'
import { createServer } from 'vite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function startServer() {
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-checks',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    logLevel: 'error',
  })
  await server.listen()
  return server
}

export function serverUrl(server) {
  return server.resolvedUrls.local[0]
}

export async function launchChrome() {
  return chromium.launch(launchOptions)
}

export async function withBrowser(run) {
  const server = await startServer()
  let browser
  try {
    browser = await launchChrome()
    return await run({ browser, server, url: serverUrl(server) })
  } finally {
    await browser?.close()
    await server.close()
  }
}

export function watchErrors(page) {
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

// Open a blank page for module-level geometry and shader checks.
export async function openProbePage(browser, url) {
  const page = await browser.newPage()
  const errors = watchErrors(page)
  await page.route('**/probe.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<link rel="icon" href="data:,">',
    }),
  )
  await page.goto(url + 'probe.html')
  return { page, errors }
}

export function isMain(metaUrl) {
  return (
    Boolean(process.argv[1]) &&
    metaUrl === pathToFileURL(resolve(process.argv[1])).href
  )
}
