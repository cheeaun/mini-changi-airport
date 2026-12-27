// Run the fit checks offline. The browser only needs the selected outlines.
import outlines from '../data/outlines.json' with { type: 'json' }
import { readFileSync } from 'node:fs'
import { levels, interior, inside } from '../src/inside.js'
import { roomEdges } from '../src/facilities.js'
const candidates = JSON.parse(readFileSync(0, 'utf8'))
globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}

function select(level, bounds, free, aisle, open, panels) {
  const plans = candidates[level].map(([labels, p]) => ({
    labels,
    p,
    ...bounds(p),
  }))
  const result = []
  for (const plan of plans) {
    const { labels, p } = plan
    const pins = labels.map(([x, z]) => ({ x, z }))
    const same = (q) =>
      pins.some((pin) => q.labels.some(([x, z]) => x === pin.x && z === pin.z))
    if (result.some(same)) continue
    const contains = (x, z) => inside(plan, x, z)
    const edges = roomEdges(p, contains)
    if (
      edges.some(({ at, length }) => {
        const n = Math.ceil(length / 0.08)
        for (let i = 0; i <= n; i++)
          if (!free(...at((length * i) / n))) return true
        return false
      })
    )
      continue
    let blocked = false
    for (let a = plan.l + 0.05; a < plan.r && !blocked; a += 0.1)
      for (let b = plan.t + 0.05; b < plan.b; b += 0.1)
        if (contains(a, b) && !free(a, b)) {
          blocked = true
          break
        }
    if (blocked) continue
    let door,
      best = Infinity
    for (const edge of edges) {
      const { length, at } = edge
      for (let u = 0.12; u <= length - 0.12; u += 0.037) {
        const [x, z] = at(u)
        const score =
          Math.min(...pins.map((q) => Math.hypot(q.x - x, q.z - z))) +
          0.02 / Math.min(u, length - u)
        if (score >= best) continue
        if (
          ![-0.083, 0, 0.083].every(
            (w) =>
              contains(...at(u + w, -0.14)) &&
              [0.04, 0.08, 0.16, 0.27, 0.29].every((v) => {
                const [a, b] = at(u + w, v)
                return (
                  !contains(a, b) &&
                  aisle(a, b) &&
                  !plans.some((q) => inside(q, a, b) && !same(q))
                )
              }),
          )
        )
          continue
        // A gate partition can follow the room facade. Only allow a return
        // to the jambs if a single parallel panel spans the full doorway.
        const crossing = panels.find((q) => {
          const along = (x - q.x) * q.dx + (z - q.z) * q.dz
          const normal = (x - q.x) * q.dz - (z - q.z) * q.dx
          return (
            Math.abs(along) + 0.125 < q.r &&
            Math.abs(normal) < 0.2 &&
            Math.abs(q.dx * Math.sin(edge.yaw) + q.dz * Math.cos(edge.yaw)) <
              0.08 &&
            (q.x - x) * Math.sin(edge.yaw) + (q.z - z) * Math.cos(edge.yaw) > 0
          )
        })
        if (
          !Array.from({ length: 16 }, (_, i) => i * 0.02).every((v) => {
            const [a, b] = at(u, v)
            return (
              open(a, b) ||
              (crossing &&
                Math.abs(
                  (a - crossing.x) * crossing.dz -
                    (b - crossing.z) * crossing.dx,
                ) < 0.065)
            )
          })
        )
          continue
        best = score
        door = { edge, u, glass: crossing ? true : undefined }
      }
    }
    if (!door) continue

    result.push({
      labels,
      glass: door.glass,
      p,
      edge: edges.indexOf(door.edge),
      u: +door.u.toFixed(4),
    })
  }
  // Keep co-located labels together even if the full outline does not fit.
  for (const { labels } of plans) {
    if (
      labels.length > 1 &&
      !result.some((q) =>
        q.labels.some(([x, z]) => labels.some(([a, b]) => x === a && z === b)),
      )
    )
      result.push({ labels })
  }
  // Simplification can move the ends of a shared wall by a few centimetres.
  const corners = []
  for (const { p } of result) {
    if (!p) continue
    for (let i = 0; i < p.length; i++) {
      const [x, z] = p[i]
      const match = corners.find(([a, b]) => Math.hypot(x - a, z - b) < 0.006)
      if (match) p[i] = match
    }
    corners.push(...p)
  }
  return result
}
const output = {}
for (const [index, list] of levels.entries())
  for (const level of list) {
    const m = interior(
      index,
      level,
      (...args) => (output[level] = select(level, ...args)),
    )
    m.dispose()
  }
// These estimates use the public side of each room. The shop interiors
// also have walkable floors, but they do not give access to the toilets.
function reviewed(level, x, z, edge, u, p, extra = []) {
  const labels = [[x, z], ...extra]
  const rooms = output[level]
  output[level] = rooms.filter(
    (room) =>
      !room.labels.some(([a, b]) =>
        labels.some(([c, d]) => a === c && b === d),
      ),
  )
  output[level].push({ labels, p, edge, u, marked: true })
}

function marking(level, x, z) {
  const [ring] = outlines[level][0].find(([p]) =>
    p.some(([a, b]) => a === x && b === z),
  )
  return ring
}
const t4 = 't4.l2'
// Split the combined floor markings at the ends of the T4 passage.
const north = marking(t4, 33.0507, 178.3203)
const south = marking(t4, 32.8499, 178.6009)
reviewed(t4, 33.13, 178.8, 4, 0.2, [
  south[0],
  south[1],
  south[2],
  south[28],
  south[29],
])
reviewed(t4, 33.48, 177.95, 3, 0.27, [
  ...north.slice(3, 9),
  north[12],
  north[13],
])
reviewed(t4, 33.54, 179.01, 2, 0.25, [
  south[21],
  south[22],
  south[23],
  ...south.slice(24, 29),
  south[2],
  south[3],
  south[4],
  [33.251, 180.168],
])
reviewed(t4, 33.6, 193.68, 2, 0.22, marking(t4, 33.3347, 193.6603))
// The baby care label is in the front bay of the same marking.
const opposite = marking(t4, 33.5, 194.6275)
const corner = [opposite[5][0], 194.643]
reviewed(t4, 33.61, 194.77, 5, 0.14, [
  ...opposite.slice(0, 4),
  corner,
  ...opposite.slice(5),
])
reviewed(t4, 34.16, 194.53, 1, 0.245, [...opposite.slice(3, 6), corner])
reviewed('t4.l2m', 30.21, 206.32, 0, 0.395, marking('t4.l2m', 29.562, 206.4701))
reviewed(
  'jewel.l2',
  -14.52,
  -60.78,
  10,
  0.51,
  marking('jewel.l2', -14.9592, -59.3699),
  [[-14.55, -60.25]],
)
// Leave an approach beside the food stalls. Both labels use one entrance.
const j = marking('jewel.l3', 1.7174, -54.8948)
reviewed(
  'jewel.l3',
  0.61,
  -54.77,
  15,
  0.2,
  [...j.slice(3, 18), [-1.77, -54.37], [-1.93, -53.99]],
  [[-0.43, -54.32]],
)
console.log(JSON.stringify(output))
