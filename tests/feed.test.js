import assert from 'node:assert/strict'
import { test } from 'node:test'
import { airspaceRelay } from '../src/airspace-relay.js'
import { observation } from '../src/flights.js'

function feed(load) {
  let time = 1800000000000,
    requests = 0
  const serve = airspaceRelay(
    (url, options) => {
      requests++
      return load(time, url, options)
    },
    () => time,
  )
  return {
    advance(ms) {
      time += ms
    },
    get requests() {
      return requests
    },
    async read(method = 'GET') {
      const res = {
        writeHead(status, headers) {
          this.status = status
          this.headers = headers
          return this
        },
        end(body) {
          if (body) this.body = JSON.parse(body)
        },
      }
      await serve({ method }, res)
      return res
    },
  }
}

test('concurrent tabs share a snapshot for 20 seconds', async () => {
  const plane = {
    hex: 'abc123',
    flight: 'SIA12',
    lat: 1.355,
    lon: 103.988,
    seen_pos: 0,
    gs: 10,
    alt_baro: 'ground',
  }
  const relay = feed((now) =>
    Response.json({
      now,
      ac: [
        { ...plane, registration: 'omit' },
        null,
        {},
        { ...plane, lon: null },
        { ...plane, flight: 12 },
      ],
    }),
  )
  assert.equal((await relay.read('POST')).status, 405)
  assert.equal(relay.requests, 0)
  const [a, b] = await Promise.all([relay.read(), relay.read()])
  assert.equal(a.status, 200)
  assert.equal(a.headers['Cache-Control'], 'no-store')
  assert.deepEqual(a.body, b.body)
  assert.deepEqual(a.body.ac, [plane])
  const { now, ac } = a.body
  assert(observation(ac[0], now, now).surface)
  assert.equal(observation(ac[0], now, now + 46000), null)
  relay.advance(19999)
  await relay.read()
  assert.equal(relay.requests, 1)
  relay.advance(1)
  assert.equal((await relay.read()).body.now, now + 20000)
  assert.equal(relay.requests, 2)
})

for (const retry of ['90', new Date(1800000090000).toUTCString()]) {
  test('respect the quota delay of ' + retry, async () => {
    const relay = feed((now) =>
      relay.requests === 1
        ? new Response(null, { status: 429, headers: { 'Retry-After': retry } })
        : Response.json({ now, ac: [] }),
    )
    assert.equal((await relay.read()).headers['Retry-After'], 90)
    relay.advance(89000)
    assert.equal((await relay.read()).status, 429)
    assert.equal(relay.requests, 1)
    relay.advance(1000)
    assert.deepEqual((await relay.read()).body.ac, [])
    assert.equal(relay.requests, 2)
  })
}

test('back off after a network error or invalid response', async () => {
  for (const load of [
    () => {
      throw Error('offline')
    },
    () => new Response('<html>'),
    () => Response.json({ ac: [] }),
    (now) => Response.json({ now, ac: null }),
  ]) {
    const relay = feed(load)
    assert.equal((await relay.read()).status, 503)
    relay.advance(59999)
    assert.equal((await relay.read()).headers['Retry-After'], 1)
    assert.equal(relay.requests, 1)
    relay.advance(1)
    await relay.read()
    assert.equal(relay.requests, 2)
  }
})
