// Offscreen pixel checks use the production shaders, with a fixed orthographic
// camera and linear render target so neither screenshots nor a clock are needed.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-checks',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/probe.html', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<link rel="icon" href="data:,">',
    }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'probe.html')
  // Inspect the projected paint before tone mapping, including the fin and
  // barrel independently. The node suite also exercises material swaps.
  const paint = await page.evaluate(async () => {
    const { schemes, paintMap } = await import('/src/paint.js')
    function pixel(code, fin, x, y) {
      const canvas = paintMap(code, fin).image
      return [
        ...canvas
          .getContext('2d')
          .getImageData(x * canvas.width, y * canvas.height, 1, 1).data,
      ]
    }
    for (const code of Object.keys(schemes))
      for (const fin of [true, false])
        if (pixel(code, fin, 0.5, 0.5)[3] !== 255) throw Error(code)
    return {
      emirates: [pixel('EK', true, 0.6, 0.1), pixel('EK', true, 0.1, 0.18)],
      korean: [pixel('KE', false, 0.5, 0.1), pixel('KE', false, 0.5, 0.7)],
      sq: [pixel('SQ', false, 0.25, 0.36), pixel('SQ', false, 0.25, 0.29)],
      malaysia: [pixel('MH', false, 0.2, 0.4), pixel('MH', false, 0.65, 0.15)],
      jetstar: [pixel('JQ', true, 0.48, 0.5), pixel('JQ', true, 0.95, 0.1)],
    }
  })
  assert(paint.emirates[0][1] > 110 && paint.emirates[1][0] > 190)
  assert(paint.korean[0][0] + 40 < paint.korean[1][0])
  assert(paint.sq[0][0] < 60 && paint.sq[1][0] > 200)
  assert(paint.malaysia[0][0] === 255 && paint.malaysia[1][0] < 50)
  assert(paint.jetstar[0][0] < 60 && paint.jetstar[1][0] > 220)
  const results = await page.evaluate(async () => {
    const { T } = await import('/src/kit.js')
    const { night, hallLight, gardenLight, facadeGlow } =
      await import('/src/lighting.js')
    const { vehicleLights } = await import('/src/vehicle-light.js')
    const renderer = new T.WebGLRenderer()
    const target = new T.WebGLRenderTarget(256, 256)
    renderer.setRenderTarget(target)
    const scene = new T.Scene()
    const camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 20)
    camera.position.y = 10
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    const model = new T.Group()
    scene.add(model)
    const lane = new T.Mesh(
      new T.PlaneGeometry(30, 30),
      new T.MeshStandardMaterial({ emissive: 0x808080 }),
    )
    lane.rotation.x = -Math.PI / 2
    scene.add(lane)
    const pixel = new Uint8Array(4)
    const sample = (x, z) => {
      renderer.readRenderTargetPixels(
        target,
        Math.floor(128 + x * 64),
        Math.floor(128 - z * 64),
        1,
        1,
        pixel,
      )
      return pixel[0]
    }
    const lamp = [1, 1.19, 0]
    const cars = vehicleLights([model], [lamp])
    const surface = lane.material
    cars.attach(lane)
    const draw = (lights = cars) => {
      lights.update()
      renderer.render(scene, camera)
    }
    night.value = 1
    draw()
    const front = sample(0.06, 0.54),
      behind = sample(0.06, -0.54),
      left = sample(-0.18, 0),
      right = sample(0.18, 0)
    lamp[0] = -1
    model.rotation.y = Math.PI
    draw()
    const reversed = [
      sample(0.06, 0.54),
      sample(0.06, -0.54),
      sample(-0.18, 0),
      sample(0.18, 0),
    ]
    lane.position.y = 0.6
    draw()
    const upper = sample(0.06, -0.54)
    lane.position.y = 0
    night.value = 0
    draw()
    const day = sample(0.06, -0.54)
    night.value = 1
    // The same point is now 13 cm above the horizontal beam tolerance.
    model.rotation.set(-Math.atan(0.11), 0, 0, 'YXZ')
    lane.rotation.x = -Math.PI / 2 - Math.atan(0.11)
    draw()
    const ramp = sample(0.04, 1.2)
    model.rotation.set(0, Math.PI, 0)
    lane.rotation.x = -Math.PI / 2
    lane.material = surface
    const planes = vehicleLights([model], [], true)
    planes.attach(lane)
    model.scale.setScalar(0.52)
    model.position.set(0, 0.26, 7)
    lane.position.y = 0.21
    draw(planes)
    const taxi = sample(0, -1)
    model.position.z = 4
    draw(planes)
    const nearTaxi = sample(0, 0)
    model.position.z = 7
    model.userData.runway = '02L'
    draw(planes)
    const landing = sample(0, -1)
    model.position.y = 2
    draw(planes)
    const airborne = sample(0, -1)
    const fill = (hook) => {
      lane.material = new T.MeshStandardMaterial()
      lane.material.onBeforeCompile = hook
      renderer.render(scene, camera)
      return sample(0, 0)
    }
    const hall = fill(hallLight),
      garden = fill(gardenLight)
    night.value = 0
    const unlit = fill(hallLight)
    // Measure actual halo falloff on either side of a long pane. Moving
    // the floor above the light samples must occlude the glow.
    const glow = facadeGlow([
      [
        [-6, 0],
        [6, 0],
        [6, 10],
        [-6, 10],
      ],
    ])
    scene.add(glow)
    const spill = () => {
      renderer.render(scene, camera)
      return [sample(0, 0), sample(0, -0.7), sample(0, -1.8)]
    }
    const noon = spill()
    night.value = 1
    lane.material = new T.MeshStandardMaterial()
    const evening = spill()
    lane.position.y = 1
    const occluded = spill()
    return {
      front,
      behind,
      left,
      right,
      reversed,
      upper,
      day,
      taxi,
      landing,
      airborne,
      ramp,
      nearTaxi,
      hall,
      garden,
      unlit,
      noon,
      evening,
      occluded,
    }
  })
  assert.deepEqual(errors, [])
  assert.deepEqual(results.noon, [0, 0, 0])
  assert.deepEqual(results.occluded, [0, 0, 0])
  const [core, mid, edge] = results.evening
  assert(
    core > mid && mid > edge + 10 && edge < 6,
    JSON.stringify(results.evening),
  )
  assert(
    results.ramp > results.behind + 10 && results.nearTaxi > results.taxi + 50,
  )
  assert(
    results.unlit === 0 &&
      results.garden >= 90 &&
      results.hall >= 210 &&
      results.hall <= 235 &&
      results.hall > results.garden,
  )
  const {
    front,
    behind,
    left,
    right,
    reversed,
    upper,
    day,
    taxi,
    landing,
    airborne,
  } = results
  console.log('Linear pavement samples', results)
  assert(front > behind + 50 && left + 20 < right)
  assert(reversed[0] + 50 < reversed[1] && reversed[2] > reversed[3] + 20)
  for (const v of [right, upper, day, taxi, airborne])
    assert(Math.abs(v - behind) <= 1)
  assert(landing > taxi + 50)
  // Use the real UI with network feeds disabled. The guide must fit a
  // phone, support keyboard disclosure and leave the lift dialog closed.
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }))
  await page.goto(server.resolvedUrls.local[0], {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForSelector('.label')
  await page.hover('#plus')
  await page.waitForSelector('#controlTip')
  assert.equal(await page.textContent('#controlTip'), 'Zoom in')
  for (const id of ['plus', 'minus', 'north']) {
    await page.click('#' + id)
    assert.equal(await page.textContent('#mapStatus'), '')
  }
  await page.click('#tags')
  assert.equal(await page.textContent('#mapStatus'), 'Place labels hidden')
  await page.click('#tags')
  assert.equal(await page.textContent('#mapStatus'), 'Place labels shown')
  const guide = page.locator('#guide')
  for (const width of [320, 360, 390, 721, 881, 1024]) {
    await page.setViewportSize({ width, height: 660 })
    const header = await page.locator('header').boundingBox()
    for (const id of ['person', 'find']) {
      const control = await page.locator('#' + id).boundingBox()
      assert(
        header.x + header.width <= control.x ||
          header.y + header.height <= control.y,
        'Title overlaps ' + id + ' at ' + width,
      )
    }
  }
  for (const width of [360, 1024]) {
    await page.setViewportSize({ width, height: 660 })
    await page.click('#help')
    await guide.waitFor()
    assert.equal(await guide.locator('summary').count(), 4)
    for (const section of await guide.locator('details').all()) {
      const summary = section.locator('summary')
      await summary.press('Enter')
      if (!(await section.evaluate((o) => o.open))) await summary.press('Enter')
      assert(await section.evaluate((o) => o.open))
      assert(await guide.evaluate((g) => g.scrollWidth <= g.clientWidth))
    }
    assert(await guide.locator('#gateDemo').isVisible())
    assert(!(await page.locator('#liftPanel').isVisible()))
    if (width === 360) await page.keyboard.press('Escape')
    else await page.click('#close')
    await guide.waitFor({ state: 'hidden' })
  }
  console.log('Guide controls and wrapping checked at phone and desktop widths')
} finally {
  await browser?.close()
  await server.close()
}
