import assert from 'node:assert/strict'
import { T, V } from '../src/kit.js'
import {
  directory,
  levels,
  stairPairs,
  liftStops,
  stairPlan,
  interior,
  inside,
} from '../src/inside.js'
import { trainOpening } from '../src/skytrain.js'
import plans from '../data/access.json' with { type: 'json' }
import branches from '../scripts/branch-review.json' with { type: 'json' }
import assigned from '../scripts/shop-areas.json' with { type: 'json' }
import floors from '../data/floors.json' with { type: 'json' }
import { transit, partitions } from '../src/access.js'

const lettering = []
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      fillRect() {},
      fillText(text) {
        lettering.push(text)
      },
    }),
  }),
}
const side = (p) => transit(p.level, p.x, p.z)
// Branch groups are an independent review of the map and operator lists.
// Unit numbers and coordinates within a group are unordered sets.
const reviewed = new Map()
for (const [level, names] of Object.entries(branches))
  for (const [name, sides] of Object.entries(names))
    for (const [area, { markers, units }] of Object.entries(sides)) {
      assert.equal(markers.length, new Set(units).size, level + ' ' + name)
      for (const [x, z] of markers)
        reviewed.set([level, name, x, z].join(' '), area)
    }
assert.equal(reviewed.size, 65)
const counts = [0, 0, 0]
for (const p of directory) {
  const id = [p.level, p.title, p.x, p.z].join(' ')
  if (['gate', 'baggage', 'security', 'train', 'row'].includes(p.kind))
    assert.equal(side(p), p.kind !== 'row' && !p.title.includes('(public)'), id)
  if (/^(Connector|Entrance) to Jewel/.test(p.title))
    assert.equal(side(p), false, id)
  if (!['food', 'retail'].includes(p.kind) || p.index >= 4) continue
  const tags = assigned[p.level]?.[p.title] ?? []
  counts[tags.length]++
  if (tags.length === 1) assert.equal(side(p), tags[0] === 'transit', id)
  else {
    assert.equal(reviewed.get(id), side(p) ? 'transit' : 'public', id)
    reviewed.delete(id)
  }
  assert.equal(
    p.area,
    side(p)
      ? p.level.endsWith('.l1')
        ? 'Baggage claim'
        : 'Transit'
      : 'Public',
    id,
  )
}
assert.equal(reviewed.size, 0)
assert.deepEqual(counts, [17, 422, 48])
assert.deepEqual(
  directory
    .filter((p) => p.level === 't2.l2' && p.title === 'WH Smith')
    .sort((a, b) => a.x - b.x)
    .map((p) => p.area),
  ['Public', 'Transit', 'Transit'],
)
for (const map of [liftStops, stairPairs])
  for (const links of map.values())
    for (const l of links) {
      const { p, q } = l
      assert.equal(side(p), side(q), JSON.stringify([p, q]))
      if (map === stairPairs && l.up) {
        const [x, z, yaw, d] = stairPlan(l)
        assert.equal(
          transit(p.level, x, z),
          transit(q.level, x + d * Math.sin(yaw), z + d * Math.cos(yaw)),
          JSON.stringify([p, q]),
        )
      }
    }

const arrivals = {
  't1.l1': [
    [-9.85, -70.85],
    [0, -70.85],
  ],
  't2.l1': [
    [4.92, -9],
    [4.92, -1.9],
  ],
  't3.l1': [
    [-17.49, -12.4],
    [-17.49, 3.64],
  ],
  't4.l1': [
    [23.6, 191],
    [23.6, 202.6],
  ],
}
let lanes = 0,
  wallAttempts = 0
let panels = 0,
  doors = 0
