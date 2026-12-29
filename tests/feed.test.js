import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boardFlights, fetchBoard, flightQuery } from '../src/gates.js'
import { observation, readAirspace } from '../src/flights.js'

test('the departure query uses the Singapore date', () => {
  const query = flightQuery(Date.UTC(2026, 11, 28, 16, 30))
  assert.match(query, /direction: "dep"/)
  assert.match(query, /scheduled_date:"2026-12-29"/)
  assert.match(query, /page_size:"100"/)
})

test('only current boarding departures with a gate qualify', () => {
  const now = Date.UTC(2026, 11, 29, 4, 0)
  const rows = [
    {
      current_gate: 'A20',
      flight_status: 'Boarding',
      flight_number: 'SQ100',
      airport: 'Hong Kong',
      aircraft_type: 'A359',
      display_timestamp: '2026-12-29 12:00',
    },
    {
      current_gate: 'A21',
      flight_status: 'Last call',
      flight_number: 'TR1',
      airport: 'Bangkok',
      aircraft_type: 'A21N',
      estimated_timestamp: '2026-12-29 13:00',
      display_timestamp: '2026-12-29 12:10',
    },
    {
      current_gate: 'A22',
      flight_status: 'Scheduled',
      flight_number: 'SQ2',
      airport: 'Tokyo',
    },
    {
      current_gate: null,
      flight_status: 'Boarding',
      flight_number: 'SQ3',
      airport: 'Sydney',
    },
    {
      current_gate: 'A23',
      flight_status: 'Boarding',
      flight_number: 'SQ4',
      airport: 'Perth',
      display_timestamp: '2026-12-29 15:00',
    },
  ]
  assert.deepEqual(boardFlights(rows, now), [
    {
      gate: 'A20',
      status: 'Boarding',
      flight: 'SQ100',
      to: 'Hong Kong',
      type: 'A359',
      departure: Date.UTC(2026, 11, 29, 4, 0),
    },
    {
      gate: 'A21',
      status: 'Last call',
      flight: 'TR1',
      to: 'Bangkok',
      type: 'A21N',
      departure: Date.UTC(2026, 11, 29, 5, 0),
    },
  ])
})

test('the board reads the public Changi API directly', async () => {
  const now = Date.UTC(2026, 11, 29, 4, 0)
  let request
  const board = await fetchBoard(
    async (url, options) => {
      request = { url, options }
      return {
        ok: true,
        json: async () => ({
          data: {
            getFlights: {
              flights: [
                {
                  current_gate: 'A20',
                  flight_status: 'Now boarding',
                  flight_number: 'SQ100',
                  airport: 'Hong Kong',
                  aircraft_type: 'A359',
                  display_timestamp: '2026-12-29 12:00',
                },
              ],
            },
          },
        }),
      }
    },
    () => now,
  )
  assert.equal(request.url, 'https://ca-appsync.lz.changiairport.com/graphql')
  assert.equal(request.options.method, 'POST')
  assert.equal(request.options.headers['Content-Type'], 'application/json')
  assert.match(request.options.headers['x-api-key'], /^da2-/)
  assert.match(JSON.parse(request.options.body).query, /getFlights/)
  assert.deepEqual(board, {
    now,
    flights: [
      {
        gate: 'A20',
        status: 'Now boarding',
        flight: 'SQ100',
        to: 'Hong Kong',
        type: 'A359',
        departure: Date.UTC(2026, 11, 29, 4, 0),
      },
    ],
  })
  await assert.rejects(() =>
    fetchBoard(
      async () => ({ ok: false }),
      () => now,
    ),
  )
})

test('the aircraft feed falls back across CORS bridges', async () => {
  const calls = []
  const result = await readAirspace(async (url, options) => {
    calls.push([url, options.headers])
    if (calls.length === 1)
      return { ok: false, status: 503, headers: new Headers() }
    if (calls.length === 2) throw new TypeError('network')
    return {
      ok: true,
      headers: new Headers(),
      json: async () => ({
        data: { text: JSON.stringify({ now: 1, ac: [] }) },
      }),
    }
  })
  assert.equal(calls.length, 3)
  assert.match(calls[0][0], /^https:\/\/r\.jina\.ai\//)
  assert.equal(calls[0][1]['x-respond-with'], 'text')
  assert.match(calls[1][0], /^https:\/\/cors\.cheap\//)
  assert.match(calls[2][0], /^https:\/\/api\.microlink\.io\//)
  assert.deepEqual(result.data, { now: 1, ac: [] })
  await assert.rejects(
    () =>
      readAirspace(async () => ({
        ok: false,
        status: 503,
        headers: new Headers(),
      })),
    /Feed unavailable/,
  )
})

test('the aircraft feed accepts the second CORS bridge', async () => {
  const calls = []
  const result = await readAirspace(async (url) => {
    calls.push(url)
    if (calls.length === 1)
      return { ok: false, status: 503, headers: new Headers() }
    return {
      ok: true,
      headers: new Headers(),
      json: async () => ({ now: 2, ac: [] }),
    }
  })
  assert.equal(calls.length, 2)
  assert.match(calls[1], /^https:\/\/cors\.cheap\//)
  assert.deepEqual(result.data, { now: 2, ac: [] })
})

test('the aircraft feed drops invalid reports', async () => {
  const result = await readAirspace(async () => ({
    ok: true,
    headers: new Headers(),
    json: async () => ({
      now: 3,
      ac: [
        null,
        {},
        { hex: 'bad', lat: 1.35, lon: 103.99, flight: 12 },
        { hex: 'abc', lat: 1.35, lon: 103.99, flight: 'SIA1' },
      ],
    }),
  }))
  assert.deepEqual(result.data.ac, [
    { hex: 'abc', lat: 1.35, lon: 103.99, flight: 'SIA1' },
  ])
})

test('fresh surface reports remain observable', () => {
  const now = Date.UTC(2026, 0, 1)
  const report = {
    hex: 'abc123',
    flight: 'SIA123',
    lat: 1.355,
    lon: 103.988,
    track: 0,
    gs: 10,
    alt_baro: 'ground',
    seen_pos: 0,
  }
  assert(observation(report, now, now).surface)
  assert.equal(observation(report, now, now + 46000), null)
})
