import * as T from 'three'

// Each sample covers a 12 m square. Draw the joints into the texture so
// the renderer can filter the pattern and the joints together at a distance.
const samples = new Map()
export function stone(level, index) {
  const arrivals = level.endsWith('.l1')
  const key = index === 3 && arrivals ? 'customs' : index
  if (samples.has(key)) return samples.get(key)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const c = canvas.getContext('2d')
  let seed = 17 + index
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (colors) => colors[Math.floor(random() * colors.length)]
  const n = 16
  c.scale(512 / n, 512 / n)
  function tile(x, y, w, h, color) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
    c.strokeStyle = '#584b3c44'
    c.lineWidth = 0.025
    c.strokeRect(x, y, w, h)
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n;) {
      if (index === 0) {
        // T1. Pale polished stone with grey border strips.
        const band = y === 0 || y === 15
        tile(
          x,
          y,
          1,
          1,
          pick(
            band
              ? ['#bebcb2', '#c7c5ba']
              : ['#e7e2d2', '#ebe6da', '#dedbcc', '#ece9df'],
          ),
        )
        if (band) {
          c.fillStyle = '#958f80'
          c.fillRect(x, y === 0 ? 0.88 : y, 1, 0.12)
        }
        x++
      } else if (index === 1) {
        // T2. Offset rectangular quartzite slabs.
        const w = x === 0 && y % 2 ? 1 : Math.min(2, n - x)
        tile(
          x,
          y,
          w,
          1,
          pick(['#d6c9bc', '#d9cfc4', '#e5d9cb', '#ded5c9', '#cdc5bc']),
        )
        x += w
      } else if (index === 2) {
        // T3. Narrow continuous lines connect groups of dark squares.
        const dark = (x + 2 * Math.floor(y / 4)) % 8
        const inlay =
          (y % 4 === 0 && [0, 1, 4].includes(dark)) ||
          (y % 4 === 1 && dark === 1) ||
          (y % 4 === 3 && dark === 5)
        tile(
          x,
          y,
          1,
          1,
          inlay
            ? pick(['#47464a', '#535359', '#655c53'])
            : pick(['#ede2d0', '#efe4d3', '#e7ddce', '#ddcebb']),
        )
        if (y % 4 === 0) {
          c.fillStyle = '#524f4c'
          c.fillRect(x, y + 0.78, 1, 0.22)
        }
        x++
      } else if (key === 'customs') {
        // T4 arrivals. Mix short and long blocks of limestone colours.
        const w = Math.min(n - x, random() < 0.42 ? 2 : 1)
        tile(
          x,
          y,
          w,
          1,
          pick([
            '#f1ede3',
            '#f1ede3',
            '#e6ded0',
            '#d6cbbf',
            '#bfb6a9',
            '#a29b90',
            '#807974',
          ]),
        )
        x += w
      } else if (index === 3) {
        tile(x, y, 2, 1, pick(['#ead8bb', '#f0dfc2', '#e3d0b4', '#ecdcc3']))
        x += 2
      } else {
        // Jewel. Long, narrow bands follow the stone grain.
        const w = Math.min(n - x, 2 + Math.floor(random() * 4))
        for (let i = 0; i < 2; i++)
          tile(
            x,
            y + i / 2,
            w,
            0.5,
            pick(['#e2ccbb', '#e7dbcd', '#cbb7a5', '#f2e4d6', '#d9c8b8']),
          )
        x += w
      }
    }
  }
  if (index === 3 && !arrivals) {
    // A pale petal inlay crosses the joints in the departure hall.
    for (let y = 2; y < n; y += 4)
      for (let x = 2; x < n; x += 4) {
        c.save()
        c.translate(x, y)
        c.rotate((x + y) % 8 === 0 ? 0.68 : -0.68)
        c.beginPath()
        c.moveTo(-1.65, 0)
        c.bezierCurveTo(-0.8, -1.19, 0.8, -1.19, 1.65, 0)
        c.bezierCurveTo(0.8, 1.19, -0.8, 1.19, -1.65, 0)
        c.fillStyle = '#fffbec55'
        c.fill()
        c.strokeStyle = '#ab876b88'
        c.lineWidth = 0.05
        c.stroke()
        c.restore()
      }
  }
  const pixels = c.getImageData(0, 0, 512, 512)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const x = (i / 4) % 512,
      y = Math.floor(i / 2048)
    const phase = ((index === 4 ? x + y : y) * Math.PI) / 256
    const vein = Math.sin(
      phase * 21 + 1.4 * Math.sin(phase * 7 + Math.sin((x * Math.PI) / 64)),
    )
    const grain =
      (random() - 0.5) * 10 + vein * (index === 1 || index === 4 ? 5 : 2)
    for (let j = 0; j < 3; j++) pixels.data[i + j] += grain
  }
  c.putImageData(pixels, 0, 0)
  const texture = new T.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.colorSpace = T.SRGBColorSpace
  samples.set(key, texture)
  return texture
}
