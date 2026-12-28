export function lerp(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  }
}
export function distance(a, b) {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z
  return Math.sqrt(x * x + y * y + z * z)
}
// Compute the exposed boundary of the road deck. Clip each longitudinal
// edge against the actual neighbouring quads, preserving the intersection
// point instead of dropping a whole length of paint at the first overlap.
export function boundary() {
  const grid = new Map(),
    faces = []
  const cell = (x, z) => Math.floor(x) * 4096 + Math.floor(z)
  function insert(vertices, path, sides, raised) {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity,
      y = 0
    for (const p of vertices) {
      l = Math.min(l, p.x)
      r = Math.max(r, p.x)
      t = Math.min(t, p.z)
      b = Math.max(b, p.z)
      y += p.y
    }
    const face = {
      seen: 0,
      vertices,
      path,
      sides,
      raised,
      y: y / vertices.length,
      l,
      r,
      t,
      b,
    }
    faces.push(face)
    for (let i = Math.floor(face.l); i <= face.r; i++)
      for (let j = Math.floor(face.t); j <= face.b; j++) {
        const id = cell(i, j)
        let bucket = grid.get(id)
        if (!bucket) {
          bucket = { path, faces: [] }
          grid.set(id, bucket)
        } else if (bucket.path !== path) bucket.path = null
        bucket.faces.push(face)
      }
  }
  // Vertices wind clockwise in XZ. Intersect a parametric segment with
  // all inward half-planes. Roads on another storey do not erase paint.
  function clip(a, b, face) {
    let start = 0,
      end = 1,
      p = face.vertices.at(-1)
    for (const q of face.vertices) {
      const dx = q.x - p.x,
        dz = q.z - p.z
      const u = (a.x - p.x) * dz - (a.z - p.z) * dx
      const v = (b.x - p.x) * dz - (b.z - p.z) * dx
      if (u < 0 && v < 0) return
      if (u < 0) start = Math.max(start, u / (u - v))
      if (v < 0) end = Math.min(end, u / (u - v))
      if (start >= end) return
      p = q
    }
    return [start, end]
  }
  function draw(stroke) {
    const loose = new Map()
    let edge = 0
    for (const face of faces) face.seen = 0
    // Reserve 27 bits for the signed Z coordinate on this map.
    const key = (p) => Math.round(p.x * 1e5) * 2 ** 27 + Math.round(p.z * 1e5)
    function mark(a, b, raised) {
      for (const p of [a, b]) {
        const id = key(p)
        if (loose.has(id)) loose.delete(id)
        else loose.set(id, { p, raised })
      }
      stroke(a, b, raised)
    }
    for (const f of faces)
      for (const i of f.sides) {
        const a = f.vertices[i],
          b = f.vertices[(i + 1) % f.vertices.length]
        const l = Math.min(a.x, b.x),
          r = Math.max(a.x, b.x),
          t = Math.min(a.z, b.z),
          h = Math.max(a.z, b.z)
        const spans = []
        // Check each face once, even if it covers several cells.
        edge++
        for (let x = Math.floor(l); x <= r; x++)
          for (let z = Math.floor(t); z <= h; z++) {
            // Only another road can cover this edge.
            const bucket = grid.get(cell(x, z))
            if (!bucket || bucket.path === f.path) continue
            for (const other of bucket.faces) {
              if (other.seen === edge) continue
              other.seen = edge
              if (
                f.path === other.path ||
                other.l > r ||
                other.r < l ||
                other.t > h ||
                other.b < t ||
                Math.abs(f.y - other.y) > 0.13
              )
                continue
              const span = clip(a, b, other)
              if (span) spans.push(span)
            }
          }
        if (!spans.length) {
          mark(a, b, f.raised)
          continue
        }
        spans.sort((a, b) => a[0] - b[0])
        let start = 0
        const emit = (end) => {
          if (end > start + 1e-5)
            mark(lerp(a, b, start), lerp(a, b, end), f.raised)
        }
        for (const [lo, hi] of spans) {
          emit(lo)
          start = Math.max(start, hi)
        }
        emit(1)
      }
    // Polygonal hub rims, tapering slip roads and sampled bends can
    // leave short seams. Stitch only local neighbours on the same deck.
    // The narrowest lane is .74, so this cannot close a road entrance.
    const pairs = []
    const ends = [...loose.values()]
    for (let i = 0; i < ends.length; i++) {
      const a = ends[i]
      for (let j = 0; j < i; j++) {
        const b = ends[j]
        if (Math.abs(a.p.y - b.p.y) > 0.045) continue
        const d = distance(a.p, b.p)
        if (d < 0.27) pairs.push({ a, b, d })
      }
    }
    for (const { a, b } of pairs.sort((a, b) => a.d - b.d)) {
      if (a.used || b.used) continue
      a.used = b.used = true
      stroke(a.p, b.p, a.raised && b.raised)
    }
  }
  return { insert, draw }
}
