import * as T from 'three'
import plans from '../data/access.json' with { type: 'json' }

// Repeat sizes and carpet edges are estimates.
const swatches = new Map()
const tau = 2 * Math.PI
export function swatch(index) {
  if (swatches.has(index)) return swatches.get(index)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const c = canvas.getContext('2d')
  c.scale(2, 2)
  c.fillStyle = ['#98a8bd', '#f1e6d3', '#cabea9', '#9b877d', '#788298'][index]
  c.fillRect(0, 0, 256, 256)
  function repeat(x, y, paint) {
    for (const dx of [-256, 0, 256])
      for (const dy of [-256, 0, 256]) {
        c.save()
        c.translate(x + dx, y + dy)
        paint()
        c.restore()
      }
  }
  if (index === 0) {
    // T1. Irregular gold and indigo rings on blue.
    for (const [x, y, size] of [
      [32, 45, 80],
      [161, 112, 92],
      [55, 178, 58],
      [185, 238, 46],
      [239, 159, 29],
      [91, 113, 38],
    ]) {
      repeat(x, y, () => {
        c.rotate(x / 14)
        c.scale(1, 0.82)
        const wash = c.createRadialGradient(0, 0, 0, 0, 0, size)
        wash.addColorStop(0, '#48628a')
        wash.addColorStop(1, '#60799e00')
        c.fillStyle = wash
        c.fillRect(-size, -size, size * 2, size * 2)
        for (let j = 1; j <= 12; j++) {
          c.beginPath()
          for (let i = 0; i <= 96; i++) {
            const a = (i * tau) / 96 + j * 0.3
            const r =
              ((size * j) / 12) *
              (1 +
                0.08 * Math.sin(3 * a + x) +
                0.05 * Math.sin(7 * a + j * 0.3) +
                0.021 * Math.cos(15 * a + j))
            c.lineTo(r * Math.cos(a), r * Math.sin(a))
          }
          c.strokeStyle = ['#364b77aa', '#f7e8c7bb', '#e9b764', '#44578188'][
            j % 4
          ]
          c.lineWidth = j % 4 === 2 ? 4 : 1.8
          c.stroke()
        }
      })
    }
  } else if (index === 1) {
    // T2. Soft pools of teal and ochre.
    for (const [x, y, w, h, color] of [
      [41, 45, 121, 63, '#006977'],
      [151, 176, 96, 58, '#005b62'],
      [217, 33, 72, 50, '#dc8432'],
      [33, 167, 81, 42, '#e6a563'],
      [130, 18, 51, 44, '#f0ac68'],
      [67, 77, 58, 38, '#08717b'],
      [150, 88, 45, 27, '#dc8346'],
      [116, 217, 38, 24, '#318b91'],
      [196, 160, 49, 31, '#075762'],
    ])
      repeat(x, y, () => {
        c.rotate(x / 80)
        c.scale(w, h)
        const wash = c.createRadialGradient(0, 0, 0, 0, 0, 1)
        wash.addColorStop(0, color)
        wash.addColorStop(0.48, color + 'dd')
        wash.addColorStop(1, color + '00')
        c.fillStyle = wash
        c.fillRect(-1, -1, 2, 2)
      })
  } else if (index === 2) {
    // T3. Broken lines in the two weave directions.
    for (let axis = 0; axis < 2; axis++) {
      for (let i = 0; i < 470; i++) {
        c.fillStyle = ['#f9f1df88', '#4d4b5588', '#89786388', '#48577b99'][
          i % 4
        ]
        const x = (i * 107) % 256,
          y = (i * i * 13 + i * 71) % 256
        for (const dx of [0, -256])
          c.fillRect(x + dx, y, 22 + (i % 105), i % 7 === 0 ? 3 : 1)
        if (i % 17 === 0) {
          c.fillStyle = '#453f3a99'
          c.fillRect(0, y, 256, 1.5)
          c.fillRect(0, y + 3, 256, 0.5)
        }
      }
      c.translate(256, 0)
      c.rotate(Math.PI / 2)
    }
  } else if (index === 4) {
    // Blue sprays in the Crystal Garden concourse.
    for (const [x, y] of [
      [25, 48],
      [118, 148],
      [202, 32],
      [225, 222],
    ]) {
      repeat(x, y, () => {
        for (let i = 0; i < 190; i++) {
          c.rotate(2.4)
          c.beginPath()
          c.moveTo(0, 0)
          const r = 32 + ((i * 47) % 78)
          c.quadraticCurveTo(r / 2, 4, r, 15 * Math.sin(i))
          c.strokeStyle = ['#173767bb', '#e5decaaa', '#c1d1dca0', '#4d6896bb'][
            i % 4
          ]
          c.lineWidth = 1 + (i % 3)
          c.stroke()
        }
      })
    }
  } else {
    // T4. Orchid petals with plum edges.
    for (let i = 0; i < 256; i++) {
      c.fillStyle = i % 3 ? '#f3d7b766' : '#55394455'
      c.fillRect(i, 0, 0.75, 256)
    }
    for (let x = 0; x < 256; x += 128)
      for (let y = 0; y < 256; y += 128)
        repeat(x, y, () => {
          c.rotate((x === y ? 1 : -1) * 0.23)
          for (let i = 0; i < 4; i++) {
            c.rotate(Math.PI / 2)
            c.beginPath()
            c.moveTo(0, 0)
            c.bezierCurveTo(-6, -54, 44, -71, 72, -66)
            c.bezierCurveTo(66, -22, 36, 6, 0, 0)
            c.fillStyle = i % 2 ? '#d9c5aecc' : '#ecdbc7cc'
            c.fill()
            c.lineWidth = 6
            c.strokeStyle = '#814765'
            c.stroke()
            c.lineWidth = 2
            c.strokeStyle = '#fae0c4'
            c.stroke()
          }
        })
  }
  // Warp the dye pools and rings across the repeat. Keep the short yarn
  // marks aligned with the weave on the T3 and T4 carpets.
  const source = c.getImageData(0, 0, 512, 512).data
  const pixels = c.createImageData(512, 512)
  let seed = 311
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
  const warp = [5, 15, 1, 7, 4][index]
  for (let y = 0; y < 512; y++) {
    const v = (y * tau) / 512
    const thread = noise() * 15
    for (let x = 0; x < 512; x++) {
      const u = (x * tau) / 512
      const dx =
        warp *
        (Math.sin(2 * v + Math.sin(3 * u)) + 0.45 * Math.sin(5 * v + 2 * u))
      const dy =
        warp * (Math.cos(3 * u + Math.sin(v)) + 0.35 * Math.sin(7 * u + 3 * v))
      const src =
        ((Math.round(y + dy) & 511) * 512 + (Math.round(x + dx) & 511)) * 4
      const dst = (y * 512 + x) * 4
      const fuzz = thread + noise() * 30 + ((x % 3) - 1) * 5
      for (let i = 0; i < 3; i++) pixels.data[dst + i] = source[src + i] + fuzz
      pixels.data[dst + 3] = 255
    }
  }
  c.putImageData(pixels, 0, 0)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  swatches.set(index, texture)
  return texture
}

