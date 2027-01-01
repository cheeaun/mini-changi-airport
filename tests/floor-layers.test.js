import assert from 'node:assert/strict'
import { bridgeRise, interior, levels } from '../src/inside.js'
import { floorFinish } from '../src/carpet.js'
import { XRAY_SLAB_HEIGHT } from '../src/xray.js'
import map from '../data/geography.json' with { type: 'json' }

const finishHeight = (level) => (level.endsWith('.l1') ? 0.009 : 0)
const FLOOR_CEILING = 0.03 // The lowest raised floor feature is a shop platform at 0.032.

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
    style: {},
  }),
}

function clipPoly(a, b) {
  let sum = 0
  for (let i = 0, j = b.length - 1; i < b.length; j = i++)
    sum += b[j][0] * b[i][1] - b[i][0] * b[j][1]
  const clip = sum > 0 ? b : [...b].reverse()
  let out = a
  for (let i = 0; i < clip.length && out.length; i++) {
    const p = clip[i],
      q = clip[(i + 1) % clip.length]
    const side = (pt) =>
      (q[0] - p[0]) * (pt[1] - p[1]) - (q[1] - p[1]) * (pt[0] - p[0])
    const next = []
    for (let j = 0; j < out.length; j++) {
      const c = out[j],
        d = out[(j + 1) % out.length]
      const sc = side(c),
        sd = side(d)
      if (sc >= 0) next.push(c)
      if (sc >= 0 !== sd >= 0) {
        const t = sc / (sc - sd)
        next.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t])
      }
    }
    out = next
  }
  return out
}
function polyArea(p) {
  let sum = 0
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    sum += p[j][0] * p[i][1] - p[i][0] * p[j][1]
  return Math.abs(sum) / 2
}
function clipArea(a, b) {
  const out = clipPoly(a, b)
  return out.length >= 3 ? polyArea(out) : 0
}
function inTriangle(p, tri) {
  const [a, b, c] = tri
  const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1])
  const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1])
  const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1])
  return !(
    (d1 < -1e-7 || d2 < -1e-7 || d3 < -1e-7) &&
    (d1 > 1e-7 || d2 > 1e-7 || d3 > 1e-7)
  )
}

function horizontalTriangles(mesh) {
  const pos = mesh.geometry.attributes.position
  const col = mesh.geometry.attributes.color
  const tris = []
  for (let t = 0; t < pos.count / 3; t++) {
    const y = [0, 1, 2].map((k) => pos.getY(t * 3 + k))
    if (Math.abs(y[0] - y[1]) > 1e-6) continue
    if (Math.abs(y[0] - y[2]) > 1e-6) continue
    const pts = [0, 1, 2].map((k) => [pos.getX(t * 3 + k), pos.getZ(t * 3 + k)])
    const xs = pts.map((p) => p[0]),
      zs = pts.map((p) => p[1])
    const area =
      Math.abs(
        (xs[1] - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (zs[1] - zs[0]),
      ) / 2
    if (area < 1e-7) continue
    tris.push({
      id: tris.length,
      y: y[0],
      pts,
      color: [col.getX(t * 3), col.getY(t * 3), col.getZ(t * 3)]
        .map((v) => v.toFixed(2))
        .join(','),
      bb: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)],
    })
  }
  return tris
}

