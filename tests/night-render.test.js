// Offscreen pixel checks use the production shaders, with a fixed orthographic
// camera and linear render target so neither screenshots nor a clock are needed.
import assert from 'node:assert/strict'
import { isMain, openProbePage, withBrowser } from './harness.js'

export async function run({ browser, url }) {
  const { page, errors } = await openProbePage(browser, url)
  try {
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
      lane.position.y = 0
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
      const atZoom = (zoom) => {
        camera.zoom = zoom
        camera.updateProjectionMatrix()
        renderer.render(scene, camera)
        renderer.readRenderTargetPixels(
          target,
          128,
          Math.floor(128 + 0.5 * 64 * zoom),
          1,
          1,
          pixel,
        )
        return pixel[0]
      }
      const zoomOne = atZoom(1),
        zoomTwo = atZoom(2)
      camera.zoom = 1
      camera.updateProjectionMatrix()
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

      // Dark traffic paint samples local street light, not a uniform fill.
      const { trafficLight, setStreetLamps } = await import('/src/lighting.js')
      scene.clear()
      lane.position.set(100, 0, 100)
      scene.add(lane, new T.HemisphereLight(0xffffff, 0xffffff, 0.35))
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
        zoomOne,
        zoomTwo,
        glowMesh: glow.isMesh && !glow.isPoints,
        occluded,
        eveningGarden,
        eveningMall,
        showGarden,
        showMall,
      }
    })
    assert.deepEqual(errors, [])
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
    assert.deepEqual(results.noon, [0, 0, 0])
    assert.deepEqual(results.occluded, [0, 0, 0])
    const [core, mid, edge] = results.evening
    assert(
      core > mid && mid > edge + 10 && edge < 6,
      JSON.stringify(results.evening),
    )
    assert(
      results.glowMesh && Math.abs(results.zoomTwo - results.zoomOne) <= 1,
      JSON.stringify([results.glowMesh, results.zoomOne, results.zoomTwo]),
    )
    assert(
      results.ramp > results.behind + 10 &&
        results.nearTaxi > results.taxi + 50,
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
  } finally {
    await page.close()
  }
}

if (isMain(import.meta.url)) await withBrowser(run)