function check(ok, ...args) {
  assert.ok(ok, args.join(' '))
}
function segments(lines, callback) {
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [u, v] = line[i],
        dx = u - x,
        dz = v - z,
        len = Math.hypot(dx, dz)
      if (!len) continue
      const n = Math.ceil(len / 0.04)
      for (let j = 0; j < n; j++)
        callback(
          x + (dx * (j + 0.5)) / n,
          z + (dz * (j + 0.5)) / n,
          dz / len,
          -dx / len,
          j === 0,
        )
    }
}
for (const [i, list] of levels.slice(0, 4).entries())
  for (const level of list) {
    lettering.length = 0
    const m = interior(i, level)
    if (level === 't3.l1') {
      assert.equal(
        lettering.filter((s) => s === 'ARRIVAL IMMIGRATION').length,
        2,
      )
      assert.equal(
        lettering.filter((s) => s.includes('BAGGAGE CLAIM')).length,
        2,
      )
      // Walk from the escalator approaches through reclaim to the public exits.
      for (const route of [
        [
          [-22.5, -26],
          [-22.5, -22.21],
          [-19.5, -22.21],
          [-19.5, -17.4],
          [-19, -17.4],
          [-19, -12.4],
          [-17.39, -12.4],
        ],
        [
          [-22.5, 16.95],
          [-22.5, 12.25],
          [-20, 12.25],
          [-20, 7],
          [-19, 7],
          [-19, 3.64],
          [-17.39, 3.64],
        ],
      ]) {
        m.player.position.copy(m.local({ x: route[0][0], z: route[0][1] }))
        for (const [x, z] of route.slice(1)) {
          const dest = m.local({ x, z })
          dest.y = m.player.position.y
          const dir = dest.clone().sub(m.player.position)
          const dt = dir.length() / 1.14
          m.move(dir.normalize(), dt)
          check(
            dest.setY(m.player.position.y).distanceTo(m.player.position) <
              0.001,
            'blocked arrivals route',
            x,
            z,
          )
        }
      }
      for (const x of [-20.92, -21.69]) {
        const bank = m.checkpoints.filter((p) => p.passport && p.x === x)
        assert.equal(bank.length, x === -20.92 ? 12 : 15)
        for (let j = 1; j < bank.length; j++) {
          const z = (bank[j - 1].z + bank[j].z) / 2
          m.player.position.copy(m.local({ x: x - 0.32, z }))
          m.move(V(1, 0, 0), 0.25, true)
          assert(m.player.position.x + m.extent.x > x + 0.3)
          m.move(V(-1, 0, 0), 0.32, true)
          assert(
            m.player.position.x + m.extent.x >= x,
            'reverse immigration crossing',
          )
        }
      }
    }
    function oneWay(from, to) {
      const v = V(to[0] - from[0], 0, to[1] - from[1]).normalize()
      for (const [start, dir] of [
        [from, v],
        [to, v.clone().negate()],
      ]) {
        m.player.position.copy(m.local({ x: start[0], z: start[1] }))
        m.move(dir, 0.16)
        const x = m.player.position.x + m.extent.x,
          z = m.player.position.z + m.extent.z
        check(
          transit(level, x, z) === transit(level, ...to),
          'wrong-way crossing or sealed opening',
          level,
          ...start,
        )
      }
    }
    for (const p of directory.filter(
      (p) => p.level === level && (p.kind === 'train' || liftStops.has(p)),
    )) {
      const exit = m.exit(p.x, p.z, p.kind === 'train' ? 3 : 1.35)
      check(
        exit &&
          transit(level, exit.x + m.extent.x, exit.z + m.extent.z) === side(p),
        'landing',
        level,
        p.x,
        p.z,
      )
    }
    for (const s of m.boutiques) {
      const id = level + ' ' + s.title
      for (const e of s.frontages ?? []) {
        for (const f of [-0.3, 0, 0.3]) {
          const x = e.x + Math.cos(e.a) * e.w * f + 0.058 * Math.sin(e.a),
            z = e.z - Math.sin(e.a) * e.w * f + 0.058 * Math.cos(e.a)
          check(transit(level, x, z) === s.transit, 'front', id, x, z)
        }
      }
      if (!s.door) continue
      doors++
      const e = s.door
      for (const d of [-0.1, 0.1, 0.2]) {
        const x = e.x + d * Math.sin(e.a),
          z = e.z + d * Math.cos(e.a)
        check(
          m.clear(x, z) && transit(level, x, z) === s.transit,
          'door',
          id,
          x,
          z,
        )
      }
    }
    const plan = plans[level]
    if (plan) {
      m.group.position.copy(m.local({ x: 0, z: 0 })).negate()
      m.group.updateMatrixWorld(true)
      const glass = m.group.getObjectByName('Public and restricted areas')
      segments(partitions(level), (x, z, nx, nz, first) => {
        assert.ok(m.boundary(x, z) && !m.clear(x, z), level)
        if (level.endsWith('.l2')) assert.ok(!trainOpening(x, z))
        check(
          !m.boutiques.some((shop) => inside(shop, x, z)),
          'partition inside shop',
          level,
          x,
          z,
        )
        if (first) panels++
        // Attempt to run into the partition from free pavement. Substeps
        // may slide along it but must never emerge on the opposite side.
        if (!first) {
          for (const sign of [-1, 1]) {
            const u = x + sign * nx * 0.155,
              v = z + sign * nz * 0.155
            if (!m.clear(u, v) || m.boundary(u, v, 0.14)) continue
            m.player.position.copy(m.local({ x: u, z: v }))
            m.move(V(-sign * nx, 0, -sign * nz), 0.085, true)
            const end = m.player.position
            assert.equal(
              transit(level, u, v),
              transit(level, end.x + m.extent.x, end.z + m.extent.z),
              level + ' ran through glass',
            )
            wallAttempts++
          }
        }
        const ray = new T.Raycaster(
          V(x - 0.08 * nx, 0.2, z - 0.08 * nz),
          V(nx, 0, nz),
          0,
          0.16,
        )
        check(ray.intersectObject(glass, true).length, 'ray', level, x, z)
      })
      const exits = arrivals[level] ?? []
      for (const [x, z] of exits) {
        const dx = i === 0 ? 0 : 0.1,
          dz = i === 0 ? 0.1 : 0
        assert.notEqual(
          transit(level, x - dx, z - dz),
          transit(level, x + dx, z + dz),
        )
        const sign = transit(level, x + dx, z + dz) ? 1 : -1
        const out = [x + sign * dx, z + sign * dz],
          hall = [x - sign * dx, z - sign * dz]
        oneWay(out, hall)

        for (const t of [-1, 0, 1])
          check(m.clear(x + t * dx, z + t * dz), 'exit', level, x, z)
      }
      const passport = floors[level].areas
        .filter(([kind]) => kind === 'immigration' && level.endsWith('.l2'))
        .map(([, points]) => ({
          p: points,
          l: -Infinity,
          r: Infinity,
          t: -Infinity,
          b: Infinity,
        }))
      const readers = m.checkpoints.filter(
        (g) => g.passport && level.endsWith('.l2'),
      )
      for (let j = 1; j < readers.length; j++) {
        const a = readers[j - 1],
          b = readers[j]
        if (Math.hypot(a.x - b.x, a.z - b.z) > 0.5) continue
        const x = (a.x + b.x) / 2,
          z = (a.z + b.z) / 2,
          dx = [0, 0.02, -0.02, 0.02][i],
          dz = i === 0 ? -0.02 : 0
        const hall = [x - dx, z - dz],
          air = [x + dx, z + dz]
        check(
          !transit(level, ...hall) && transit(level, ...air),
          'reader alignment',
          level,
          x,
          z,
        )
        oneWay(hall, air)
        lanes++
      }
      let crossings = 0
      segments(plan.zones.flat(), (x, z, nx, nz) => {
        if (!m.support(x, z) || m.boundary(x, z)) return
        if (level.endsWith('.l2') && trainOpening(x, z)) {
          assert(!m.clear(x, z), level + ' can walk down the guideway')
          return
        }
        const reader = passport.some((poly) => inside(poly, x, z))
        check(
          reader || exits.some(([u, v]) => Math.hypot(x - u, z - v) <= 0.371),
          'gap',
          level,
          x,
          z,
        )
        if (
          reader &&
          [-0.08, 0, 0.08].every((d) => m.clear(x + nx * d, z + nz * d))
        )
          crossings++
      })
      if (level.endsWith('.l2'))
        assert.ok(crossings > 0, level + ' passport lanes sealed')
    }
    m.dispose()
  }
console.log(
  lanes,
  'passport lanes and',
  wallAttempts,
  'attempts to run through glass',
)
assert.equal(lanes, 51)
assert(wallAttempts > 100)
assert.equal(doors, 435)
assert.ok(panels > 0)
console.log(
  doors,
  'terminal shop entrances,',
  panels,
  'glass panels and all terminal directory areas checked',
)