export function zones(level) {
  return plans[level]?.zones ?? []
}

export function traceZone(c, rings) {
  c.beginPath()
  for (const ring of rings) {
    c.moveTo(...ring[0])
    for (const point of ring) c.lineTo(...point)
    c.closePath()
  }
  c.fill('evenodd')
}

// Red marks restricted areas. Green marks estimated public carpet areas.
export function floorFinish(
  level,
  index,
  extent,
  resources,
  checkpointRings = [],
) {
  const areas = zones(level)
  if (!areas.length && !checkpointRings.length) return
  const { l, t, w, d } = extent
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * 10)
  canvas.height = Math.ceil(d * 10)
  const c = canvas.getContext('2d')
  c.scale(canvas.width / w, canvas.height / d)
  c.translate(-l, -t)
  c.fillStyle = '#0f0'
  if (level === 't2.l2') {
    // The public carpet follows the garden and the Wonderfall.
    c.fillRect(7.25, -18, 1.88, 25)
  }
  if (level === 't2.l1') c.fillRect(4.1, -19, 1.6, 27)
  c.fillStyle = '#f00'
  for (const rings of areas) traceZone(c, rings)
  if (checkpointRings.length) {
    c.globalCompositeOperation = 'lighter'
    c.fillStyle = '#00f'
    for (const rings of checkpointRings) traceZone(c, rings)
    c.globalCompositeOperation = 'source-over'
  }
  const mask = new T.CanvasTexture(canvas)
  mask.flipY = false
  resources.push(mask)
  return {
    floorMask: { value: mask },
    floorBounds: { value: new T.Vector4(l, t, w, d) },
    floorPattern: { value: swatch(index) },
    carpetRepeat: { value: [1.6, 2.4, 1.6, 2.1][index] },
    ...(level === 't3.l2' && { gardenPattern: { value: swatch(4) } }),
    carpeted: { value: /\.(l2|l2m|l3)$/.test(level) ? 1 : 0 },
  }
}
