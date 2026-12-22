import { airline } from './livery.js'
import { freshness } from './gate-cache.js'
import { airframe, fitAirframe } from './kit.js'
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
  let assignments = [],
    seen = 0,
    error = '',
    demo = false
  for (const p of fleet) p.userData.demoName = p.name
  function assign(rows) {
    for (const s of stands.values()) s.arm.visible = demo && s.demo
    for (const plane of fleet) {
      if (demo) {
        fitAirframe(plane, 'twin', true)
        plane.repaint()
      }
      plane.userData.assigned = !demo
      plane.userData.record = null
      plane.visible = false
    }
    assignments = demo ? [] : matchGates(stands, rows).slice(0, fleet.length)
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
      const r = await fetch('/api/gates', {
        cache: 'no-store',
        signal: AbortSignal.timeout(32000),
      })
      if (!r.ok) throw Error()
      const data = await r.json()
      if (
        !Number.isFinite(data.now) ||
        !Array.isArray(data.flights) ||
        Math.abs(Date.now() - data.now) >= freshness
      )
        throw Error()
      // Schedule relative to the observation, as another tab may have
      // populated the shared cache nearly two minutes ago.
      delay = Math.max(delay, data.now + 122000 - Date.now())
      rows = data.flights
      seen = data.now
      error = ''
      if (!demo) assign(rows)
    } catch {
      error = 'Retrying Changi gates…'
    }
    loading = false
    timer = setTimeout(poll, delay)
  }
  document.addEventListener('visibilitychange', poll)
  poll()
  return {
    setDemo(on) {
      demo = on
      assign(rows)
    },
    get demo() {
      return demo
    },
    update() {
      if (seen && Date.now() - seen >= freshness) {
        seen = 0
        error = 'Retrying Changi gates…'
        rows = []
        if (!demo) assign(rows)
      }
      assignments.forEach(({ stand }, i) => {
        const show = !live.occupied(stand.center)
        fleet[i].visible = stand.arm.visible = show
      })
    },
    get available() {
      return fleet.filter((p) => p.visible)
    },
    get time() {
      return new Date(seen).toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Singapore',
        hour: '2-digit',
        minute: '2-digit',
      })
    },
    get status() {
      if (demo) return 'Gate simulation'
      if (!seen) return error || 'Checking Changi gates…'
      return this.available.length + ' gate estimates · ' + this.time + ' SGT'
    },
  }
}
