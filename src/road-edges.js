import { boundary, distance, lerp } from './edges.js'
import { pavement } from './pavement.js'
import { alongKerb } from './frontage.js'
import { heights } from './grade.js'
import { spatialGrid } from './spatial.js'

export function roadIndex(clearance = 1) {
  const grid = spatialGrid(1.5)
  const spans = []
  function add(a, u, v, r, path) {
    const span = { a, u, v, length2: u * u + v * v, path, r }
    spans.push(span)
    const reach = span.r + clearance
    grid.add(
      span,
      Math.min(a.x, a.x + u) - reach,
      Math.min(a.z, a.z + v) - reach,
      Math.max(a.x, a.x + u) + reach,
      Math.max(a.z, a.z + v) + reach,
    )
  }
  function onRoad(x, z, except, y, margin = 0.13) {
    const nearby = Math.abs(margin) <= clearance ? grid.at(x, z) : spans
    const continuation = except?.continuation
    for (const { a, u, v, length2, path, r } of nearby) {
      const dx = x - a.x,
        dz = z - a.z
      const radius = Math.abs(r + margin)
      if (
        Math.abs(dx) > Math.abs(u) + radius ||
        Math.abs(dz) > Math.abs(v) + radius ||
        (y !== undefined && Math.abs(a.y - y) > 0.225) ||
        (except && except === path) ||
        continuation?.has(path)
      )
        continue
      const f = (dx * u + dz * v) / length2
      if (except && margin < 0 && (f < 0 || f > 1)) continue
      const t = Math.max(0, Math.min(1, f))
      if ((dx - t * u) ** 2 + (dz - t * v) ** 2 < radius ** 2) return true
    }
    return false
  }

  function data() {
    const array = new Float64Array(spans.length * 6)
    let i = 0
    for (const { a, u, v, r } of spans) {
      array[i++] = a.x
      array[i++] = a.y
      array[i++] = a.z
      array[i++] = u
      array[i++] = v
      array[i++] = r
    }
    return array
  }
  return { add, onRoad, data }
}
export function triangles(getColor, indexed = false) {
  let positions = new Float32Array(1024 * 9)
  let colors = indexed
    ? new Uint8Array(positions.length / 3)
    : new Float32Array(positions.length)
  let offset = 0
  const palette = new Map()
  function tri(a, b, c, tint) {
    if (offset === positions.length) {
      const next = new Float32Array(offset * 2)
      next.set(positions)
      positions = next
      const tints = new colors.constructor(colors.length * 2)
      tints.set(colors)
      colors = tints
    }
    positions[offset] = a.x
    positions[offset + 1] = a.y
    positions[offset + 2] = a.z
    positions[offset + 3] = b.x
    positions[offset + 4] = b.y
    positions[offset + 5] = b.z
    positions[offset + 6] = c.x
    positions[offset + 7] = c.y
    positions[offset + 8] = c.z
    if (!palette.has(tint)) palette.set(tint, getColor(tint))
    const color = palette.get(tint)
    if (indexed) {
      const i = offset / 3
      colors[i] = colors[i + 1] = colors[i + 2] = color
      offset += 9
      return
    }
    for (let i = 0; i < 3; i++) {
      colors[offset++] = color.r
      colors[offset++] = color.g
      colors[offset++] = color.b
    }
  }
  function quad(a, b, c, d, tint) {
    tri(a, b, c, tint)
    tri(a, c, d, tint)
  }

  function data(base) {
    if (!base)
      return {
        position: positions.slice(0, offset),
        color: colors.slice(0, indexed ? offset / 3 : offset),
      }
    const position = new Float32Array(base.length + offset)
    position.set(base)
    position.set(positions.subarray(0, offset), base.length)
    return {
      position,
      edgeColor: colors.slice(0, indexed ? offset / 3 : offset),
    }
  }
  return { tri, quad, data }
}

const guardSide = 0xbac8c9,
  guardBack = 0xd5deda
export const edgeTints = [guardSide, guardBack]

