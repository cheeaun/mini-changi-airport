// Opt in to one real request. A quiet airport can have zero fresh positions.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { observation } from '../src/flights.js'

const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false },
  optimizeDeps: { noDiscovery: true },
  logLevel: 'error',
})
try {
  await server.listen()
  const response = await fetch(
    new URL('/api/airspace', server.resolvedUrls.local[0]),
    {
      signal: AbortSignal.timeout(15000),
    },
  )
  assert.equal(
    response.status,
    200,
    'Flight feed returned HTTP ' + response.status,
  )
  const { now, ac } = await response.json()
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
} finally {
  await server.close()
}
