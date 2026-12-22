// Compute the exposed boundary of the road deck. Clip each longitudinal
// edge against the actual neighbouring quads, preserving the intersection
// point instead of dropping a whole length of paint at the first overlap.
export function boundary() {
  const grid = new Map(),
    faces = []
  const cell = (x, z) => Math.floor(x) * 4096 + Math.floor(z)
  function insert(vertices, path, sides, raised) {
    const x = vertices.map((p) => p.x),
      z = vertices.map((p) => p.z)
    const face = {
      vertices,
      path,
      sides,
      raised,
      y: vertices.reduce((n, p) => n + p.y, 0) / vertices.length,
      l: Math.min(...x),
      r: Math.max(...x),
      t: Math.min(...z),
      b: Math.max(...z),
    }
    faces.push(face)
    for (let i = Math.floor(face.l); i <= face.r; i++)
      for (let j = Math.floor(face.t); j <= face.b; j++) {
        const id = cell(i, j)
        if (!grid.has(id)) grid.set(id, [])
        grid.get(id).push(face)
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
    const key = (p) => Math.round(p.x * 1e5) + ',' + Math.round(p.z * 1e5)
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
        const candidates = grid.get(cell((a.x + b.x) / 2, (a.z + b.z) / 2))
        // All longitudinal samples and junction chords are shorter than
        // one grid cell. Include any additional cells crossed by the edge.
        const near =
          Math.floor(l) === Math.floor(r) && Math.floor(t) === Math.floor(h)
            ? candidates
            : new Set(
                [cell(l, t), cell(l, h), cell(r, t), cell(r, h)].flatMap(
                  (id) => grid.get(id) ?? [],
                ),
              )
        for (const other of near) {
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
        spans.sort((a, b) => a[0] - b[0])
        let start = 0
        const emit = (end) => {
          if (end > start + 1e-5)
            mark(a.clone().lerp(b, start), a.clone().lerp(b, end), f.raised)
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
        const d = a.p.distanceTo(b.p)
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
