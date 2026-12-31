import { address } from './access.js'
import { importFloors } from './floor-source.js'
export const sites = ['t1', 't2', 't3', 't4', 'jewel']
export const levels = sites.map(() => [])
export const directory = []
export let stairPairs = new Map()
export const liftStops = new Map()
export const levelName = (f) => f.split('.')[1].toUpperCase()

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
// The public map labels these points infra.escalator, but gives no direction.
// Make short pairs reciprocal. For isolated symbols use a nearby landing
// across a partial level, or the nearest adjacent level when no pair is marked.
function pairedStairs() {
  const stops = directory.filter((p) => p.kind === 'stairs')
  const links = new Map(stops.map((p) => [p, []]))
  const byLevel = new Map()
  for (const p of stops) {
    if (!byLevel.has(p.level)) byLevel.set(p.level, [])
    byLevel.get(p.level).push(p)
  }
  function connect(p, q) {
    for (const [a, b] of [
      [p, q],
      [q, p],
    ]) {
      const list = links.get(a)
      if (!list.some((r) => r.q === b))
        list.push({
          p: a,
          q: b,
          up:
            levels[a.index].indexOf(b.level) > levels[a.index].indexOf(a.level),
        })
    }
  }
  for (const p of stops) {
    const deck = levels[p.index],
      i = deck.indexOf(p.level)
    const adjacent = [deck[i - 1], deck[i + 1]].filter(Boolean)
    if (p.level === 't4.l1') adjacent.push('t4.l2')
    for (const dest of adjacent) {
      let nearest,
        best = p.index === 0 ? 2.82 : 2.05
      for (const q of byLevel.get(dest) ?? []) {
        const d = distance(p, q)
        if (d < best) {
          best = d
          nearest = q
        }
      }
      if (nearest) connect(p, nearest)
    }
  }
  for (const p of stops) {
    if (links.get(p).length) continue
    const deck = levels[p.index],
      i = deck.indexOf(p.level)
    const score = (q) =>
      distance(p, q) + 1.15 * Math.abs(deck.indexOf(q.level) - i)
    const near = stops
      .filter((q) => q.index === p.index && q.level !== p.level)
      .sort((a, b) => score(a) - score(b))
    if (near.length) connect(p, near[0])
  }
  return links
}
// Map symbols can be offset between floors. Only join nearby shafts and
// include every aligned landing that passes the access notes.
// T1 B1 includes banks below Jewel. Match the passenger map's shared shafts
// across that boundary, using a tighter tolerance than within a terminal.
function liftConnections() {
  const stops = directory.filter((p) => p.kind === 'lift')
  const links = new Map()
  const permitted = (p, q) =>
    !(
      (/no access to B2/i.test(p.title) && q.level.endsWith('.b2')) ||
      (/no access to Arrival Hall/i.test(p.title) && q.level.endsWith('.l1'))
    )
  for (const p of stops) {
    const options = new Map()
    for (const q of stops) {
      const shared =
        (p.level === 't1.b1' && q.index === 4) ||
        (q.level === 't1.b1' && p.index === 4)
      if (
        (p.index !== q.index && !shared) ||
        levelName(p.level) === levelName(q.level)
      )
        continue
      if (
        !permitted(p, q) ||
        !permitted(q, p) ||
        distance(p, q) > (shared ? 0.39 : 0.78)
      )
        continue
      const key = levelName(q.level),
        prev = options.get(key)
      if (!prev || distance(p, q) < distance(p, prev.q))
        options.set(key, { p, q, title: 'Lift to ' + key, lift: true })
    }
    if (options.size) links.set(p, [...options.values()])
  }
  return links
}
function populate(floors) {
  levels.forEach((list, i) => {
    const keys = Object.keys(floors).filter((f) => f.startsWith(sites[i] + '.'))
    list.splice(0, list.length, ...keys)
  })
  directory.length = 0
  directory.push(
    ...Object.entries(floors).flatMap(([level, f]) =>
      (f.places ?? []).map(([kind, title, x, z]) => ({
        level,
        area: kind === 'retail' || kind === 'food' ? address(level, x, z) : '',
        kind,
        title,
        x,
        z,
        index: sites.indexOf(level.split('.')[0]),
      })),
    ),
  )
  stairPairs = pairedStairs()
  liftStops.clear()
  for (const [p, links] of liftConnections()) liftStops.set(p, links)
}
let directoryLoad
export function loadDirectory() {
  return (directoryLoad ??= (async () => {
    const mod = await importFloors()
    populate(mod.default)
  })().catch((error) => {
    directoryLoad = null
    throw error
  }))
}
// Node tests read the source data at module load. Browsers load it later.
if (typeof window === 'undefined') await loadDirectory()

export function escalatorDirection(p) {
  const links = stairPairs.get(p)
  if (!links?.length) return
  if (links.some((r) => r.up !== links[0].up)) return 'both'
  return links[0].up ? 'up' : 'down'
}
