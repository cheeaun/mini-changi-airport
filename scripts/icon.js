import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

// Use the same local Three.js files for all three sizes.
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  await page.route('http://icon.local/**', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1)
    if (['three.module.js', 'three.core.js'].includes(name))
      return route.fulfill({ path: 'node_modules/three/build/' + name })
    return route.fulfill({
      contentType: 'text/html',
      body: '<title>Icon</title>',
    })
  })
  await page.goto('http://icon.local/')
  const images = await page.evaluate(async () => {
    const T = await import('/three.module.js')
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
    renderer.setSize(768, 768)
    renderer.shadowMap.enabled = true
    const scene = new T.Scene()
    // The lawn already has the map’s 45-degree turn. Match its isometric pitch.
    const camera = new T.OrthographicCamera(-6, 6, 5.15, -6.85, 1, 60)
    camera.position.set(0, 15, 15 * Math.SQRT2)
    camera.lookAt(0, 0, 0)
    const sun = new T.DirectionalLight(0xfff2d9, 2.55)
    sun.position.set(-6, 9, 5)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.normalBias = 0.025
    scene.add(sun, new T.HemisphereLight(0xe6f6ff, 0x9caac4, 1.72))

    function part(shape, color, y, x = 0, z = 0) {
      const mesh = new T.Mesh(shape, new T.MeshStandardMaterial({ color }))
      mesh.position.set(x, y, z)
      mesh.castShadow = mesh.receiveShadow = true
      scene.add(mesh)
      return mesh
    }
    function disk(y, radius, height, color, bottom = radius) {
      return part(new T.CylinderGeometry(radius, bottom, height, 48), color, y)
    }
    const ivory = 0xfff4da
    const white = 0xfffdf4
    // Compress the shaft and widen the control room for small screens.
    disk(-3.27, 1.65, 0.36, ivory)
    disk(-1.42, 1, 3.5, ivory, 1.12)
    disk(0.4, 1.7, 0.55, white, 1.05)
    disk(0.76, 2.22, 0.33, 0xf0b763)
    disk(1.51, 2.48, 1.22, 0x10405b, 2.2)
    disk(2.25, 2.68, 0.34, white)
    disk(2.55, 1.3, 0.32, ivory)
    part(new T.SphereGeometry(1.05, 24, 16), 0xffb32c, 3.35)
    disk(4.48, 0.065, 0.35, white)
    part(new T.SphereGeometry(0.18), 0xee3322, 4.69)

    for (const side of [-1, 1]) {
      part(new T.CylinderGeometry(0.15, 0.19, 1), 0x825a37, -3, side * 2.68)
      part(new T.DodecahedronGeometry(0.83), 0x359653, -2.15, side * 2.68)
    }
    for (const [y, color] of [
      [-3.77, 0x738ea0],
      [-3.55, 0x8cc564],
    ])
      part(new T.BoxGeometry(6, 0.25, 6), color, y).rotation.y = Math.PI / 4

    const detail = []
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6
      const x = Math.sin(angle)
      const z = Math.cos(angle)
      detail.push(
        part(
          new T.BoxGeometry(0.11, 3.2, 0.11),
          white,
          -1.5,
          x * 1.07,
          z * 1.07,
        ),
      )
      const bar = part(
        new T.CylinderGeometry(0.055, 0.055, 1.22),
        0x91bdca,
        1.52,
        x * 2.34,
        z * 2.34,
      )
      bar.rotation.set(0.23 * z, 0, -0.23 * x)
      detail.push(bar)
    }
    return [192, 32, 16].map((size) => {
      for (const mesh of detail) mesh.visible = size > 16
      renderer.render(scene, camera)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      const sky = ctx.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size * 0.7,
      )
      sky.addColorStop(0, '#f2fcff')
      sky.addColorStop(1, '#99d5fa')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, size, size)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(renderer.domElement, 0, 0, size, size)
      return canvas.toDataURL().split(',')[1]
    })
  })
  for (const [i, name] of ['icon', 'icon-32', 'favicon'].entries())
    await writeFile('public/' + name + '.png', Buffer.from(images[i], 'base64'))
} finally {
  await browser.close()
}
