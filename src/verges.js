import { ShapeUtils, Vector2 } from 'three'
import { readDeltas, unpack } from './unpack-paths.js'

// Use the same triangles in the production build and the development server.
export function triangulate(verges) {
  const points = [],
    indices = []
  for (const rings of verges) {
    const path = rings.map((r) => r.map(([x, z]) => new Vector2(x, z)))
    const offset = points.length
    for (const ring of rings) for (const p of ring) points.push(p)
    for (const [a, b, c] of ShapeUtils.triangulateShape(path[0], path.slice(1)))
      indices.push(offset + a, offset + b, offset + c)
  }
  return { points, indices }
}

export function vergeMesh(data) {
  if (Array.isArray(data)) return triangulate(data)
  const { xy, weights, slopes, order, count, triangles, steps } = data
  const vertices = unpack(xy)
  let slope = 0
  for (let i = 0; i < vertices.length; i++)
    vertices[i].push(weights[i] === 'x' ? slopes[slope++] : Number(weights[i]))
  const points = []
  const next = readDeltas(order)
  let id = 0
  // A signed run follows consecutive IDs. Zero introduces a single jump.
  for (let run = next(); run !== undefined; run = next()) {
    if (run === 0) {
      id += next()
      points.push(vertices[id])
    } else {
      for (let j = 0; j < Math.abs(run); j++) {
        id += Math.sign(run)
        points.push(vertices[id])
      }
    }
  }

  // Each triangle removes its middle vertex from the ring. Follow its
  // neighbors unless the stored flags specify a different connection.
  const before = new Int32Array(count),
    after = new Int32Array(count)
  for (let i = 0; i < count; i++) {
    before[i] = i + 1
    after[i] = i - 1
  }
  const read = readDeltas(steps)
  const indices = new Uint32Array(triangles * 3)
  let last = 0
  for (let i = 0; i < triangles; i++) {
    const mask = read()
    const b = last + (mask >> 2)
    const a = mask & 1 ? b + read() : before[b]
    const c = mask & 2 ? b + read() : after[b]
    indices[3 * i] = a
    indices[3 * i + 1] = b
    indices[3 * i + 2] = c
    after[a] = c
    before[c] = a
    last = c
  }
  return { points, indices }
}