let levelsChecked = 0
for (const [index, list] of levels.entries())
  for (const level of list) {
    const m = interior(index, level)
    const top = finishHeight(level)
    assert(
      top + 1e-4 < XRAY_SLAB_HEIGHT,
      level + ' floor finish exceeds the X-ray slab band',
    )
    // A floor has one walkable surface. Flat finishes live in the finish
    // shader or in decal meshes, not in overlapping raised plates.
    const horizontal = horizontalTriangles(m.mesh).filter((t) => t.y >= 0)
    const low = horizontal.filter((t) => t.y < FLOOR_CEILING)
    assert(low.length, level + ' has no floor surface')
    for (const t of low)
      assert(
        Math.abs(t.y - top) < 1e-5,
        level + ' floor layer at ' + t.y.toFixed(4),
      )
    const grid = new Map(),
      cell = 2
    for (const t of horizontal) {
      for (
        let gx = Math.floor(t.bb[0] / cell);
        gx <= Math.floor(t.bb[1] / cell);
        gx++
      )
        for (
          let gz = Math.floor(t.bb[2] / cell);
          gz <= Math.floor(t.bb[3] / cell);
          gz++
        ) {
          const key = gx * 65536 + gz
          if (!grid.has(key)) grid.set(key, [])
          grid.get(key).push(t)
        }
    }
    const seen = new Set(),
      count = horizontal.length
    for (const bucket of grid.values())
      for (let i = 0; i < bucket.length; i++)
        for (let j = i + 1; j < bucket.length; j++) {
          const a = bucket[i],
            b = bucket[j]
          if (a.color === b.color) continue
          if (Math.abs(a.y - b.y) >= 0.015) continue
          const id = a.id < b.id ? a.id * count + b.id : b.id * count + a.id
          if (seen.has(id)) continue
          seen.add(id)
          if (
            a.bb[1] <= b.bb[0] ||
            b.bb[1] <= a.bb[0] ||
            a.bb[3] <= b.bb[2] ||
            b.bb[3] <= a.bb[2]
          )
            continue
          assert(
            clipArea(a.pts, b.pts) < 1e-4,
            level +
              ' close floor surfaces ' +
              a.y.toFixed(4) +
              ' and ' +
              b.y.toFixed(4),
          )
        }
    const decals = m.decals ?? []
    assert.equal(decals.length, 2, level + ' floor decal layers')
    const fill = decals.find((d) => d.name === 'Floor finishes')
    const line = decals.find((d) => d.name === 'Floor markings')
    assert(fill && line, level + ' floor decal meshes')
    for (const decal of decals) {
      const material = decal.material
      assert(material.transparent, level + ' decal must blend')
      assert(
        material.opacity > 0 && material.opacity < 1,
        level + ' decal must be slightly transparent',
      )
      assert.equal(material.depthWrite, false, level + ' decal depth write')
      assert(material.polygonOffset, level + ' decal polygon offset')
      assert(material.polygonOffsetUnits < 0, level + ' decal offset direction')
      assert(
        material.polygonOffsetFactor < 0 || material.polygonOffsetUnits <= -64,
        level + ' decal depth bias',
      )
      assert(decal.renderOrder < 0, level + ' decal renders after glass')
      const pos = decal.geometry.attributes.position
      assert(pos.count > 0, level + ' empty decal')
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i)
        const expected = top + (level === 't3.l2' ? bridgeRise(x, z) : 0)
        assert(
          Math.abs(y - expected) < 1e-5,
          level + ' decal height ' + y + ' at ' + x + ',' + z,
        )
      }
    }
    assert(
      fill.material.polygonOffsetUnits > line.material.polygonOffsetUnits,
      level + ' markings must sit above floor finishes',
    )
    assert(fill.renderOrder < line.renderOrder, level + ' decal draw order')
    levelsChecked++
  }
assert.equal(levelsChecked, 29, 'checked every mapped floor')

