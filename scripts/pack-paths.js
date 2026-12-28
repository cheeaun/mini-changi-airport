import { triangulate, vergeMesh } from '../src/verges.js'
import { deepStrictEqual } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { digits, unpack, unpackPlans } from '../src/unpack-paths.js'

function signed(delta) {
  let text = ''
  let value = (delta << 1) ^ (delta >> 31)
  while (value >= 32) {
    text += digits[32 + (value & 31)]
    value >>>= 5
  }
  return text + digits[value]
}

// Keep integers below 2^29. Allow one bit for the difference and one for its sign.
function encode(points, width) {
  for (const precision of [0, 2, 4, 5, 6]) {
    const scale = 10 ** precision
    const exact = (x) =>
      Math.abs(x * scale) < 2 ** 29 &&
      !Object.is(x, -0) &&
      x === Math.round(x * scale) / scale
    if (!points.every((p) => p.every(exact))) continue
    let text = '~' + width + precision
    const last = [0, 0, 0]
    for (const point of points) {
      for (let axis = 0; axis < width; axis++) {
        const next = Math.round(point[axis] * scale)
        const delta = next - last[axis]
        last[axis] = next
        text += signed(delta)
      }
    }
    return text
  }
}

export function pack(value) {
  if (Object.is(value, -0)) return '~-0'
  if (typeof value === 'string' && value.startsWith('~')) return '~' + value
  if (!value || typeof value !== 'object') return value
  if (!Array.isArray(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, pack(v)]),
    )
  const width = value[0]?.length
  if (
    value.length >= 2 &&
    (width === 2 || width === 3) &&
    value.every(
      (p) => Array.isArray(p) && p.length === width && p.every(Number.isFinite),
    )
  ) {
    const text = encode(value, width)
    if (text) return text
  }
  return value.map(pack)
}

// Keep each vertex once. Store the order of the original rings separately.
// Ear clipping usually joins the two neighbors of the removed point.
export function packVerges(source) {
  const { points, indices } = triangulate(source)
  const ids = new Map(),
    xy = [],
    slopes = []
  let order = '',
    weights = '',
    run = 0,
    last = 0
  const count = points.length
  const before = new Int32Array(count),
    after = new Int32Array(count)
  for (let i = 0; i < count; i++) {
    const [x, z, w] = points[i]
    const key = points[i].join(',')
    if (!ids.has(key)) {
      ids.set(key, ids.size)
      xy.push([x, z])
      if (w === 0 || w === 1) weights += w
      else {
        weights += 'x'
        slopes.push(w)
      }
    }
    const id = ids.get(key)
    // A shared edge often repeats an entire range of vertex IDs in reverse.
    const jump = id - last
    if (run && jump !== Math.sign(run)) {
      order += signed(run)
      run = 0
    }
    if (Math.abs(jump) === 1) run += jump
    else order += signed(0) + signed(jump)
    last = id
    before[i] = i + 1
    after[i] = i - 1
  }
  if (run) order += signed(run)
  let steps = ''
  last = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2]
    const left = a !== before[b],
      right = c !== after[b]
    // The low two bits identify the neighbors that need explicit offsets.
    steps += signed((b - last) * 4 + Number(left) + 2 * Number(right))
    if (left) steps += signed(a - b)
    if (right) steps += signed(c - b)
    after[a] = c
    before[c] = a
    last = c
  }
  const text = JSON.stringify({
    xy: pack(xy),
    weights,
    order,
    count,
    slopes,
    triangles: indices.length / 3,
    steps,
  })
  const decoded = vergeMesh(JSON.parse(text))
  deepStrictEqual(decoded.points, points)
  deepStrictEqual([...decoded.indices], indices)
  return text
}

// Only change the production bundle. Keep the source maps and Node imports intact.
export function packedPaths() {
  const areasId = '\0virtual:changi-floor-areas'
  let areasCode
  return {
    name: 'changi-packed-paths',
    apply: 'build',
    enforce: 'post',
    resolveId(id) {
      if (id === 'virtual:changi-floor-areas') return areasId
    },
    load(id) {
      if (id === areasId) return areasCode
    },
    async transform(code, id) {
      if (!/\/data\/[^/]+\.json$/.test(id)) return
      const raw = await readFile(id, 'utf8')
      const source = JSON.parse(raw)
      if (id.endsWith('/floors.json')) {
        const places = {},
          areas = {}
        for (const [level, floor] of Object.entries(source)) {
          const { areas: rings, ...rest } = floor
          places[level] = rest
          areas[level] = { areas: rings }
        }
        const placesText = JSON.stringify(pack(places)),
          ringsText = JSON.stringify(pack(areas))
        deepStrictEqual(unpack(JSON.parse(placesText)), places)
        deepStrictEqual(unpack(JSON.parse(ringsText)), areas)
        areasCode = `import { unpack } from '/src/unpack-paths.js'
          export default unpack(JSON.parse(${JSON.stringify(ringsText)}))`
        return {
          code: `import { unpack } from '/src/unpack-paths.js'
            export const loadAreas = () => import('virtual:changi-floor-areas')
            export default unpack(JSON.parse(${JSON.stringify(placesText)}))`,
          map: null,
        }
      }
      if (id.endsWith('/verges.json')) {
        const text = packVerges(source)
        if (text.length >= raw.length) return
        return {
          code: `export default JSON.parse(${JSON.stringify(text)})`,
          map: null,
        }
      }
      const text = JSON.stringify(pack(source))
      if (text.length >= raw.length) return
      const plans = /\/(outlines|slabs)\.json$/.test(id)
      const decode = plans ? unpackPlans : unpack
      const fn = plans ? 'unpackPlans' : 'unpack'
      deepStrictEqual(decode(JSON.parse(text)), source)
      return {
        code: `import { ${fn} as unpack } from '/src/unpack-paths.js'
          export default unpack(JSON.parse(${JSON.stringify(text)}))`,
        map: null,
      }
    },
  }
}
