// A phone must keep drawing escalators while the view pans. The tread
// animation can pause for the gesture, but the layer must stay visible.
import assert from 'node:assert/strict'
import { watchErrors, withBrowser } from './harness.js'

export async function run({ browser, url }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  const errors = watchErrors(page)
  try {
    await page.route(
      /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
      (route) => route.fulfill({ json: null }),
    )
    await page.route('**/src/main.js', async (route) => {
      const response = await route.fetch()
      const body = await response.text()
      await route.fulfill({
        response,
        body:
          body +
          `
window.__escalatorPasses = 0
const __render = renderer.render.bind(renderer)
renderer.render = function (scene, camera) {
  if (camera.layers.mask === 4) window.__escalatorPasses++
  return __render(scene, camera)
}
window.__escalatorState = () => ({
  span,
  banks: world.visibleBanks.size,
  coarse: quality.coarse,
})
`,
      })
    })
    await page.goto(url)
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('loading'),
      null,
      { timeout: 60000 },
    )
    await page
      .locator('#levels button')
      .getByText('L2', { exact: true })
      .click()
    await page.waitForFunction(
      () => document.documentElement.dataset.floorReady === 'L2',
      null,
      { timeout: 60000 },
    )
    await page.waitForFunction(
      () => {
        const state = window.__escalatorState()
        return state.coarse && state.banks > 0
      },
      null,
      { timeout: 30000 },
    )
    while (await page.evaluate(() => window.__escalatorState().span > 50)) {
      await page.locator('#plus').evaluate((b) => b.click())
      await page.waitForTimeout(80)
    }
    await page.waitForTimeout(600)
    await page.evaluate(() => {
      window.__escalatorPasses = 0
    })
    await page.mouse.move(195, 420)
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(195 + i * 4, 420 + i)
      await page.waitForTimeout(16)
    }
    const result = await page.evaluate(() => ({
      passes: window.__escalatorPasses,
      state: window.__escalatorState(),
    }))
    await page.mouse.up()
    assert.equal(result.state.coarse, true, 'Phone must use the coarse path')
    assert.ok(result.state.banks > 0, 'L2 must have visible escalators')
    assert.ok(
      result.passes > 0,
      'Escalator layer stopped drawing while the view panned',
    )
    assert.deepEqual(errors, [])
    console.log('Escalator layer stayed visible during a phone pan')
  } finally {
    await page.close()
    await context.close()
  }
}
