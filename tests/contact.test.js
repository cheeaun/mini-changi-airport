// Deterministic checks for the stylized ambient shade and pavement contrast.
// Build the campus once, then assert the shade is on the surface materials,
// reaches the control tower, and skips horizontal surfaces.
import assert from 'node:assert/strict'
import { isMain, openProbePage, withBrowser } from './harness.js'

export async function run({ browser, url }) {
  const { page, errors } = await openProbePage(browser, url)
  try {
    const report = await page.evaluate(async () => {
      const { T } = await import('/src/kit.js')
      const { castContrast, setSun } = await import('/src/lighting.js')
      const { buildCampus } = await import('/src/build-campus.js')
      const world = await buildCampus(undefined, false)
      world.group.updateMatrixWorld(true)
      const shaded = (m) =>
        m?.ambientShade === true ||
        /ambientShade|shadeSide/.test(m?.onBeforeCompile?.toString() || '')
      let standard = 0,
        shadedMeshes = 0,
        material = null
      world.group.traverse((o) => {
        if (!o.isMesh) return
        const m = o.material
        if (!m?.isMeshStandardMaterial || m.colorWrite === false) return
        standard++
        if (shaded(m)) {
          shadedMeshes++
          if (!material && /shadeSide/.test(m.onBeforeCompile.toString()))
            material = m
        }
      })
      const tower = world.group.getObjectByName('Control tower')
      let towerMeshes = 0,
        towerShaded = 0
      tower?.traverse((o) => {
        if (!o.isMesh || !o.material?.isMeshStandardMaterial) return
        if (o.material.customProgramCacheKey?.() === 'towerDots') return
        towerMeshes++
        if (shaded(o.material)) towerShaded++
      })
      if (!material) throw Error('No ambient-shade material found')
      const renderer = new T.WebGLRenderer({ antialias: false })
      const target = new T.WebGLRenderTarget(64, 64)
      renderer.setRenderTarget(target)
      const scene = new T.Scene()
      const camera = new T.OrthographicCamera(-1.2, 1.2, 0.8, -1, 0.1, 20)
      camera.position.set(0, 0.82, 5)
      camera.lookAt(0, 0.82, 0)
      const shape = new T.Shape()
      shape.moveTo(-1, -1)
      shape.lineTo(1, -1)
      shape.lineTo(1, 1)
      shape.lineTo(-1, 1)
      shape.lineTo(-1, -1)
      const wall = new T.ExtrudeGeometry(shape, {
        depth: 1.64,
        bevelEnabled: false,
      })
      wall.rotateX(-Math.PI / 2)
      const ground = new T.PlaneGeometry(2, 2)
      ground.rotateX(-Math.PI / 2)
      const control = new T.MeshStandardMaterial({ roughness: 0.78 })
      control.onBeforeCompile = castContrast
      const pixel = new Uint8Array(4)
      const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 20)
      flat.position.set(0, 5, 0)
      flat.up.set(0, 0, -1)
      flat.lookAt(0, 0, 0)
      const shoot = (geometry, mat, y) => {
        scene.clear()
        scene.add(new T.HemisphereLight(0xffffff, 0xffffff, 1.2))
        scene.add(new T.Mesh(geometry, mat))
        renderer.render(scene, camera)
        renderer.readRenderTargetPixels(
          target,
          32,
          Math.floor(((y + 0.18) / 1.8) * 64),
          1,
          1,
          pixel,
        )
        return pixel[0]
      }
      const shootFlat = (mat) => {
        scene.clear()
        scene.add(new T.HemisphereLight(0xffffff, 0xffffff, 1.2))
        scene.add(new T.Mesh(ground, mat))
        renderer.render(scene, flat)
        renderer.readRenderTargetPixels(target, 32, 32, 1, 1, pixel)
        return pixel[0]
      }

      const shade = {
        standard,
        shadedMeshes,
        towerMeshes,
        towerShaded,
        vertical: shoot(wall, material, 0.1) / shoot(wall, material, 1.5),
        horizontal: shootFlat(material) / shootFlat(control),
        plain: shoot(wall, control, 0.1) / shoot(wall, control, 1.5),
      }

      // Compare the same pavement with and without extra contrast. A small
      // elevated box casts a shadow one unit to the left of its centre.
      const contrastTarget = new T.WebGLRenderTarget(256, 256)
      renderer.setRenderTarget(contrastTarget)
      renderer.shadowMap.enabled = true
      const contrastScene = new T.Scene()
      const contrastCamera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 20)
      contrastCamera.position.y = 10
      contrastCamera.up.set(0, 0, -1)
      contrastCamera.lookAt(0, 0, 0)
      const lane = new T.Mesh(
        new T.PlaneGeometry(30, 30),
        new T.MeshStandardMaterial(),
      )
      lane.rotation.x = -Math.PI / 2
      lane.receiveShadow = true
      const sun = new T.DirectionalLight(0xffffff, 2)
      sun.position.set(10, 1, 0)
      sun.castShadow = true
      const box = new T.Mesh(new T.BoxGeometry(0.6, 0.04, 1))
      box.position.y = 0.1
      box.castShadow = true
      const hemi = new T.HemisphereLight(0xffffff, 0xffffff, 1.6)
      contrastScene.add(lane, box, sun, hemi)
      const contrastPixel = new Uint8Array(4)
      const contrastSample = (x, z) => {
        renderer.readRenderTargetPixels(
          contrastTarget,
          Math.floor(128 + x * 64),
          Math.floor(128 - z * 64),
          1,
          1,
          contrastPixel,
        )
        return contrastPixel[0]
      }
      const pavement = () => {
        renderer.render(contrastScene, contrastCamera)
        return [contrastSample(1, 0), contrastSample(-1, 0)]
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

      return { ...shade, contrast }
    })
    assert.deepEqual(errors, [])
    assert.ok(report.standard > 1000, 'too few standard meshes')
    assert.ok(
      report.shadedMeshes / report.standard > 0.8,
      `shade covers ${report.shadedMeshes}/${report.standard}`,
    )
    assert.ok(report.towerMeshes > 0, 'control tower not found')
    assert.equal(
      report.towerShaded,
      report.towerMeshes,
      'control tower meshes without shade',
    )
    assert.ok(
      report.vertical > 0.5 && report.vertical < 0.9,
      `vertical ratio ${report.vertical}`,
    )
    assert.ok(
      report.horizontal > 0.98,
      `horizontal surface shaded: ${report.horizontal}`,
    )
    assert.ok(
      report.plain > 0.98 && report.plain < 1.02,
      `plain wall ratio ${report.plain}`,
    )
    const { baseline, midday, low, off } = report.contrast
    assert.deepEqual(off, baseline)
    assert.equal(low[0], baseline[0])
    assert.equal(midday[0], baseline[0])
    assert(
      low[1] < midday[1] && midday[1] < baseline[1],
      JSON.stringify(report.contrast),
    )
    console.log(
      `shade ${report.shadedMeshes}/${report.standard}, tower ${report.towerShaded}/${report.towerMeshes}, vertical ${report.vertical.toFixed(2)}, horizontal ${report.horizontal.toFixed(2)}`,
    )
    console.log('Ambient shade and pavement contrast checked')
  } finally {
    await page.close()
  }
}

if (isMain(import.meta.url)) await withBrowser(run)
