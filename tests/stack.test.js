import { slidePoint, shortSlide } from '../src/t3.js'
import assert from 'node:assert/strict'
import { cuts } from '../src/campus.js'
import { sharedCampus } from './shared-world.js'
import { T, V } from '../src/kit.js'
import { bridgeRise } from '../src/inside.js'
globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillText() {}, fillRect() {} }),
  }),
}
const world = sharedCampus()
const matrix = new T.Matrix4(),
  box = new T.Box3(),
  vertex = V()
function eachPart(m, visit) {
  m.group.updateWorldMatrix(true, true)
  function walk(o) {
    if (!o.visible && o !== m.group) return
    if (!o.isMesh) {
      for (const child of o.children) walk(child)
      return
    }
    const g = o.geometry,
      attr = g.attributes.position
    if (o.isInstancedMesh) {
      if (!g.boundingBox) g.computeBoundingBox()
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, matrix)
        if (matrix.elements.slice(0, 12).every((n) => n === 0)) continue
        box.copy(g.boundingBox).applyMatrix4(matrix.premultiply(o.matrixWorld))
        visit(o, box, i)
      }
    } else {
      for (let i = 0; i < (g.index?.count ?? attr.count); i += 3) {
        box.makeEmpty()
        for (let j = i; j < i + 3; j++)
          box.expandByPoint(
            vertex
              .fromBufferAttribute(attr, g.index ? g.index.getX(j) : j)
              .applyMatrix4(o.matrixWorld),
          )
        visit(o, box, i)
      }
    }
  }
  walk(m.group)
}
function cells(box, fn) {
  for (let x = Math.floor(box.min.x); x <= Math.floor(box.max.x); x++)
    for (let z = Math.floor(box.min.z); z <= Math.floor(box.max.z); z++)
      if (fn(x * 65536 + z)) return true
}
function index(m) {
  const y = m.group.position.y,
    grid = new Map(),
    mesh = m.mesh
  const positions = mesh.geometry.attributes.position
  // Independently identify the rendered structural layer in the combined
  // surface mesh, including the rise on the T3 bridge.
  const point = (i) =>
    V().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
  function add(b, item) {
    cells(b, (key) => {
      if (!grid.has(key)) grid.set(key, [])
      grid.get(key).push(item)
    })
  }
  let count = 0
  eachPart(m, (o, b, i) => {
    if (o === mesh) {
      const p = [point(i), point(i + 1), point(i + 2)]
      if (
        p.every(
          (v) =>
            Math.abs(
              v.y - y + 0.08 - (m.level === 't3.l2' ? bridgeRise(v.x, v.z) : 0),
            ) < 0.00001,
        )
      ) {
        count++
        const triangle = new T.Triangle(
          ...p.map((v) => {
            v.y -= 0.024
            return v
          }),
        )
        add(b, { triangle })
      }
    } else if (b.max.y > y + 0.01) {
      add(b, {
        part: b.clone(),
        o,
        i,
        key: o.name || o.parent.name || o.geometry.type,
      })
    }
  })
  assert(count > 0)
  const beam = new T.Box3()
  return (b, slide) => {
    if (b.max.y <= y - 0.104 + 0.00001) return
    beam.copy(b)
    beam.min.y = slide ? Math.max(y - 0.105, b.min.y - 0.104) : y - 0.105
    let hit
    cells(b, (key) => {
      for (const { part, triangle, o, i, key: name } of grid.get(key) ?? []) {
        if (
          triangle ? beam.intersectsTriangle(triangle) : b.intersectsBox(part)
        ) {
          // A rotated handrail's bounding box may extend across an open
          // well. Resolve that candidate in the rail's local coordinates.
          if (slide && part && o.isInstancedMesh) {
            const inverse = new T.Matrix4()
            o.getMatrixAt(i, inverse)
            inverse.premultiply(o.matrixWorld).invert()
            const local = slide.clone()
            for (const p of [local.a, local.b, local.c]) p.applyMatrix4(inverse)
            if (!o.geometry.boundingBox.intersectsTriangle(local)) continue
          }
          hit = triangle ? 'slab' : name
          return true
        }
      }
    })
    return hit
  }
}
function slideContact(m, o, i, hit) {
  let issue
  const g = o.geometry
  const entry =
    m.level === 't3.l1'
      ? slidePoint(0)
      : m.level === 't3.b2'
        ? shortSlide(0)
        : null
  const frame = o.isInstancedMesh ? matrix : o.matrixWorld
  const point = (j) =>
    V()
      .fromBufferAttribute(g.attributes.position, g.index ? g.index.getX(j) : j)
      .applyMatrix4(frame)
  const end = o.isInstancedMesh
    ? (g.index?.count ?? g.attributes.position.count)
    : i + 3
  issue = null
  for (let j = o.isInstancedMesh ? 0 : i; j < end; j += 3) {
    const tri = new T.Triangle(point(j), point(j + 1), point(j + 2))
    const bounds = new T.Box3().setFromPoints([tri.a, tri.b, tri.c])

    const centre = bounds.getCenter(V())
    // The lip is designed to intersect the flared collar and
    // landing pad at the start, never an intermediate floor.
    if (
      entry &&
      Math.abs(centre.z - entry.z) < 0.13 &&
      Math.abs(centre.x - entry.x) < 0.18 &&
      Math.abs(centre.y - entry.y) < 0.18
    )
      continue
    issue = hit(bounds, tri)
    if (issue) break
  }
  return issue
}
// Seed a violation under a real mezzanine. This checks the detector
// independently of the corrections applied when the floor is stacked.
world.slice('L2M')
const mezz = world.decks[3]
const probe = index(mezz)
const floorY = mezz.group.position.y
const p = V(23.04, floorY, 206.43)
assert(mezz.support(p.x, p.z))
assert.equal(
  probe(
    new T.Box3(
      p.clone().add(V(-0.02, -0.28, -0.02)),
      p.clone().add(V(0.02, -0.08, 0.02)),
    ),
  ),
  'slab',
)
assert(
  !probe(
    new T.Box3(
      p.clone().add(V(-0.02, -0.28, -0.02)),
      p.clone().add(V(0.02, -0.11, 0.02)),
    ),
  ),
)
const issues = {}
const pairs = new Set()
let comparisons = 0
for (const label of cuts) {
  world.slice(label)
  for (const top of world.decks) {
    if (!top?.mesh || top.level.split('.')[1].toUpperCase() !== label) continue
    const stack = [
      top,
      ...world.lower
        .filter(({ model }) => model.index === top.index)
        .map(({ model }) => model),
    ]
    for (const [depth, m] of stack.entries()) {
      if (depth === stack.length - 1) continue
      m.update(1, 720)
      const hit = index(m)
      for (const model of stack.slice(depth + 1)) {
        pairs.add(model.level + '->' + m.level)
        comparisons++
        for (const t of depth === 0 ? [0, 2.31, 7.5] : [1]) {
          model.update(t, 720)
          eachPart(model, (o, b, i) => {
            let issue = hit(b)
            if (issue && model.slides && o.parent === model.slides) {
              issue = slideContact(m, o, i, hit)
            }
            if (!issue) return
            const name =
              model.level +
              ' -> ' +
              m.level +
              ' ' +
              (o.name ||
                o.parent.name ||
                o.parent.parent?.name ||
                o.geometry.type) +
              ' hits ' +
              issue
            const sample = (issues[name] ??= {
              count: 0,
              x: b.getCenter(V()).x.toFixed(2),
              z: b.getCenter(V()).z.toFixed(2),
            })
            sample.count++
          })
        }
      }
    }
  }
}
assert.equal(pairs.size, 72)
assert.equal(comparisons, 172)
assert.deepEqual(issues, {})
// Repeated cuts must restore the unmodified triangles and instances.
world.slice('L2')
const hall = world.decks[3]
function snapshot() {
  const buffers = [hall.mesh.geometry.attributes.position.array.slice()]
  for (const mesh of hall.group.children[0].children)
    if (mesh.isInstancedMesh) buffers.push(mesh.instanceMatrix.array.slice())
  return buffers
}
const original = snapshot()
for (let i = 0; i < 2; i++) {
  world.slice('L2M')
  const stacked = snapshot()
  assert(stacked[0].some((x, i) => x !== original[0][i]))
  assert(
    stacked.slice(1).some((a, j) => a.some((x, i) => x !== original[j + 1][i])),
  )
  world.slice('L2')
  assert.deepEqual(snapshot(), original)
}
console.log(
  pairs.size,
  'floor pairs and',
  comparisons,
  'stacked comparisons checked against slabs and fixtures',
)