// Exterior roads, aprons, runways and their painted lines use the same
// layered decal model as interior floors.
{
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ fillRect() {}, fillText() {} }),
      style: {},
    }),
  }
  const { campus } = await import('../src/campus.js')
  const world = campus()
  world.slice('Roof')
  const fieldObj = world.field
  const field = fieldObj.group
  field.updateMatrixWorld(true)
  const units = (mesh) =>
    mesh.material?.polygonOffset ? mesh.material.polygonOffsetUnits : 0
  const named = (name) => field.getObjectByName(name)
  function checkDecalPair(mesh, label) {
    assert(mesh, label + ' missing')
    assert(units(mesh) <= -8, label + ' base depth layer')
    const marks = mesh.userData.marks
    assert(marks && marks.material.polygonOffset, label + ' markings decal')
    assert(units(marks) <= -64, label + ' markings depth bias')
    assert(units(marks) < units(mesh), label + ' markings above base')
    assert(marks.geometry.attributes.position.count > 0, label + ' empty marks')
  }
  const surface = named('Surface pavement')
  checkDecalPair(surface, 'Surface pavement')
  assert(surface.userData.marks.geometry.attributes.canopy)
  assert(surface.userData.marks.geometry.attributes.lampPool)
  const viaduct = named('Departure viaducts').children.find(
    (o) => o.isMesh && o.geometry.attributes.lampPool,
  )
  checkDecalPair(viaduct, 'Departure viaducts')
  checkDecalPair(named('Taxiway pavement'), 'Taxiway pavement')
  const runway = []
  field.traverse(
    (o) => o.isMesh && o.name === 'Runway pavement' && runway.push(o),
  )
  const paint = runway.find((o) => o.geometry.type === 'PlaneGeometry')
  const strip = runway.find((o) => o.geometry.type === 'BoxGeometry')
  assert(paint && units(paint) <= -64, 'runway paint depth bias')
  assert(units(paint) < units(strip), 'runway paint above strip')
  // The paint must move with the lights at the displaced threshold.
  const T = await import('three')
  const keys = []
  for (const mesh of fieldObj.ground.children) {
    if (!mesh.isInstancedMesh || mesh.geometry.type !== 'PlaneGeometry')
      continue
    const m = new T.Matrix4()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      const e = m.elements
      if (
        Math.abs(e[13] - 0.213) < 0.0001 &&
        Math.abs(e[0] - 0.25) < 0.0001 &&
        Math.abs(e[10] - 6) < 0.0001
      )
        keys.push([e[12], e[14]])
    }
  }
  for (const [[x, z], [u, v]] of map.runways) {
    const cluster = keys.filter(([a]) => Math.abs(a - x) < 3)
    assert.equal(cluster.length, 24)
    for (const threshold of [z + 4 + (x < 0 ? 74 : 0), v - 4])
      assert.equal(
        cluster.filter(([, b]) => Math.abs(b - threshold) < 0.01).length,
        12,
      )
  }
  let painted = 0
  const ground = named('Stand paint')
  assert(ground, 'Stand paint missing')
  ground.traverse((o) => {
    if (!o.isMesh || o.geometry.type !== 'PlaneGeometry') return
    assert(units(o) <= -64, 'stand paint decal offset')
    painted++
  })
  assert(painted > 0, 'stand paint planes')
  painted = 0
  fieldObj.ground.traverse((o) => {
    if (!o.isMesh || !o.isInstancedMesh) return
    if (o.geometry.type !== 'PlaneGeometry') return
    assert(units(o) <= -64, 'Kit paint/stroke decal offset')
    painted++
  })
  assert(painted > 0, 'Kit paint planes')

  // Every visible horizontal exterior layer with a different colour must
  // either sit far enough above the lower layer or carry a stronger
  // negative polygon offset than it.
  const triangles = []
  const color = new T.Color()
  function collect(mesh, matrix, instanceColor) {
    const pos = mesh.geometry.attributes.position
    if (!pos) return
    const col = mesh.geometry.attributes.color
    const layerUnits = units(mesh)
    const materialColor = mesh.material?.color?.getHexString?.() || ''
    for (let t = 0; t < pos.count / 3; t++) {
      const p = [0, 1, 2].map((k) =>
        new T.Vector3()
          .fromBufferAttribute(pos, t * 3 + k)
          .applyMatrix4(matrix),
      )
      if (Math.abs(p[0].y - p[1].y) > 1e-4) continue
      if (Math.abs(p[0].y - p[2].y) > 1e-4) continue
      const a = p[1].clone().sub(p[0]),
        b = p[2].clone().sub(p[0])
      const ny = a.z * b.x - a.x * b.z
      if (ny <= 1e-9) continue
      const area = Math.abs(ny) / 2
      if (area < 1e-6) continue
      const xs = p.map((q) => q.x),
        zs = p.map((q) => q.z)
      let tint = instanceColor
      if (!tint && col)
        tint = [col.getX(t * 3), col.getY(t * 3), col.getZ(t * 3)]
          .map((v) => +v.toFixed(2))
          .join(',')
      if (!tint) tint = materialColor
      triangles.push({
        id: triangles.length,
        y: p[0].y,
        pts: [
          [xs[0], zs[0]],
          [xs[1], zs[1]],
          [xs[2], zs[2]],
        ],
        bb: [
          Math.min(...xs),
          Math.max(...xs),
          Math.min(...zs),
          Math.max(...zs),
        ],
        tint,
        units: layerUnits,
        name: mesh.name || mesh.parent?.name || '',
      })
    }
  }
  const item = new T.Matrix4()
  function collectRoot(root) {
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return
      let p = o
      while (p) {
        if (!p.visible) return
        p = p.parent
      }
      if (o.isInstancedMesh) {
        if (
          !['PlaneGeometry', 'ExtrudeGeometry'].includes(o.geometry.type) &&
          o.name !== 'Runway pavement'
        )
          return
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, item)
          const matrix = new T.Matrix4().multiplyMatrices(o.matrixWorld, item)
          let instanceColor = ''
          if (o.instanceColor) {
            o.getColorAt(i, color)
            instanceColor = color.getHexString()
          }
          collect(o, matrix, instanceColor)
        }
      } else collect(o, o.matrixWorld, '')
    })
  }
  collectRoot(fieldObj.ground)
  collectRoot(fieldObj.land.group)
  const grid = new Map(),
    cell = 2
  for (const t of triangles)
    for (
      let gx = Math.floor(t.bb[0] / cell);
      gx <= Math.floor(t.bb[1] / cell);
      gx++
    )
      for (
        let gz = Math.floor(t.bb[2] / cell);
        gz <= Math.floor(t.bb[3] / cell);
        gz++
      ) {
        const key = gx * 65536 + gz
        if (!grid.has(key)) grid.set(key, [])
        grid.get(key).push(t)
      }
  const seen = new Set(),
    count = triangles.length
  for (const bucket of grid.values())
    for (let i = 0; i < bucket.length; i++)
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i],
          b = bucket[j]
        if (a.tint === b.tint) continue
        const dy = Math.abs(a.y - b.y)
        if (dy >= 0.006) continue
        const id = a.id < b.id ? a.id * count + b.id : b.id * count + a.id
        if (seen.has(id)) continue
        seen.add(id)
        if (
          a.bb[1] <= b.bb[0] ||
          b.bb[1] <= a.bb[0] ||
          a.bb[3] <= b.bb[2] ||
          b.bb[3] <= a.bb[2]
        )
          continue
        if (clipArea(a.pts, b.pts) < 1e-4) continue
        const high = a.y > b.y ? a : b,
          low = a.y > b.y ? b : a
        assert(
          high.units < low.units,
          'close exterior layers at ' +
            high.y.toFixed(3) +
            ' ' +
            high.name +
            ' and ' +
            low.y.toFixed(3) +
            ' ' +
            low.name,
        )
      }
  console.log(
    'Exterior pavement, apron, runway and marking layers checked across',
    triangles.length,
    'triangles',
  )

  // Indoor Skytrain platforms sit on the L2 floor. Check that their top faces
  // stay clear of the slab instead of fighting it.
  world.slice('L2')
  world.group.updateMatrixWorld(true)
  const station = world.group.getObjectByName('Indoor Skytrain')
  assert(station, 'Indoor Skytrain missing')
  const floor = 0.83
  const matrix = new T.Matrix4()
  function stationTops(mesh, worldMatrix) {
    const pos = mesh.geometry.attributes.position
    const index = mesh.geometry.index
    const count = index ? index.count / 3 : pos.count / 3
    for (let t = 0; t < count; t++) {
      const ids = index
        ? [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]
        : [t * 3, t * 3 + 1, t * 3 + 2]
      const p = ids.map((k) =>
        new T.Vector3().fromBufferAttribute(pos, k).applyMatrix4(worldMatrix),
      )
      if (Math.abs(p[0].y - p[1].y) > 1e-4) continue
      if (Math.abs(p[0].y - p[2].y) > 1e-4) continue
      const a = p[1].clone().sub(p[0]),
        b = p[2].clone().sub(p[0])
      if (a.z * b.x - a.x * b.z <= 1e-9) continue
      const material = mesh.material
      const biased =
        material?.polygonOffset && material.polygonOffsetUnits <= -64
      assert(
        !(p[0].y > floor - 1e-4 && p[0].y < floor + 0.006) || biased,
        'Skytrain top face too close to L2 slab at ' + p[0].y.toFixed(4),
      )
    }
  }
  station.traverse((o) => {
    if (!o.isMesh || !o.geometry) return
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, matrix)
        stationTops(o, new T.Matrix4().multiplyMatrices(o.matrixWorld, matrix))
      }
    } else stationTops(o, o.matrixWorld)
  })
  console.log('Indoor Skytrain platform tops checked against L2 slab')

  // Every visible top surface in the Skytrain network must resolve coplanar
  // overlaps deterministically. A higher or depth-biased face can win; buried
  // overlaps under a higher top face are harmless.
  const network = field.getObjectByName('Skytrain')
  assert(network, 'Skytrain network missing')
  const surfaceTris = []
  const surfaceMatrix = new T.Matrix4(),
    instanceMatrix = new T.Matrix4(),
    tint = new T.Color()
  const isVisible = (o) => {
    let q = o
    while (q) {
      if (!q.visible) return false
      q = q.parent
    }
    return true
  }
  network.traverse((o) => {
    if (!o.isInstancedMesh || !o.geometry || !isVisible(o)) return
    if (!['BoxGeometry', 'CylinderGeometry'].includes(o.geometry.type)) return
    const pos = o.geometry.attributes.position,
      index = o.geometry.index
    const count = index ? index.count / 3 : pos.count / 3
    const units = o.material?.polygonOffset ? o.material.polygonOffsetUnits : 0
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, instanceMatrix)
      surfaceMatrix.multiplyMatrices(o.matrixWorld, instanceMatrix)
      if (o.instanceColor) o.getColorAt(i, tint)
      else tint.copy(o.material.color)
      const color = tint.getHexString()
      for (let t = 0; t < count; t++) {
        const ids = index
          ? [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]
          : [t * 3, t * 3 + 1, t * 3 + 2]
        const p = ids.map((k) =>
          new T.Vector3()
            .fromBufferAttribute(pos, k)
            .applyMatrix4(surfaceMatrix),
        )
        if (p[0].y < -0.01) continue
        if (Math.abs(p[0].y - p[1].y) > 1e-4) continue
        if (Math.abs(p[0].y - p[2].y) > 1e-4) continue
        const a = p[1].clone().sub(p[0]),
          b = p[2].clone().sub(p[0])
        if (a.z * b.x - a.x * b.z <= 1e-9) continue
        const xs = p.map((q) => q.x),
          zs = p.map((q) => q.z)
        const area =
          Math.abs(
            (xs[1] - xs[0]) * (zs[2] - zs[0]) -
              (xs[2] - xs[0]) * (zs[1] - zs[0]),
          ) / 2
        if (area < 1e-6) continue
        surfaceTris.push({
          y: p[0].y,
          pts: [
            [xs[0], zs[0]],
            [xs[1], zs[1]],
            [xs[2], zs[2]],
          ],
          bb: [
            Math.min(...xs),
            Math.max(...xs),
            Math.min(...zs),
            Math.max(...zs),
          ],
          color,
          units,
        })
      }
    }
  })
  const sgrid = new Map(),
    scell = 1
  for (const t of surfaceTris)
    for (
      let gx = Math.floor(t.bb[0] / scell);
      gx <= Math.floor(t.bb[1] / scell);
      gx++
    )
      for (
        let gz = Math.floor(t.bb[2] / scell);
        gz <= Math.floor(t.bb[3] / scell);
        gz++
      ) {
        const key = gx * 65536 + gz
        if (!sgrid.has(key)) sgrid.set(key, [])
        sgrid.get(key).push(t)
      }
  for (const bucket of sgrid.values())
    for (let i = 0; i < bucket.length; i++)
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i],
          b = bucket[j]
        if (a.color === b.color || Math.abs(a.y - b.y) >= 0.006) continue
        if (
          a.bb[1] <= b.bb[0] ||
          b.bb[1] <= a.bb[0] ||
          a.bb[3] <= b.bb[2] ||
          b.bb[3] <= a.bb[2]
        )
          continue
        const overlap = clipPoly(a.pts, b.pts)
        if (overlap.length < 3 || polyArea(overlap) < 1e-4) continue
        let cx = 0,
          cz = 0
        for (const p of overlap) {
          cx += p[0]
          cz += p[1]
        }
        cx /= overlap.length
        cz /= overlap.length
        const hidden = surfaceTris.some(
          (c) =>
            c !== a &&
            c !== b &&
            c.y > Math.max(a.y, b.y) + 1e-4 &&
            inTriangle([cx, cz], c.pts),
        )
        if (hidden) continue
        const sameHeight = Math.abs(a.y - b.y) < 1e-4
        const resolved = sameHeight
          ? a.units !== b.units
          : (a.y > b.y ? a : b).units < (a.y > b.y ? b : a).units
        assert(resolved, 'Skytrain top faces overlap at ' + a.y.toFixed(3))
      }
  console.log(
    'Skytrain network tops checked across',
    surfaceTris.length,
    'faces',
  )
}

