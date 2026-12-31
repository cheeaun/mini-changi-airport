import { T, V } from './kit.js'

// Use the footprint of each real slab, including holes and partial mezzanines.
// A narrow beam can span a corner even if its centre and both ends are clear.
const indices = new WeakMap()
function headroomCells(deck) {
  const cells = new Map(),
    step = 3
  const visit = (box, fn) => {
    for (
      let x = Math.floor(box.min.x / step);
      x <= Math.floor(box.max.x / step);
      x++
    )
      for (
        let z = Math.floor(box.min.z / step);
        z <= Math.floor(box.max.z / step);
        z++
      )
        if (fn(x * 65536 + z)) return true
    return false
  }
  const mesh = deck.mesh
  mesh.updateWorldMatrix(true, false)
  const pos = mesh.geometry.attributes.position
  const point = (i) =>
    V().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
  const base = deck.group.position.y
  for (const [start, end, thickness] of deck.slabFaces) {
    for (let i = start; i < end; i += 3) {
      const a = point(i),
        b = point(i + 1),
        c = point(i + 2)
      // The first finish is 0.024 above the underside. Use the low end
      // of a sloping span as a conservative clearance for that triangle.
      const y = Math.min(a.y, b.y, c.y) - thickness
      const triangle = new T.Triangle(a.setY(0), b.setY(0), c.setY(0))
      visit(new T.Box3().setFromPoints([a, b, c]), (key) => {
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push({ triangle, y })
      })
    }
  }
  // Guards and projecting trim can extend beyond the supporting slab.
  // Reserve their actual instance footprints too, including rotated rails.
  const bounds = new T.Box3(),
    part = new T.Matrix4()
  deck.group.updateWorldMatrix(true, true)
  deck.group.children[0].traverse((o) => {
    if (!o.isInstancedMesh) return
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, part)
      bounds
        .copy(o.geometry.boundingBox)
        .applyMatrix4(part.premultiply(o.matrixWorld))
      if (bounds.max.y <= base + 0.01) continue
      const entry = { part: bounds.clone(), y: Math.min(base, bounds.min.y) }
      visit(bounds, (key) => {
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(entry)
      })
    }
  })
  return { cells, base }
}
function ceiling(deck) {
  if (indices.has(deck)) return indices.get(deck)
  const { cells, base } = headroomCells(deck),
    footprint = new T.Box3(),
    step = 3
  function visit(box, fn) {
    for (
      let x = Math.floor(box.min.x / step);
      x <= Math.floor(box.max.x / step);
      x++
    )
      for (
        let z = Math.floor(box.min.z / step);
        z <= Math.floor(box.max.z / step);
        z++
      )
        if (fn(x * 65536 + z)) return true
    return false
  }
  function limit(box) {
    if (box.max.y < base - 0.105) return Infinity
    footprint.copy(box)
    footprint.min.y = footprint.max.y = 0
    let h = Infinity
    visit(box, (key) => {
      for (const { triangle, y, part } of cells.get(key) ?? []) {
        if (
          y < h &&
          (part
            ? part.intersectsBox(box)
            : footprint.intersectsTriangle(triangle))
        )
          h = y
        if (h <= base - 0.10399) return true
      }
    })
    return h - 0.001
  }
  indices.set(deck, limit)
  return limit
}