export function drawEdges(
  outline,
  elevated,
  surface,
  onRoad,
  white,
  observeEdge,
) {
  function edge(a, b, quad) {
    const d = { x: b.x - a.x, z: b.z - a.z },
      length = Math.hypot(d.x, d.z)
    if (length < 1e-8) return
    const nx = d.z / length,
      nz = -d.x / length
    // Stroke on the exposed perimeter. A small overlap closes the bevel
    // between adjacent strokes without extending across a slip lane.
    function strip(u, y, v, h, tint, pad = 0.004) {
      const pt = (p, x, dy, e) => ({
        x: p.x + nx * x - nz * e,
        y: p.y + dy,
        z: p.z + nz * x + nx * e,
      })
      quad(
        pt(a, u, y, -pad),
        pt(b, u, y, pad),
        pt(b, v, h, pad),
        pt(a, v, h, -pad),
        tint,
      )
    }
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2
    const guard =
      Math.min(a.y, b.y) > heights.L1 + 0.12 &&
      !alongKerb(x, z) &&
      !onRoad(x, z, undefined, (a.y + b.y) / 2, -0.234) &&
      !onRoad(a.x, a.z, undefined, a.y, -0.234) &&
      !onRoad(b.x, b.z, undefined, b.y, -0.234)
    if (guard) {
      strip(0.022, -0.01, 0.022, 0.087, guardSide)
      strip(0.022, 0.087, -0.031, 0.087, white, 0.009)
      strip(-0.031, 0.087, -0.031, -0.03, guardBack)
    } else {
      strip(0.006, 0.004, 0.035, 0.004, white, 0.008)
    }
    return guard
  }
  function stroke(a, b, raised) {
    // Clip only the corner entering the turning lane. A rejected endpoint
    // must not erase the exposed remainder of a guardrail.
    if (
      Math.min(a.y, b.y) > 0.35 &&
      distance(a, b) > 0.023 &&
      [a, b].some((p) => onRoad(p.x, p.z, undefined, p.y, -0.234))
    ) {
      const mid = lerp(a, b, 0.5)
      stroke(a, mid, raised)
      stroke(mid, b, raised)
      return
    }
    const guard = edge(a, b, raised ? elevated : surface)
    observeEdge?.(a, b, raised, guard)
  }
  outline.draw(stroke)
}

// Keep full precision until the worker has clipped all the road edges.
export function recordFaces() {
  const ids = new Map()
  let buffer = new Float64Array(16384),
    i = 0
  function insert(points, path, sides, raised) {
    if (!ids.has(path)) ids.set(path, ids.size)
    if (i + 4 + sides.length + points.length * 3 > buffer.length) {
      const next = new Float64Array(buffer.length * 2)
      next.set(buffer)
      buffer = next
    }
    buffer[i++] = ids.get(path)
    buffer[i++] = Number(raised)
    buffer[i++] = points.length
    buffer[i++] = sides.length
    for (const side of sides) buffer[i++] = side
    for (const p of points) {
      buffer[i++] = p.x
      buffer[i++] = p.y
      buffer[i++] = p.z
    }
  }
  return { insert, data: () => buffer.slice(0, i) }
}

export function clipEdges({ faces, colors, white }, onRoad) {
  const outline = boundary()
  let i = 0
  while (i < faces.length) {
    const path = faces[i++],
      raised = !!faces[i++],
      count = faces[i++],
      n = faces[i++]
    const sides = []
    for (let j = 0; j < n; j++) sides.push(faces[i++])
    const points = []
    for (let j = 0; j < count; j++)
      points.push({ x: faces[i++], y: faces[i++], z: faces[i++] })
    outline.insert(points, path, sides, raised)
  }
  const edges = Array.from({ length: 2 }, () =>
    triangles((tint) => colors[tint], true),
  )
  drawEdges(outline, edges[0].quad, edges[1].quad, onRoad, white)
  return edges
}

export function finishDecks(edges, decks) {
  return decks.map((deck, i) => {
    const data = edges[i].data(deck.position)
    return { ...data, ...pavement(data.position, deck.lamps) }
  })
}
