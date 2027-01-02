// Check floor textures, stone tiles and airline paint textures in Chrome.
import assert from 'node:assert/strict'
import { isMain, openProbePage, withBrowser } from './harness.js'

export async function run({ browser, url }) {
  const { page, errors } = await openProbePage(browser, url)
  try {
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
        if (sides.size !== 2)
          throw Error('Missing floor boundary at ' + p.level)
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
        malaysia: [
          pixel('MH', false, 0.2, 0.4),
          pixel('MH', false, 0.65, 0.15),
        ],
        jetstar: [pixel('JQ', true, 0.48, 0.5), pixel('JQ', true, 0.95, 0.1)],
      }
    })
    assert(paint.emirates[0][1] > 110 && paint.emirates[1][0] > 190)
    assert(paint.korean[0][0] + 40 < paint.korean[1][0])
    assert(paint.sq[0][0] < 60 && paint.sq[1][0] > 200)
    assert(paint.malaysia[0][0] === 255 && paint.malaysia[1][0] < 50)
    assert(paint.jetstar[0][0] < 60 && paint.jetstar[1][0] > 220)
    // Batched gate planes must keep the plane-local paint coordinates.
    const livery = await page.evaluate(async () => {
      const { T, jet } = await import('/src/kit.js')
      const { fleetBatch } = await import('/src/fleet-batch.js')
      function frame(batched) {
        const renderer = new T.WebGLRenderer({
          antialias: false,
          preserveDrawingBuffer: true,
        })
        renderer.setPixelRatio(1)
        renderer.setSize(64, 64)
        renderer.setClearColor(0x000000, 1)
        const scene = new T.Scene()
        scene.add(new T.HemisphereLight(0xffffff, 0xffffff, 3))
        const plane = jet(0x53758a, false, true)
        plane.repaint(0x53758a, 'NZ')
        plane.position.set(0, 0.11, -52)
        plane.rotation.y = Math.PI / 2
        plane.scale.setScalar(0.52)
        if (batched) {
          const root = new T.Group()
          scene.add(root)
          root.add(plane)
          plane.updateWorldMatrix(true, false)
          const batch = fleetBatch([plane], root)
          batch.sync()
        } else scene.add(plane)
        const camera = new T.OrthographicCamera(-4.5, 4.5, 4.5, -4.5, 0.1, 100)
        camera.position.set(0, 0.71, -45)
        camera.lookAt(0, 0.71, -52)
        renderer.render(scene, camera)
        const gl = renderer.getContext()
        const pixels = new Uint8Array(64 * 64 * 4)
        gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        renderer.dispose()
        return pixels
      }
      const parked = frame(true)
      const loose = frame(false)
      let changed = 0
      for (let i = 0; i < parked.length; i += 4)
        if (
          Math.abs(parked[i] - loose[i]) > 8 ||
          Math.abs(parked[i + 1] - loose[i + 1]) > 8 ||
          Math.abs(parked[i + 2] - loose[i + 2]) > 8
        )
          changed++
      return changed
    })
    assert(livery < 8, 'batched livery changed ' + livery + ' pixels')
    assert.deepEqual(errors, [])
    console.log('Floor patterns, stone tiles and airline paint checked')
  } finally {
    await page.close()
  }
}

if (isMain(import.meta.url)) await withBrowser(run)