// Stable variant keys must not keep old floor models alive.
world.slice('L3')
const activeModels = [
  ...world.decks,
  ...world.lower.map(({ model }) => model),
].filter(Boolean)
assert(activeModels.length > 0, 'stacked floors are present')
for (const model of activeModels)
  assert.equal(
    typeof model.stackTop,
    'string',
    model.level + ' uses a stable stack key',
  )
// The mobile cache keeps one spare floor after an empty cut.
world.setCacheLimit(1)
world.slice('L4')
world.slice('Roof')
assert(
  world.cacheLevels().length <= 1,
  'spare floor cache is bounded: ' + world.cacheLevels().join(', '),
)
// A rebuilt floor must survive disposal and become active again.
world.slice('L2')
assert(world.decks.length > 0, 'rebuilt floor is active')
console.log('Bounded floor cache and stable stack keys checked')

// A far view can skip lower floors. A later call fills them in.
world.slice('Roof')
await world.sliceChunks('L2', async () => {}, undefined, { lower: false })
assert.equal(world.lower.length, 0, 'deferred lower floors stay empty')
assert.equal(world.lowerComplete, false, 'deferred lower floors are pending')
await world.fillLower(async () => {})
assert(world.lower.length > 0, 'deferred lower floors are built')
assert.equal(world.lowerComplete, true, 'deferred lower floors complete')
console.log('Deferred lower floor builds checked')