// Checkpoint floors stay part of the floor finish mask in the blue channel.
{
  const calls = []
  const ctx = new Proxy(
    {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalCompositeOperation: 'source-over',
      fill() {
        calls.push({
          style: this.fillStyle,
          composite: this.globalCompositeOperation,
        })
      },
      getImageData(x, y, w, h) {
        return { data: new Uint8Array(w * h * 4) }
      },
      createImageData(w, h) {
        return { data: new Uint8Array(w * h * 4) }
      },
      createRadialGradient() {
        return { addColorStop() {} }
      },
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop]
        return () => {}
      },
      set(target, prop, value) {
        target[prop] = value
        return true
      },
    },
  )
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ctx,
    }),
  }
  const resources = []
  const rings = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  ]
  floorFinish('t3.l2', 2, { l: -2, t: -2, w: 4, d: 4 }, resources, [rings])
  assert(
    calls.some((c) => c.style === '#f00'),
    'zones must draw in red',
  )
  assert(
    calls.some((c) => c.style === '#00f' && c.composite === 'lighter'),
    'checkpoint floors must draw in blue without erasing zones',
  )
  calls.length = 0
  const uniforms = floorFinish(
    't3.b1',
    2,
    { l: -2, t: -2, w: 4, d: 4 },
    resources,
    [rings],
  )
  assert(uniforms && uniforms.floorMask, 'non-zoned checkpoint mask')
  assert(
    calls.some((c) => c.style === '#00f' && c.composite === 'lighter'),
    'non-zoned checkpoint floors must draw in blue',
  )
}

console.log('Floor finish layers, decals and X-ray slab heights checked')
