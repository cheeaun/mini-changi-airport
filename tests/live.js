// Opt in to one real request. A quiet airport can have zero fresh positions.
import assert from 'node:assert/strict'
import { observation, readAirspace } from '../src/flights.js'

const { data } = await readAirspace()
const { now, ac } = data
const at = Date.now()
assert(
  Number.isFinite(now) && Math.abs(at - now) <= 45000,
  'Stale or invalid feed timestamp: ' + now,
)
assert(Array.isArray(ac))
let usable = 0
for (const p of ac) {
  assert(p.hex && Number.isFinite(p.lat) && Number.isFinite(p.lon))
  const fix = observation(p, now, at)
  if (!fix) continue
  assert(fix.pos.toArray().every(Number.isFinite))
  usable++
}
console.log(ac.length, 'positions,', usable, 'usable in the model')