// A selected plan is an open cut with exaggerated details. When stacked,
// trim only the portions covered by higher floors. Keep sparse edits so
// revisiting the plan restores its original buffers without rounding drift.
const variants = new WeakMap()
export function stackPlan(plan, above) {
  // Key each variant by stable level names, not by model objects. Model
  // objects hold whole floors, so using them as keys keeps old floors alive.
  const top = above.at(-1),
    topKey = top ? top.index + ':' + top.level : ''
  if (plan.stackTop === topKey) return
  plan.applyStack?.(false)
  plan.applyStack = null
  plan.stackTop = topKey
  if (!above.length) return
  // Capture original overhangs before this plan can itself be trimmed.
  // Otherwise opening L5 first can change the clearance seen from L3.
  ceiling(plan)
  if (!variants.has(plan)) variants.set(plan, new Map())
  const cache = variants.get(plan)
  if (cache.has(topKey)) {
    plan.applyStack = cache.get(topKey)
    plan.applyStack(true)
    return
  }
  const limits = above.map(ceiling)
  const lowest = above[0].group.position.y - 0.105
  const box = new T.Box3(),
    matrix = new T.Matrix4(),
    vertex = V()
  const edits = []
  function limit() {
    let h = Infinity
    for (const f of limits) {
      h = Math.min(h, f(box))
      if (h <= lowest + 0.00001) break
    }
    return h
  }
  const root = plan.group.children[0]
  root.updateWorldMatrix(true, true)
  // Animated walkers rewrite their poses every tick. Fit the entire swept
  // interval rather than editing one frame of their limb instances.
  const walkers = new Set()
  for (const { x, z, dx, dz, guest } of plan.people) {
    if (!guest) continue
    walkers.add(guest)
    box.min.set(
      Math.min(x, x + dx) - 0.1,
      plan.group.position.y,
      Math.min(z, z + dz) - 0.1,
    )
    box.max.set(
      Math.max(x, x + dx) + 0.1,
      plan.group.position.y + 0.29,
      Math.max(z, z + dz) + 0.1,
    )
    if (box.max.y <= lowest) continue
    const clearance = limit() - plan.group.position.y
    if (clearance < 0.29) {
      const size = guest.scale.y
      edits.push((lower) =>
        guest.scale.setScalar(lower ? (clearance - 0.03) / 2.14 : size),
      )
    }
  }
  function visit(o) {
    if (
      walkers.has(o) ||
      !o.visible ||
      o === plan.overhead ||
      o === plan.waterfall ||
      o === plan.slides
    )
      return
    if (!o.isMesh) {
      for (const child of o.children) visit(child)
      return
    }
    const g = o.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const changes = []
    const attr = o.isInstancedMesh ? o.instanceMatrix : g.attributes.position
    const data = attr.array
    function edit(i, n) {
      changes.push(i, data[i], n)
    }
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, matrix)
        box.copy(g.boundingBox).applyMatrix4(matrix.premultiply(o.matrixWorld))
        // A standing person is batched by body part. Test one envelope
        // at the common axis so their head and body scale together.
        if (o.parent === plan.crowd && lowest - plan.group.position.y < 0.28) {
          const j = i * 16
          const x = data[j + 12],
            z = data[j + 14],
            y = plan.group.position.y
          box.min.set(x - 0.07, y, z - 0.07)
          box.max.set(x + 0.07, y + 0.28, z + 0.07)
          const factor = (limit() - y) / 0.28
          if (factor < 1) {
            for (const k of [0, 5, 10, 13]) edit(j + k, data[j + k] * factor)
          }
          continue
        }
        if (box.max.y <= lowest) continue
        const h = limit()
        if (box.max.y <= h) continue
        const j = 16 * i
        if (box.min.y >= h) {
          // Entirely above the ceiling. Collapse to an empty primitive.
          for (let k = 0; k < 15; k++) if (data[j + k]) edit(j + k, 0)
        } else {
          const scale = (h - box.min.y) / (box.max.y - box.min.y)
          for (const k of [1, 5, 9]) edit(j + k, data[j + k] * scale)
          const bottom = box.min.y - o.matrixWorld.elements[13]
          edit(j + 13, bottom + (data[j + 13] - bottom) * scale)
        }
      }
    } else {
      // Floor surfaces and the lettering atlas are non-indexed triangle
      // lists in plan coordinates. Never mutate shared primitive geometry.
      if (g.index || g.type !== 'BufferGeometry') return
      for (let i = 0; i < attr.count; i += 3) {
        box.makeEmpty()
        for (let j = i; j < i + 3; j++)
          box.expandByPoint(
            vertex.fromBufferAttribute(attr, j).applyMatrix4(o.matrixWorld),
          )
        // A standing person is batched by body part. Test one envelope
        // at the common axis so their head and body scale together.
        if (o.parent === plan.crowd && lowest - plan.group.position.y < 0.28) {
          const j = i * 16
          const x = data[j + 12],
            z = data[j + 14],
            y = plan.group.position.y
          box.min.set(x - 0.07, y, z - 0.07)
          box.max.set(x + 0.07, y + 0.28, z + 0.07)
          const factor = (limit() - y) / 0.28
          if (factor < 1) {
            for (const k of [0, 5, 10, 13]) edit(j + k, data[j + k] * factor)
          }
          continue
        }
        if (box.max.y <= lowest) continue
        const h = limit() - o.matrixWorld.elements[13]
        for (let j = i; j < i + 3; j++) if (attr.getY(j) > h) edit(3 * j + 1, h)
      }
    }
    if (changes.length) {
      edits.push((lower) => {
        for (let j = 0; j < changes.length; j += 3)
          data[changes[j]] = changes[j + (lower ? 2 : 1)]
        attr.needsUpdate = true
      })
    }
  }
  visit(root)
  plan.applyStack = (lower) => {
    for (const apply of edits) apply(lower)
  }
  cache.set(topKey, plan.applyStack)
  plan.applyStack(true)
}
