import assert from 'node:assert/strict'
import { T } from '../src/kit.js'
import { inside } from '../src/inside.js'
import slabs from '../data/slabs.json' with { type: 'json' }
import map from '../data/geography.json' with { type: 'json' }

function visible(mesh) {
  for (let o = mesh; o; o = o.parent) if (!o.visible) return false
  return true
}

function bounds(p) {
  return new T.Box2().setFromPoints(p.map(([x, z]) => new T.Vector2(x, z)))
}

// Match the actual roof meshes to the map before any floor is open.
export function checkCutaways(world) {
  const roofs = new Map()
  world.field.group.traverseVisible((mesh) => {
    if (mesh.geometry?.type !== 'ExtrudeGeometry') return
    const { shapes, options } = mesh.geometry.parameters
    if (options.depth !== 0.34 && options.depth !== 0.2) return
    const points = shapes.getPoints().map(({ x, y }) => [x, -y])
    roofs.set(JSON.stringify(points), mesh)
  })
  const lots = [...map.buildings, ...map.parking]
    // The Crowne Plaza has its own model and floor controls.
    .filter((p) => !inside({ p }, -16.7, -48.55))
    .map((p) => {
      const mesh = roofs.get(JSON.stringify(p))
      assert(mesh, 'Missing exterior roof at ' + p[0])
      return { p, mesh, box: bounds(p) }
    })
  const checked = new Set()
  const errors = []
  return {
    check(deck) {
      if (checked.has(deck.level)) return
      checked.add(deck.level)
      const faces = slabs[deck.level].map(([outer]) => bounds(outer))
      for (const { p, mesh, box } of lots) {
        if (!visible(mesh)) continue
        if (!faces.some((b) => b.intersectsBox(box))) continue
        mesh.updateWorldMatrix(true, false)
        const top = new T.Box3().setFromObject(mesh).max.y
        if (top < deck.group.position.y) continue
        // Sample each common bounding box at half-metre intervals. The
        // floor support test excludes holes, shafts and open courtyards.
        for (const face of faces) {
          const { min, max } = face.clone().intersect(box)
          let hit
          for (let x = min.x + 0.025; x < max.x && !hit; x += 0.05)
            for (let z = min.y + 0.025; z < max.y; z += 0.05)
              if (inside({ p }, x, z) && deck.support(x, z)) {
                hit = [x, z]
                break
              }
          if (!hit) continue
          errors.push([deck.level, p[0], hit.map((n) => n.toFixed(2))])
          break
        }
      }
    },
    finish() {
      assert.equal(checked.size, Object.keys(slabs).length)
      assert.deepEqual(
        errors,
        [],
        'Exterior roofs over open floors ' + JSON.stringify(errors),
      )
      console.log(
        lots.length,
        'exterior roofs checked against',
        checked.size,
        'floors',
      )
    },
  }
}
