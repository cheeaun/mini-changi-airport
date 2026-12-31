import { feed } from './clock.js'
import { airline } from './livery.js'
import { freshness, gateCache } from './gate-cache.js'
import { airframe, fitAirframe } from './kit.js'

const boardEndpoint = 'https://ca-appsync.lz.changiairport.com/graphql'
const boardKey = atob('ZGEyLXVtZm9sZGhmc25oaDdlM3pnYnR5cjNwNnVt')
const boarding = /^(boarding|now boarding|last call|gate closing)$/i

// Changi publishes this GraphQL endpoint and public key for the
// departures page. The browser reads it directly.
export function flightQuery(now = Date.now()) {
  const date = new Date(now + 8 * 3600000).toISOString().slice(0, 10)
  return (
    'query { getFlights(direction: "dep", scheduled_date:"' +
    date +
    '", page_size:"100") { flights { current_gate flight_status ' +
    'flight_number airport aircraft_type estimated_timestamp ' +
    'display_timestamp } } }'
  )
}

export function boardFlights(rows, now = Date.now()) {
  return rows.flatMap((r) => {
    const gate = r.current_gate,
      status = r.flight_status
    if (!gate || !r.flight_number || !boarding.test(status)) return []
    const departure = Date.parse(
      (r.estimated_timestamp || r.display_timestamp || '').replace(' ', 'T') +
        ':00+08:00',
    )
    if (!Number.isFinite(departure) || Math.abs(now - departure) > 90 * 60000)
      return []
    return [
      {
        gate,
        status,
        flight: r.flight_number,
        to: r.airport,
        type: r.aircraft_type,
        departure,
      },
    ]
  })
}

export async function fetchBoard(load = fetch, now = Date.now) {
  const res = await load(boardEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': boardKey,
    },
    body: JSON.stringify({ query: flightQuery(now()) }),
    signal: AbortSignal.timeout(18000),
  })
  if (!res.ok) throw Error('Changi departures unavailable')
  const data = await res.json()
  const rows = data?.data?.getFlights?.flights
  if (!Array.isArray(rows)) throw Error('Invalid departure data')
  const at = now()
  return { now: at, flights: boardFlights(rows, at) }
}

// A departure gate is evidence of passenger activity. Its model is an
// estimate. A fresh surface report at the same stand takes priority.
export function matchGates(stands, records) {
  const matched = []
  for (const flight of records) {
    const stand = stands.get(flight.gate)
    if (
      !stand ||
      matched.some(
        ({ stand: b }) =>
          b.center.distanceTo(stand.center) < (b.size + stand.size) * 6.7,
      )
    )
      continue
    matched.push({ stand, flight })
  }
  return matched
}
export function gateBoard(traffic, live, changed) {
  const { stands, fleet } = traffic
  const getBoard = gateCache(() => fetchBoard())
  let assignments = [],
    available = [],
    seen = 0,
    timeSeen = 0,
    timeText = '',
    error = '',
    realtime = true
  function refreshAvailable() {
    available.length = 0
    for (const plane of fleet) if (plane.visible) available.push(plane)
  }
  function assign(rows) {
    for (const s of stands.values()) s.arm.visible = false
    for (const plane of fleet) {
      plane.userData.record = null
      plane.visible = false
    }
    assignments = !realtime
      ? []
      : matchGates(stands, rows).slice(0, fleet.length)
    for (const [i, { stand, flight }] of assignments.entries()) {
      const plane = fleet[i]
      fitAirframe(plane, airframe(flight.type), true)
      plane.name = flight.gate
      plane.repaint(0x53758a, airline(flight.flight))
      plane.position.copy(stand.center)
      plane.rotation.y = stand.yaw
      plane.scale.setScalar(stand.size)
      plane.userData.record = flight
      plane.visible = stand.arm.visible = true
      stand.arm.scale.setScalar(1)
    }
    refreshAvailable()
    changed()
  }
  let rows = []
  assign(rows)
  let timer,
    loading = false
  async function poll() {
    if (loading || document.hidden) return
    clearTimeout(timer)
    loading = true
    let delay = 21000

    try {
      const data = await getBoard()
      if (
        !data ||
        !Number.isFinite(data.now) ||
        !Array.isArray(data.flights) ||
        Math.abs(feed.read() - data.now) >= freshness
      )
        throw Error()
      delay = Math.max(delay, data.now + 122000 - feed.read())
      rows = data.flights
      seen = data.now
      error = ''
      assign(rows)
    } catch {
      error = 'Retrying Changi gates…'
    }
    loading = false
    timer = setTimeout(poll, delay)
  }
  document.addEventListener('visibilitychange', poll)
  poll()
  return {
    setLive(on) {
      realtime = on
      assign(on && feed.read() - seen < freshness ? rows : [])
    },
    update() {
      if (seen && feed.read() - seen >= freshness) {
        seen = 0
        error = 'Retrying Changi gates…'
        rows = []
        assign(rows)
      }
      let changed = false
      assignments.forEach(({ stand }, i) => {
        const show = !live.occupied(stand.center)
        if (fleet[i].visible !== show) {
          fleet[i].visible = stand.arm.visible = show
          changed = true
        }
      })
      if (changed) refreshAvailable()
    },
    get available() {
      return available
    },
    get time() {
      if (timeSeen !== seen) {
        timeSeen = seen
        timeText = new Date(seen).toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Singapore',
          hour: '2-digit',
          minute: '2-digit',
        })
      }
      return timeText
    },
    get status() {
      if (!seen) return error || 'Checking Changi gates…'
      return this.available.length + ' gate estimates · ' + this.time + ' SGT'
    },
  }
}
