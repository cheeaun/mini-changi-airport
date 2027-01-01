// Offscreen pixel checks use the production shaders, with a fixed orthographic
// camera and linear render target so neither screenshots nor a clock are needed.
import assert from 'node:assert/strict'
import { mapHash, readHash } from '../src/map-hash.js'
import { chromium } from 'playwright'
import { launchOptions } from '../scripts/browser.js'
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
  browser = await chromium.launch(launchOptions)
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
  // Compare every road attribute with the result when workers are unavailable.
  await page.evaluate(async () => {
    const { buildCampus } = await import('/src/build-campus.js')
    const NativeWorker = window.Worker
    const NativeChannel = window.MessageChannel
    function buffers(world, checkBounds = false) {
      const arrays = []
      world.group.traverse((object) => {
        const attrs = object.geometry?.attributes
        if (!attrs?.lampPool) return
        const sphere = object.geometry.boundingSphere?.clone()
        object.geometry.computeBoundingSphere()
        if (checkBounds && !object.geometry.boundingSphere.equals(sphere))
          throw Error('Road bounds differ from Three.js')
        for (const key of ['position', 'color', 'normal', 'canopy', 'lampPool'])
          arrays.push(new Uint8Array(attrs[key].array.buffer))
      })
      return arrays
    }
    try {
      let received = false
      window.MessageChannel = class extends NativeChannel {
        constructor() {
          super()
          this.port1.addEventListener('message', ({ data }) => {
            if (Array.isArray(data)) received = true
          })
        }
      }
      const parallel = buffers(await buildCampus(), true)
      if (!received) throw Error('No road data from worker')
      function compare(local) {
        if (parallel.length !== 20 || local.length !== 20)
          throw Error('Missing road attributes')
        parallel.forEach((bytes, index) => {
          const other = local[index]
          if (
            bytes.length !== other.length ||
            bytes.some((b, i) => b !== other[i])
          )
            throw Error('Road attribute differs at index ' + index)
        })
      }
      // Fail each transfer in turn. Keep all markings and guardrails.
      for (const failAt of [1, 2]) {
        let attempts = 0
        window.MessageChannel = class extends NativeChannel {
          constructor() {
            super()
            const send = this.port1.postMessage.bind(this.port1)
            this.port1.postMessage = (input) => {
              if (++attempts === failAt)
                throw new DOMException(
                  'Test transfer failure',
                  'DataCloneError',
                )
              send(input)
            }
          }
        }
        compare(buffers(await buildCampus()))
        if (attempts !== failAt) throw Error('Unexpected road transfer count')
      }
      window.MessageChannel = NativeChannel
      window.Worker = class {
        constructor() {
          setTimeout(() => this.onerror?.({ preventDefault() {} }), 0)
        }
        addEventListener() {}
        removeEventListener() {}
        postMessage() {}
        terminate() {}
      }
      const started = performance.now()
      compare(buffers(await buildCampus()))
      if (performance.now() - started > 2000)
        throw Error('Slow fallback after a worker error')
      window.Worker = NativeWorker
      window.Worker = undefined
      compare(buffers(await buildCampus()))
    } finally {
      window.Worker = NativeWorker
      window.MessageChannel = NativeChannel
    }
  })
  // Sample both sides of each departure hall in the texture used by the floor.
  const patterns = await page.evaluate(async () => {
    const { floorFinish } = await import('/src/carpet.js')
    const { directory, loadDirectory } = await import('/src/directory.js')
    await loadDirectory()
    const { transit } = await import('/src/access.js')
    const { stone } = await import('/src/stone.js')
    const tiles = new Set()
    const stoneTiles = new Set()
    function sample(texture) {
      const c = texture.image.getContext('2d')
      const pixels = c.getImageData(0, 0, 512, 512).data
      const colors = []
      for (let i = 0; i < pixels.length; i += 4092) {
        if (pixels[i + 3] !== 255) throw Error('Gap in floor texture')
        colors.push(pixels[i], pixels[i + 1], pixels[i + 2])
      }
      return colors.join(',')
    }
    for (const p of directory) {
      if (p.kind !== 'immigration' || !p.level.endsWith('.l2')) continue
      const bounds = { l: p.x - 4, t: p.z - 4, w: 8, d: 8 }
      const resources = []
      const finish = floorFinish(p.level, p.index, bounds, resources)
      const c = finish.floorMask.value.image.getContext('2d')
      const sides = new Set()
      for (const sign of [-1, 1]) {
        const dx = p.index ? sign * 2.1 : 0
        const dz = p.index ? 0 : sign * 2.1
        const red = c.getImageData(40 + dx * 10, 40 + dz * 10, 1, 1).data[0]
        if (red > 127 !== transit(p.level, p.x + dx, p.z + dz))
          throw Error('Incorrect floor zone at ' + p.level)
        sides.add(red)
      }
      if (sides.size !== 2) throw Error('Missing floor boundary at ' + p.level)
      tiles.add(sample(finish.floorPattern.value))
      if (finish.gardenPattern) tiles.add(sample(finish.gardenPattern.value))
      stoneTiles.add(sample(stone(p.level, p.index)))
      resources.forEach((r) => r.dispose())
    }
    stoneTiles.add(sample(stone('jewel.l2', 4)))
    stoneTiles.add(sample(stone('t4.l1', 3)))
    return [tiles.size, stoneTiles.size]
  })
  assert.deepEqual(patterns, [5, 6])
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
    model.rotation.set(0, 0, 0)
    lane.rotation.x = -Math.PI / 2
    lane.material = new T.MeshStandardMaterial({ emissive: 0x808080 })
    const pair = vehicleLights(
      [model],
      [
        [1, 1.19, 0],
        [-1, 1.19, 0],
      ],
    )
    pair.attach(lane)
    const pairAt = (x) => {
      model.position.x = x
      pair.update()
      renderer.render(scene, camera)
      return [sample(-0.18, 0), sample(0.18, 0)]
    }
    const pairCenter = pairAt(0),
      pairPlus = pairAt(0.05),
      pairMinus = pairAt(-0.05)
    model.rotation.set(0, Math.PI, 0)
    model.position.x = 0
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
    const { valleyLight } = await import('/src/vortex.js')
    const show = { value: 0 }
    fill((shader) => {
      hallLight(shader)
      valleyLight(shader, show)
      shader.uniforms.valleyCentre.value.set(-2.5, 0)
    })
    const eveningGarden = sample(-1.5, 0)
    const eveningMall = sample(1.5, 0)
    show.value = 1
    renderer.render(scene, camera)
    const showGarden = sample(-1.5, 0)
    const showMall = sample(1.5, 0)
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

    // The opaque floor band must hide the glass at all zoom levels.
    scene.clear()
    const { panes } = await import('/src/architecture.js')
    const { Kit } = await import('/src/kit.js')
    const wall = new Kit()
    const glass = new Kit()
    glass.box(0xffffff, 0, 0, 0, 6, 1, 4)
    wall.box(0xffffff, 0, 0, 0, 6, 1, 0.5)
    panes(wall, glass)
    scene.add(wall.finish())
    for (const zoom of [0.6, 1, 1.7, 3]) {
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      if (sample(0, 0) > 0 || sample(0, 1) < 50)
        throw Error('Unstable window band at zoom ' + zoom)
    }
    camera.zoom = 1
    camera.updateProjectionMatrix()

    // Compare the same pavement with and without extra contrast. A small
    // elevated box casts a shadow one unit to the left of its centre.
    const { castContrast, setSun, trafficLight, setStreetLamps } =
      await import('/src/lighting.js')
    scene.clear()
    renderer.shadowMap.enabled = true
    const sun = new T.DirectionalLight(0xffffff, 2)
    sun.position.set(10, 1, 0)
    sun.castShadow = true
    const box = new T.Mesh(new T.BoxGeometry(0.6, 0.04, 1))
    box.position.y = 0.1
    box.castShadow = true
    lane.position.y = 0
    lane.receiveShadow = true
    lane.material = new T.MeshStandardMaterial()
    const hemi = new T.HemisphereLight(0xffffff, 0xffffff, 1.6)
    scene.add(lane, box, sun, hemi)
    const pavement = () => {
      renderer.render(scene, camera)
      return [sample(1, 0), sample(-1, 0)]
    }
    const baseline = pavement()
    lane.material = lane.material.clone()
    lane.material.onBeforeCompile = castContrast
    const compare = (warmth, direct) => {
      setSun({
        direction: sun.position.clone().normalize(),
        warmth,
        direct,
        night: 0,
      })
      return pavement()
    }
    const contrast = {
      baseline,
      midday: compare(0, 1),
      low: compare(1, 0.5),
      off: compare(1, 0),
    }
    // Dark traffic paint samples local street light, not a uniform fill.
    sun.intensity = 0
    hemi.intensity = 0.35
    lane.position.set(100, 0, 100)
    camera.position.set(100, 10, 100)
    camera.lookAt(100, 0, 100)
    setStreetLamps([[100, 1.42, 100]])
    const trafficSample = (value, x, z) => {
      night.value = value
      lane.material = new T.MeshStandardMaterial({ color: 0x264966 })
      lane.material.onBeforeCompile = trafficLight
      renderer.render(scene, camera)
      return sample(x, z)
    }
    const trafficNight = trafficSample(1, 0, 0),
      trafficFar = trafficSample(1, 1.8, 1.8),
      trafficDay = trafficSample(0, 0, 0)
    return {
      trafficNight,
      trafficFar,
      trafficDay,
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
      pairCenter,
      pairPlus,
      pairMinus,
      nearTaxi,
      hall,
      garden,
      unlit,
      noon,
      evening,
      occluded,
      contrast,
      eveningGarden,
      eveningMall,
      showGarden,
      showMall,
    }
  })
  assert.deepEqual(errors, [])
  const { baseline, midday, low, off } = results.contrast
  assert.deepEqual(off, baseline)
  assert(
    results.trafficNight >= results.trafficDay * 3 &&
      results.trafficNight >= 3 &&
      results.trafficFar < results.trafficNight * 0.6,
    JSON.stringify([
      results.trafficNight,
      results.trafficFar,
      results.trafficDay,
    ]),
  )
  assert(
    results.pairCenter.every((v) => v < results.behind * 0.95) &&
      results.pairPlus.every((v) => v < results.behind * 0.95) &&
      results.pairMinus.every((v) => v < results.behind * 0.95),
    JSON.stringify([
      results.pairCenter,
      results.pairPlus,
      results.pairMinus,
      results.behind,
    ]),
  )
  for (let i = 0; i < 2; i++)
    assert(
      Math.abs(results.pairPlus[i] - results.pairMinus[i]) < 20,
      JSON.stringify([results.pairPlus, results.pairMinus]),
    )
  assert.equal(low[0], baseline[0])
  assert.equal(midday[0], baseline[0])
  assert(
    low[1] < midday[1] && midday[1] < baseline[1],
    JSON.stringify(results.contrast),
  )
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
  assert(results.showGarden < results.eveningGarden)
  assert(results.eveningGarden < results.eveningMall)
  assert.equal(results.showMall, results.eveningMall)
  assert.equal(results.showMall, results.hall)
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
  await page.route('**/r.jina.ai/**', (route) =>
    route.fulfill({ json: { now: Date.now(), ac: [] } }),
  )
  await page.route('**/ca-appsync.lz.changiairport.com/**', (route) =>
    route.fulfill({
      json: {
        data: {
          getFlights: {
            flights: [
              {
                current_gate: 'A20',
                flight_status: 'Boarding',
                flight_number: 'SQ100',
                airport: 'Test',
                aircraft_type: null,
                display_timestamp: new Date(Date.now() + 8 * 3600000)
                  .toISOString()
                  .slice(0, 16)
                  .replace('T', ' '),
              },
            ],
          },
        },
      },
    }),
  )
  let startup
  await page.route('**/src/main.js', async (route) => {
    await page.waitForSelector('body', { state: 'attached' })
    await page.waitForSelector('header', { state: 'attached' })
    startup = await page.evaluate(() => {
      const loading = document.querySelector('#loading'),
        style = getComputedStyle(loading)
      return {
        background: getComputedStyle(document.body).backgroundColor,
        header: getComputedStyle(document.querySelector('header')).visibility,
        loading: style.display,
        loadingVisibility: style.visibility,
        loadingText: loading.textContent.trim(),
      }
    })
    const response = await route.fetch()
    const body = await response.text()
    await route.fulfill({
      response,
      body:
        body +
        '\nwindow.cameraAngles = () => [pitch, yaw]; window.mapView = () => [span, ...focus]; window.mapTarget = () => [...target]; window.mapZoom = () => zoom; window.mapLabels = () => labels' +
        `
window.lightState = () => [
  sun.shadow.autoUpdate,
  world.field.group.getObjectByName('Runway lighting').material.visible,
]
window.modelUpdates = 0
const updateModel = world.update
world.update = (...args) => {
  window.modelUpdates++
  return updateModel.apply(world, args)
}
window.panPins = (dx) => {
          const shifted = camera.clone()
          shifted.projectionMatrix.elements[12] += 2 * dx / innerWidth
          indoor.draw(shifted, 'pan' + dx, yaw, pitch, focus, span, true, false, false)
          return [...document.querySelectorAll('.pin:not([hidden])')].map(b => [
            b.title, b.getBoundingClientRect().x,
          ])
        }`,
    })
  })
  await page.goto(server.resolvedUrls.local[0], {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForSelector('.label')
  assert.equal(startup.background, 'rgb(82, 99, 118)')
  assert.equal(startup.header, 'hidden')
  assert.notEqual(startup.loading, 'none')
  assert.equal(startup.loadingVisibility, 'visible')
  assert.match(startup.loadingText, /Loading/)
  await page.waitForSelector('html:not(.loading)')
  await page.waitForFunction(() => {
    const loading = getComputedStyle(document.querySelector('#loading'))
    const fade = getComputedStyle(document.body, '::after')
    return (
      loading.display === 'none' &&
      loading.visibility === 'hidden' &&
      loading.opacity === '0' &&
      fade.visibility === 'hidden' &&
      fade.opacity === '0'
    )
  })
  const loadedTheme = await page.evaluate(() => ({
    loading: getComputedStyle(document.querySelector('#loading')).display,
    loadingVisibility: getComputedStyle(document.querySelector('#loading'))
      .visibility,
    loadingOpacity: getComputedStyle(document.querySelector('#loading')).opacity,
    fadeOpacity: getComputedStyle(document.body, '::after').opacity,
    mapAnimation: getComputedStyle(document.querySelector('#map')).animationName,
    theme: document.querySelector('meta[name="theme-color"]')?.content,
    body: getComputedStyle(document.body).backgroundColor,
    html: getComputedStyle(document.documentElement).backgroundColor,
  }))
  assert.equal(loadedTheme.loading, 'none')
  assert.equal(loadedTheme.loadingVisibility, 'hidden')
  assert.equal(loadedTheme.loadingOpacity, '0')
  assert.equal(loadedTheme.fadeOpacity, '0')
  assert.equal(loadedTheme.mapAnimation, 'page-zoom')
  assert.match(loadedTheme.theme, /^#[0-9a-f]{6}$/i)
  assert.notEqual(loadedTheme.body, 'rgba(0, 0, 0, 0)')
  assert.notEqual(loadedTheme.html, 'rgba(0, 0, 0, 0)')
  const contrast = await page.evaluate(() => {
    const wasDark = document.body.classList.contains('dark')
    document.body.classList.add('dark')
    for (const animation of document.body.getAnimations({ subtree: true }))
      if (animation instanceof CSSTransition) animation.finish()
    const ctx = document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true })
    const luminance = (color) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
      if (a < 230) throw Error('Missing panel behind text')
      const linear = (v) =>
        v < 11 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4
      return 0.05 + 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
    }
    const ratios = {}
    for (const [text, panel] of [
      ['#time', 'footer'],
      ['#time b', 'footer'],
      ['#flight', 'footer'],
      ['#query', '#find'],
      ['#levels .active'],
      ['#person'],
    ]) {
      const e = document.querySelector(text)
      const fg = luminance(getComputedStyle(e).color)
      const bg = luminance(
        getComputedStyle(panel ? document.querySelector(panel) : e)
          .backgroundColor,
      )
      ratios[text] = Math.max(fg / bg, bg / fg)
    }
    for (const label of document.querySelectorAll('.label')) {
      const style = getComputedStyle(label)
      ratios[label.textContent] =
        luminance(style.color) / luminance(style.backgroundColor)
    }
    const gatePin = document.createElement('button')
    gatePin.className = 'pin'
    gatePin.dataset.kind = 'gate'
    gatePin.textContent = 'A1'
    document.body.append(gatePin)
    const gateStyle = getComputedStyle(gatePin)
    ratios['gate pin'] = Math.max(
      luminance(gateStyle.color) / luminance(gateStyle.backgroundColor),
      luminance(gateStyle.backgroundColor) / luminance(gateStyle.color),
    )
    gatePin.remove()
    document.body.classList.toggle('dark', wasDark)
    return ratios
  })
  for (const [name, ratio] of Object.entries(contrast))
    assert(ratio >= 4.5, name + ' night contrast ' + ratio)
  const themes = await page.evaluate(() => {
    const gatePin = document.createElement('button')
    gatePin.className = 'pin'
    gatePin.dataset.kind = 'gate'
    gatePin.textContent = 'A1'
    document.body.append(gatePin)
    const wasDark = document.body.classList.contains('dark')
    document.body.classList.remove('dark')
    const read = () => {
      const style = getComputedStyle(gatePin)
      return [style.color, style.backgroundColor]
    }
    const day = read()
    document.body.classList.add('dark')
    const night = read()
    document.body.classList.toggle('dark', wasDark)
    gatePin.remove()
    return { day, night }
  })
  for (const index of [0, 1])
    assert.notEqual(themes.day[index], themes.night[index])
  await page.evaluate(async () => {
    const canvas = document.querySelector('body > canvas')
    const startTouch = new Event('touchstart', { cancelable: true })
    if (
      canvas.dispatchEvent(startTouch) ||
      getComputedStyle(canvas).userSelect !== 'none'
    )
      throw Error('A long touch can start selection on the map')
    const wheel = (deltaY, deltaMode = 0) =>
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY,
          deltaMode,
          clientX: 310,
          clientY: 260,
          cancelable: true,
        }),
      )
    const start = window.mapView()
    wheel(-5, 1)
    wheel(-80)
    const [span] = window.mapView()
    if (Math.abs(span / start[0] - Math.exp(-0.32)) > 1e-6)
      throw Error('Wheel input did not update the span immediately')
    wheel(160)
    if (window.mapView().some((v, i) => Math.abs(v - start[i]) > 1e-6))
      throw Error('Wheel events moved the zoom anchor')
    const finger = (pointerId, clientX, clientY) => ({
      pointerId,
      pointerType: 'touch',
      clientX,
      clientY,
      timeStamp: performance.now(),
    })
    const view = () => [...window.mapView(), ...window.cameraAngles()]
    const close = (a, b) => b.every((v, i) => Math.abs(a[i] - v) < 1e-6)
    canvas.onpointerdown(finger(1, 260, 260))
    canvas.onpointerdown(finger(2, 360, 260))
    canvas.onpointermove(finger(1, 210, 260))
    canvas.onpointermove(finger(2, 410, 260))
    const pinched = view()
    if (Math.abs(pinched[0] - start[0] / 2) > 1e-6)
      throw Error('Pinch did not update the span immediately')
    canvas.onpointermove(finger(1, 260, 260))
    canvas.onpointermove(finger(2, 360, 260))
    canvas.onpointercancel(finger(1, 260, 260))
    canvas.onpointercancel(finger(2, 360, 260))
    if (!close(view(), start)) throw Error('Pinch moved the zoom anchor')
    const angleStart = window.cameraAngles()
    const centre = [310, 260]
    const place = (pointerId, angle) =>
      finger(
        pointerId,
        centre[0] + 50 * Math.cos(angle),
        centre[1] + 50 * Math.sin(angle),
      )
    const beforeFit = window.mapView()
    canvas.onpointerdown(place(1, 0))
    canvas.onpointerdown(place(2, Math.PI))
    for (let i = 1; i <= 10; i++) {
      const angle = (Math.PI / 2) * (i / 10)
      canvas.onpointermove(place(1, angle))
      canvas.onpointermove(place(2, Math.PI + angle))
    }
    const [pitch, yaw] = window.cameraAngles()
    if (
      Math.abs(pitch - angleStart[0]) > 1e-6 ||
      Math.abs(yaw - angleStart[1] - Math.PI / 2) > 1e-6
    )
      throw Error('Two-finger rotation did not turn the map')
    for (let i = 9; i >= 0; i--) {
      const angle = (Math.PI / 2) * (i / 10)
      canvas.onpointermove(place(1, angle))
      canvas.onpointermove(place(2, Math.PI + angle))
    }
    const [backPitch, backYaw] = window.cameraAngles()
    const backView = window.mapView()
    if (
      Math.abs(backPitch - angleStart[0]) > 1e-6 ||
      Math.abs(backYaw - angleStart[1]) > 1e-6
    )
      throw Error('Two-finger rotation did not return to the same angle')
    if (
      Math.abs(backView[0] - beforeFit[0]) > 1e-6 ||
      backView
        .slice(1)
        .some((v, i) => Math.abs(v - beforeFit[i + 1]) > backView[0] * 0.01)
    )
      throw Error('Two-finger rotation moved the map centre')
    canvas.onpointercancel(place(1, 0))
    canvas.onpointercancel(place(2, Math.PI))
    const tiltStart = window.cameraAngles()[0]
    const beforeTilt = view()
    canvas.onpointerdown(finger(1, 260, 220))
    canvas.onpointerdown(finger(2, 360, 220))
    for (let i = 1; i <= 5; i++) {
      canvas.onpointermove(finger(1, 260, 220 + i * 10))
      canvas.onpointermove(finger(2, 360, 220 + i * 10))
    }
    const tilted = window.cameraAngles()[0]
    if (!(Math.abs(tilted - tiltStart - (50 * 0.5 * Math.PI) / 180) < 1e-6))
      throw Error('Two-finger drag did not tilt the map')
    if (!close(view().slice(0, -2), beforeTilt.slice(0, -2)))
      throw Error('Two-finger drag moved or turned the map')
    const turnStart = window.cameraAngles()[1]
    if (Math.abs(turnStart - beforeTilt.at(-1)) > 1e-6)
      throw Error('Two-finger drag changed the map angle')
    for (let i = 1; i <= 5; i++) {
      canvas.onpointermove(finger(1, 260, 270 - i * 10))
      canvas.onpointermove(finger(2, 360, 270 - i * 10))
    }
    if (Math.abs(window.cameraAngles()[0] - tiltStart) > 1e-6)
      throw Error('Tilt did not return to the same angle')
    canvas.onpointercancel(finger(1, 260, 220))
    canvas.onpointercancel(finger(2, 360, 220))
    const beforeThree = window.mapView()
    canvas.onpointerdown(finger(1, 260, 300))
    canvas.onpointerdown(finger(2, 360, 300))
    canvas.onpointerdown(finger(3, 310, 400))
    canvas.onpointercancel(finger(3, 310, 400))
    canvas.onpointermove(finger(1, 250, 300))
    canvas.onpointermove(finger(2, 350, 300))
    if (Math.abs(window.mapView()[0] - beforeThree[0]) > 1e-6)
      throw Error('Two-finger drag after three fingers changed the span')
    if (Math.abs(window.mapView()[1] - beforeThree[1]) < 1e-6)
      throw Error('Two-finger drag after three fingers did not pan')
    canvas.onpointercancel(finger(1, 250, 300))
    canvas.onpointercancel(finger(2, 350, 300))
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    )
    const test = document.createElement('button')
    document.body.append(test)
    for (const type of ['label', 'callsign', 'pin']) {
      test.className = type
      if (/transform|all/.test(getComputedStyle(test).transitionProperty))
        throw Error(type + ' has a position transition')
    }
    test.remove()
    for (const selector of [
      'header',
      '#help',
      '#share',
      '#find',
      '#levels',
      'footer',
      'aside > *',
      '.label',
    ]) {
      const opacity = Number(
        getComputedStyle(document.querySelector(selector)).opacity,
      )
      if (Math.abs(opacity - 0.8) > 0.001)
        throw Error(selector + ' idle opacity ' + opacity)
    }
    const time = getComputedStyle(document.querySelector('#time'))
    if (!parseFloat(time.paddingLeft)) throw Error('Time has no padding')
    if (
      getComputedStyle(document.querySelector('#flight'), '::before')
        .content !== 'none'
    )
      throw Error('Flight has a separator')
  })
  const jewel = page.locator('.label').filter({ hasText: /^Jewel$/ })
  const box = await jewel.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  assert.equal(
    await jewel.evaluate((b) => {
      for (const a of b.getAnimations()) a.finish()
      return getComputedStyle(b).opacity
    }),
    '1',
  )
  await page.mouse.down({ button: 'right' })
  try {
    assert.deepEqual(await jewel.boundingBox(), box)
  } finally {
    await page.mouse.up({ button: 'right' })
  }
  await page.hover('#plus')
  await page.waitForSelector('#controlTip')
  assert.equal(await page.textContent('#controlTip'), 'Zoom in')
  assert.equal(
    await page.evaluate(() => {
      const el = document.querySelector('#plus').parentElement
      for (const a of el.getAnimations({ subtree: true })) a.finish()
      return getComputedStyle(el).opacity
    }),
    '1',
  )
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
    const person = await page.locator('#person').boundingBox()
    const north = await page.locator('#north').boundingBox()
    assert(
      person.y + person.height <= north.y,
      'Traveller is not above the compass at ' + width,
    )
    assert(
      await page.locator('#person svg').count(),
      'Traveller button has no icon',
    )
    const find = await page.locator('#find').boundingBox()
    assert(
      find.x + find.width >= width - 24,
      'Search is not at the top right at ' + width,
    )
    if (width <= 720) {
      assert(!(await page.locator('#query').isVisible()), 'Search field shows')
      await page.click('#search')
      assert(await page.locator('#query').isVisible(), 'Search does not open')
      assert.equal(await page.getAttribute('#search', 'aria-expanded'), 'true')
      assert(
        (await page.locator('#find').boundingBox()).width > 200,
        'Search does not expand at ' + width,
      )
      await page.keyboard.press('Escape')
      assert(
        !(await page.locator('#query').isVisible()),
        'Search does not close',
      )
      assert.equal(await page.getAttribute('#search', 'aria-expanded'), 'false')
    } else {
      assert(await page.locator('#query').isVisible(), 'Search field hides')
    }
  }
  for (const width of [360, 1024]) {
    await page.setViewportSize({ width, height: 660 })
    await page.waitForTimeout(50)
    if (width <= 720) await page.click('#search')
    await page.fill('#query', 'Jurassic')
    await page.waitForSelector('#results button')
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('#results button')].some((button) => {
        const row = button.getBoundingClientRect()
        const meta = button.querySelector('span').getBoundingClientRect()
        return (
          button.scrollWidth > button.clientWidth ||
          meta.right > row.right + 0.5 ||
          meta.left < row.left - 0.5
        )
      }),
    )
    assert(!clipped, 'Search result clips at ' + width)
    await page.keyboard.press('ArrowDown')
    assert.equal(
      await page.getAttribute('#query', 'aria-activedescendant'),
      'search-result-0',
    )
    await page.keyboard.press('ArrowDown')
    assert.equal(
      await page.getAttribute('#query', 'aria-activedescendant'),
      'search-result-1',
    )
    assert.equal(
      await page.locator('#results [aria-selected="true"]').count(),
      1,
    )
    assert.equal(await page.getAttribute('#results', 'role'), 'listbox')
    await page.fill('#query', 'zzzzzz')
    await page.waitForFunction(
      () => document.querySelector('#results')?.textContent === 'No matches',
    )
    assert.equal(await page.getAttribute('#results', 'role'), 'status')
    assert.equal(await page.getAttribute('#query', 'aria-expanded'), 'true')
    await page.fill('#query', '')
    if (width <= 720) {
      await page.keyboard.press('Escape')
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        'search',
      )
    } else {
      await page.keyboard.press('Escape')
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        'query',
      )
      await page.locator('#query').blur()
    }
  }
  for (const width of [360, 1024]) {
    await page.setViewportSize({ width, height: 660 })
    const level = page.locator('#levels button:enabled').first()
    await level.hover()
    const tip = page.locator('#controlTip')
    await tip.waitFor()
    const button = await level.boundingBox()
    const hint = await tip.boundingBox()
    if (width === 360) assert(hint.y >= button.y + button.height)
    else assert(hint.x >= button.x + button.width)
    const l2 = page.locator('#levels button').getByText('L2', { exact: true })
    await l2.hover()
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('#levels button')]
          .find((b) => b.textContent === 'L2')
          ?.dataset.tip?.includes('T1'),
    )
    await page.mouse.move(0, 0)
    await l2.hover()
    await page.waitForFunction(() =>
      document.querySelector('#controlTip')?.textContent.includes('T1'),
    )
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
    assert.equal(
      await page.locator('#gateDemo, #departure, #arrival, #taxi').count(),
      0,
    )
    assert(!(await page.locator('#liftPanel').isVisible()))
    if (width === 360) await page.keyboard.press('Escape')
    else await page.click('#close')
    await guide.waitFor({ state: 'hidden' })
    await page.click('#flight')
    await page.click('#gateFlight')
    await page.locator('#airinfo').filter({ hasText: 'SQ100' }).waitFor()
    assert.match(await page.textContent('#airlocation'), /Position estimated/)
    const panel = await page.evaluate(() => {
      const style = (selector) =>
        getComputedStyle(document.querySelector(selector)).backgroundColor
      const controls = document
        .querySelector('.aircontrols')
        .getBoundingClientRect()
      const close = document
        .querySelector('#exitFlight')
        .getBoundingClientRect()
      return {
        panel: style('#airpanel'),
        controls: style('.aircontrols'),
        info: style('#airinfo'),
        gap: controls.right - close.right,
      }
    })
    assert.notEqual(panel.panel, 'rgba(0, 0, 0, 0)')
    assert.equal(panel.controls, 'rgba(0, 0, 0, 0)')
    assert.equal(panel.info, 'rgba(0, 0, 0, 0)')
    assert(panel.gap <= 1, 'Close button has extra space at ' + width)
    const tracked = await page.evaluate(() => [
      window.cameraAngles(),
      window.mapTarget(),
    ])
    await page.click('#flight')
    await page.waitForFunction(() => document.querySelector('#airpanel').hidden)
    assert.deepEqual(
      await page.evaluate(() => [window.cameraAngles(), window.mapTarget()]),
      tracked,
      'Leaving gate tracking moves the camera at ' + width,
    )
    await page.click('#flight')
    await page.click('#gateFlight')
    await page.locator('#airinfo').filter({ hasText: 'SQ100' }).waitFor()
    await page.click('#play')
    await page.click('#flight')
    await page.waitForSelector('#gateFlight:disabled')
    assert(await page.isDisabled('#live'))
    // Pausing stops the model. Selecting a new hour must update it once.
    const updates = await page.evaluate(async () => {
      const settle = async () => {
        for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
        return window.modelUpdates
      }
      const start = await settle()
      const idle = await settle()
      const hour = parseInt(document.querySelector('#time').textContent)
      document.querySelectorAll('#hourGrid button')[(hour + 1) % 24].click()
      return [idle - start, (await settle()) - idle]
    })
    assert.deepEqual(updates, [0, 1])
    // The sun and lamps must switch back on after a change of hour.
    for (const hour of [21, 13, 21]) {
      await page
        .locator('#hourGrid button')
        .nth(hour)
        .evaluate((b) => b.click())
      await page.waitForFunction(
        (h) => parseInt(document.querySelector('#time').textContent) === h,
        hour,
      )
      assert.deepEqual(await page.evaluate(() => window.lightState()), [
        hour === 13,
        hour === 21,
      ])
    }
    await page.click('#speed')
    await page.click('#airNow')
    await page.waitForSelector('#gateFlight:enabled')
    assert.equal(await page.innerText('#speed'), '1×')
    assert(await page.isHidden('#airNow'))
    await page.click('#exitFlight')
    await page.click('#north')
    const angles = await page.evaluate(() => window.cameraAngles())
    const height = await page.evaluate(() => window.mapTarget()[1])
    for (const name of ['T2', 'Jewel', 'Crowne Plaza', 'Airfreight Centre']) {
      await page
        .locator('.label')
        .filter({ hasText: name })
        .evaluate((b) => b.click())
      assert.deepEqual(await page.evaluate(() => window.cameraAngles()), angles)
      assert.equal(await page.evaluate(() => window.mapTarget()[1]), height)
    }
    await page.click('#home')
  }
  await page
    .locator('.label')
    .filter({ hasText: /^T2$/ })
    .evaluate((b) => b.click())
  await page.waitForFunction(() => Math.abs(window.mapView()[0] - 34) < 0.01)
  const [before, after] = await page.evaluate(() => [
    window.panPins(0),
    window.panPins(0.35),
  ])
  assert(before.length >= 3)
  assert.deepEqual(
    before.map(([name]) => name),
    after.map(([name]) => name),
  )
  for (const [i, [, x]] of before.entries())
    assert(Math.abs(after[i][1] - x - 0.35) < 0.01)
  const hash = mapHash({ x: 0, y: 2, z: 0 }, 158, 0.2, Math.PI / 4, 'Roof')
  await page.evaluate((hash) => {
    location.hash = hash
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (url) => {
          if (window.blockCopy) throw new Error('Clipboard blocked')
          window.copiedLink = url
        },
      },
    })
    Object.defineProperty(navigator, 'share', {
      value: async ({ url, files }) => {
        window.sharedLink = url
        window.sharedImage = files?.[0]
      },
    })
    Object.defineProperty(navigator, 'canShare', {
      value: () => true,
    })
  }, hash)
  await page.waitForFunction(() => Math.abs(window.mapView()[0] - 158) < 0.01)
  const count = await page.evaluate(() => history.length)
  const beforeZoom = hash
  const duringZoom = await page.evaluate(async () => {
    const start = window.mapView()[0]
    document.querySelector('#plus').click()
    while (window.mapView()[0] === start)
      await new Promise((resolve) => requestAnimationFrame(resolve))
    return location.hash
  })
  assert.equal(duringZoom, beforeZoom)
  await page.waitForFunction((start) => location.hash !== start, beforeZoom)
  assert.equal(await page.evaluate(() => history.length), count)
  const wheelStart = page.url()
  const restored = readHash(new URL(wheelStart).hash)
  const original = readHash(hash)
  assert.ok(Math.abs(restored.span - original.span / 1.4) < 0.001)
  const hashes = await page.evaluate(async () => {
    const canvas = document.querySelector('body > canvas')
    const samples = []
    for (let i = 0; i < 5; i++) {
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -20,
          clientX: innerWidth / 2,
          clientY: innerHeight / 2,
        }),
      )
      await new Promise((resolve) => requestAnimationFrame(resolve))
      samples.push(location.href)
    }
    return samples
  })
  assert.deepEqual(hashes, Array(5).fill(wheelStart))
  await page.waitForFunction((start) => location.href !== start, wheelStart)
  assert.equal(await page.evaluate(() => history.length), count)
  for (const id of ['shareSite', 'shareView']) {
    await page.click('#share')
    await page.click('#' + id)
    const url = await page.evaluate(() => window.copiedLink)
    assert.equal(
      url,
      id === 'shareSite' ? page.url().split('#')[0] : page.url(),
    )
  }
  assert.equal(await page.evaluate(() => window.sharedLink), undefined)
  await page.evaluate(() => (window.blockCopy = true))
  await page.click('#share')
  await page.click('#shareView')
  assert.equal(await page.evaluate(() => window.sharedLink), page.url())
  await page.locator('#levels button').getByText('L2', { exact: true }).click()
  await page.waitForFunction(() => location.hash.endsWith('&level=l2'))
  const floorHash = await page.evaluate(() => location.hash)
  const savedTime = Date.UTC(2026, 11, 29, 13, 15)
  await page.evaluate(
    ([hash, time]) => (location.hash = hash + '&t=' + time),
    [floorHash, savedTime],
  )
  await page.waitForFunction(() =>
    document.querySelector('#time').textContent.startsWith('21:15'),
  )
  assert.equal(
    await page.getAttribute('#play', 'aria-label'),
    'Resume simulation',
  )
  await page.waitForFunction(() => !location.hash.includes('&t='))
  await page.click('#time')
  await page.click('#now')
  await page.waitForFunction(
    () =>
      document.querySelector('#play').getAttribute('aria-label') ===
      'Pause simulation',
  )
  await page
    .locator('#levels button')
    .getByText('Roof', { exact: true })
    .click()
  await page.waitForFunction(() => /^#view=[a-z0-9]{31}$/.test(location.hash))
  const roofHash = await page.evaluate(() => location.hash)
  await page.evaluate((hash) => (location.hash = hash), floorHash)
  await page.waitForFunction(
    () => document.querySelector('#levels .active').textContent === 'L2',
  )
  await page.evaluate((hash) => (location.hash = hash), roofHash)
  await page.waitForFunction(
    () => document.querySelector('#levels .active').textContent === 'Roof',
  )
  await page.evaluate((hash) => (location.hash = hash), floorHash)
  await page.waitForFunction(
    () => document.querySelector('#levels .active').textContent === 'L2',
  )
  // All output frames must contain the original frame at the same scale on both axes.
  await page.evaluate(async () => {
    const { wallpaper } = await import('/src/share-image.js')
    const { T } = await import('/src/kit.js')
    const renderer = { getPixelRatio: () => 1, setDrawingBufferSize() {} }
    for (const right of [4, 20]) {
      const camera = new T.OrthographicCamera(-right, right, 8, -8, 1, 500)
      camera.position.set(0, 50, 50)
      camera.lookAt(0, 0, 0)
      for (const { value } of document.querySelector('#imageSize').options) {
        if (!value || value === 'screen') continue
        const [w, h] = value.split('x').map(Number)
        wallpaper(
          renderer,
          camera,
          Math.PI / 4,
          value,
          () => {
            if (
              camera.right < right ||
              camera.top < 8 ||
              Math.abs(camera.right / camera.top - w / h) > 1e-8
            )
              throw Error('Incorrect frame for ' + value)
          },
          () => {},
        )
        if (
          camera.right !== right ||
          camera.top !== 8 ||
          camera.position.z !== 50 ||
          camera.far !== 500
        )
          throw Error('Camera changed after export')
      }
    }
  })
  for (const width of [1000, 375]) {
    await page.setViewportSize({ width, height: 720 })
    const help = await page.locator('#help').boundingBox()
    const share = await page.locator('#share').boundingBox()
    assert.equal(share.width, help.width)
    assert.equal(share.height, help.height)
    assert.equal(share.x, help.x)
    // Simulate a high-density screen larger than the browser window.
    await page.evaluate(() => {
      Object.defineProperties(screen, {
        width: { configurable: true, value: innerWidth < 720 ? 390 : 1152 },
        height: { configurable: true, value: innerWidth < 720 ? 844 : 768 },
      })
      Object.defineProperty(window, 'devicePixelRatio', {
        configurable: true,
        value: 2,
      })
    })
    if (width === 375)
      await page.evaluate(() => delete HTMLAnchorElement.prototype.download)
    const shareLayout = () =>
      page.evaluate(() => {
        const box = (selector) => {
          const { x, y, width, height } = document
            .querySelector(selector)
            .getBoundingClientRect()
          return [x, y, width, height]
        }
        return {
          frame: box('#previewFrame'),
          button: box('#shareImage'),
          panel: box('#links'),
        }
      })
    const beforePreview = await page.evaluate(() => {
      document.querySelector('#share').click()
      if (!document.querySelector('#links').matches(':popover-open'))
        throw Error('Share panel did not open')
      if (!document.querySelector('#preview').hidden)
        throw Error('Preview is visible before the layout check')
      const box = (selector) => {
        const { x, y, width, height } = document
          .querySelector(selector)
          .getBoundingClientRect()
        return [x, y, width, height]
      }
      return {
        frame: box('#previewFrame'),
        button: box('#shareImage'),
        panel: box('#links'),
      }
    })
    await page.waitForSelector('#preview')
    await page.locator('#preview').evaluate((img) => img.decode())
    assert.deepEqual(await shareLayout(), beforePreview)
    assert.equal(await page.inputValue('#siteURL'), page.url().split('#')[0])
    const sharedView = await page.inputValue('#viewURL')
    assert.ok(sharedView.startsWith(page.url().split('#')[0] + '#view='))
    assert.ok(sharedView.endsWith('&level=l2'))
    const pixels = width === 1000 ? [2304, 1536] : [780, 1688]
    assert.equal(
      await page.textContent('#screenSize'),
      'Current screen · ' + pixels.join(' × '),
    )
    await page.selectOption('#imageSize', 'screen')
    await page.waitForFunction(([w, h]) => {
      const img = document.querySelector('#preview')
      return img.naturalWidth === w && img.naturalHeight === h
    }, pixels)
    assert.deepEqual(await shareLayout(), beforePreview)
    if (width === 1000) {
      await page.selectOption('#imageSize', '1080x1080')
      await page.waitForFunction(() => {
        const img = document.querySelector('#preview')
        return img.naturalWidth === 1080 && img.naturalHeight === 1080
      })
      assert.deepEqual(await shareLayout(), beforePreview)
    }
    const size = width === 1000 ? '1920x1080' : '1080x1920'
    await page.selectOption('#imageSize', size)
    await page.waitForFunction((size) => {
      const img = document.querySelector('#preview')
      return img.naturalWidth + 'x' + img.naturalHeight === size
    }, size)
    assert.deepEqual(await shareLayout(), beforePreview)
    const panel = await page.locator('#links').boundingBox()
    assert.ok(panel.x >= 0 && panel.x + panel.width <= width)
    if (width === 1000) {
      const download = page.waitForEvent('download')
      await page.click('#shareImage')
      assert.equal(
        (await download).suggestedFilename(),
        'mini-changi-airport.png',
      )
    } else {
      await page.click('#shareImage')
      assert.deepEqual(
        await page.evaluate(async () => {
          const image = await createImageBitmap(window.sharedImage)
          return [window.sharedImage.type, image.width, image.height]
        }),
        ['image/png', 1080, 1920],
      )
    }
    await page.keyboard.press('Escape')
  }
  await page.click('#share')
  await page.waitForFunction(
    () => !document.querySelector('#shareView').disabled,
  )
  assert.equal(await page.isChecked('#shareTime'), false)
  const plainView = await page.inputValue('#viewURL')
  assert.ok(plainView.endsWith('&level=l2'))
  await page.check('#shareTime')
  await page.waitForFunction(
    () =>
      !document.querySelector('#shareView').disabled &&
      document.querySelector('#viewURL').value.includes('&t='),
  )
  const timedView = await page.inputValue('#viewURL')
  const sharedTime = Number(
    new URLSearchParams(timedView.split('#')[1]).get('t'),
  )
  assert.ok(Number.isSafeInteger(sharedTime))
  await page.keyboard.press('Escape')
  await page.click('#share')
  await page.waitForFunction(
    () => !document.querySelector('#shareView').disabled,
  )
  assert.equal(await page.isChecked('#shareTime'), false)
  await page.keyboard.press('Escape')
  // The level fade must capture the complete outgoing frame, including
  // exposed lower floors, rather than only the active decks.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(
    server.resolvedUrls.local[0] +
      '#view=mlvpzqccm6dt1a02l2u2osl51ht7vdm&level=l1',
  )
  await page.waitForFunction(
    () => document.querySelector('#levels .active')?.textContent === 'L1',
    null,
    { timeout: 60000 },
  )
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll('body > canvas')].some(
        (c) => c.style.position === 'fixed' && Number(c.style.opacity) > 0,
      ),
    null,
    { timeout: 10000 },
  )
  await page.locator('#levels button').getByText('L2', { exact: true }).click()
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('body > canvas')].some(
        (c) => c.style.position === 'fixed' && Number(c.style.opacity) > 0,
      ),
    null,
    { timeout: 10000 },
  )
  const snapshot = await page.evaluate(() => {
    const layer = [...document.querySelectorAll('body > canvas')].find(
      (c) => c.style.position === 'fixed' && Number(c.style.opacity) > 0,
    )
    if (!layer) return null
    const data = layer
      .getContext('2d')
      .getImageData(0, 0, layer.width, layer.height).data
    let opaque = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] === 255) opaque++
    return { coverage: opaque / (data.length / 4), width: layer.width }
  })
  assert(snapshot && snapshot.width === 1280)
  assert(
    snapshot.coverage > 0.99,
    'Snapshot is not a full frame: ' + snapshot.coverage,
  )
  const readControlState = () =>
    page.evaluate(() => ({
      target: window.mapTarget(),
      angles: window.cameraAngles(),
      zoom: window.mapZoom(),
      level: document.querySelector('#levels .active')?.textContent,
      labels: window.mapLabels(),
    }))
  const startView = await readControlState()
  await page.click('#overview')
  await page.waitForFunction(
    () => Math.abs(window.cameraAngles()[0] - 1.53) < 0.001,
  )
  const mapViewState = await readControlState()
  assert.notDeepEqual(mapViewState, startView)
  assert.equal(mapViewState.target[2], 45)
  await page.click('#overview')
  await page.waitForFunction(
    (expected) =>
      Math.abs(window.mapZoom() - expected.zoom) < 1e-6 &&
      window
        .mapTarget()
        .every((v, i) => Math.abs(v - expected.target[i]) < 1e-6) &&
      window
        .cameraAngles()
        .every((v, i) => Math.abs(v - expected.angles[i]) < 1e-9),
    startView,
  )
  assert.deepEqual(await readControlState(), startView)
  await page.click('#home')
  await page.waitForFunction(
    () => document.querySelector('#levels .active')?.textContent === 'Roof',
  )
  const resetState = await readControlState()
  assert.notDeepEqual(resetState, startView)
  await page.click('#home')
  await page.waitForFunction(
    (expected) =>
      document.querySelector('#levels .active')?.textContent ===
        expected.level &&
      Math.abs(window.mapZoom() - expected.zoom) < 1e-6 &&
      window
        .mapTarget()
        .every((v, i) => Math.abs(v - expected.target[i]) < 1e-6) &&
      window
        .cameraAngles()
        .every((v, i) => Math.abs(v - expected.angles[i]) < 1e-9),
    startView,
  )
  assert.deepEqual(await readControlState(), startView)
  await page.click('#overview')
  await page.waitForFunction(
    () => Math.abs(window.cameraAngles()[0] - 1.53) < 0.001,
  )
  const overviewView = await readControlState()
  await page.click('#north')
  const northView = await readControlState()
  await page.click('#overview')
  await page.waitForFunction((expected) => {
    const [pitch, yaw] = window.cameraAngles()
    return (
      Math.abs(pitch - expected.angles[0]) < 1e-6 &&
      Math.abs(yaw - expected.angles[1]) < 1e-6 &&
      window
        .mapTarget()
        .every((v, i) => Math.abs(v - expected.target[i]) < 1e-6)
    )
  }, overviewView)
  await page.click('#overview')
  await page.waitForFunction(
    (expected) =>
      Math.abs(window.mapZoom() - expected.zoom) < 1e-6 &&
      window
        .cameraAngles()
        .every((v, i) => Math.abs(v - expected.angles[i]) < 1e-9),
    northView,
  )
  assert.deepEqual(await readControlState(), northView)
  console.log('Guide controls and wrapping checked at phone and desktop widths')
} finally {
  await browser?.close()
  await server.close()
}
