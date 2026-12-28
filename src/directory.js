import { address } from './access.js'
import floors from '../data/floors.json' with { type: 'json' }
export const sites = ['t1', 't2', 't3', 't4', 'jewel']
export const levels = sites.map((site) =>
  Object.keys(floors).filter((f) => f.startsWith(site + '.')),
)
export const directory = Object.entries(floors).flatMap(([level, f]) =>
  f.places.map(([kind, title, x, z]) => ({
    level,
    area: kind === 'retail' || kind === 'food' ? address(level, x, z) : '',
    kind,
    title,
    x,
    z,
    index: sites.indexOf(level.split('.')[0]),
  })),
)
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
export const stairPairs = pairedStairs()

export function escalatorDirection(p) {
  const links = stairPairs.get(p)
  if (!links?.length) return
  if (links.some((r) => r.up !== links[0].up)) return 'both'
  return links[0].up ? 'up' : 'down'
}
