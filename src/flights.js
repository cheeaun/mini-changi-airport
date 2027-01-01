import { feed } from './clock.js'
import { solar, shadowOffset } from './lighting.js'
import { airline, demoFleet } from './livery.js'
import {
  T,
  V,
  Kit,
  lit,
  jet,
  blue,
  dark,
  pi,
  airframe,
  fitAirframe,
} from './kit.js'
import { roadCurve, taxiHeight, runwayDistance } from './roads.js'
import map from '../data/geography.json' with { type: 'json' }

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const glide = Math.tan(pi / 60)
const ground = 0.26
// One model unit equals 10 metres. Runway 02C for departures, 02L
// for arrivals. Keep both aeroplanes on the surveyed runway centrelines.
export function runwayPosition(arrival, t) {
  const [[x, north], [u, south]] = map.runways[Number(arrival)]
  const start = south - (arrival ? 32 : 9)
  const elapsed = arrival ? t - 34 : t
  let z, y, speed, pitch, phase
  if (arrival) {
    const brake = clamp(elapsed, 0, 36)
    speed = 7.4 - 0.18 * brake
    z =
      start -
      7.4 * elapsed +
      0.09 * brake ** 2 +
      6.48 * Math.max(0, elapsed - 36)
    const remaining = Math.max(0, z - start)
    y = ground + glide * (remaining < 14 ? remaining ** 2 / 28 : remaining - 7)
    pitch =
      elapsed < 0
        ? 0.044 + 0.045 * clamp(1 + elapsed / 3, 0, 1)
        : 0.089 * clamp(1 - elapsed / 2, 0, 1)
    phase = elapsed < 0 ? 'Approach' : elapsed < 2 ? 'Touchdown' : 'Rollout'
  } else {
    const roll = Math.min(36, t),
      air = Math.max(0, t - 36)
    speed = 1.2 + 0.19 * roll + 0.07 * air
    z = start - 1.2 * roll - 0.095 * roll ** 2 - 8.04 * air - 0.035 * air ** 2
    y = ground + 1.29 * (air < 4 ? (air * air) / 8 : air - 2)
    pitch = 0.17 * clamp((t - 33) / 5, 0, 1)
    phase = t < 33 ? 'Takeoff roll' : t < 38 ? 'Rotation' : 'Climb'
  }
  const alpha = (z - north) / (south - north)
  return {
    position: V(x + (u - x) * alpha, y, z),
    yaw: Math.atan2(x - u, north - south),
    pitch,
    speed,
    phase,
  }
}
// Use the same surveyed sections and the same vertical profile
// as the bridge mesh, including the approaches on either side of the road.
export function crossingPath(z) {
  const sections = map.taxi
    .filter(
      (p) => Math.abs(p[0][1] - z) < 0.2 && Math.abs(p.at(-1)[1] - z) < 0.2,
    )
    .map((p) => (p[0][0] < p.at(-1)[0] ? p : p.slice().reverse()))
    .sort((a, b) => a[0][0] - b[0][0])
  const pts = sections.flatMap((p, i) => (i ? p.slice(1) : p))
  if (z < 110) pts.reverse()
  const path = roadCurve(pts, 0, 0)
  return (u) => {
    const p = path.getPoint(u)
    p.y = taxiHeight(p.x, p.z) + 0.035
    return p
  }
}
// Follow the surveyed high-speed exit, northern cross-field link and
// eastern parallel taxiway. Only wrap a flight beyond both map boundaries.
const way = (x, z) => map.taxi.find((p) => p[0][0] === x && p[0][1] === z)
const reverse = (x, z) => way(x, z).slice().reverse()
const exit = way(-81.93, -88.77)
const exitTime = 70 + (runwayPosition(true, 70).position.z - exit[0][1]) / 0.92
const startRoll = runwayPosition(false, 0).position
const groundRoute = roadCurve(
  [
    [-81.86, exit[0][1]],
    ...exit.slice(1),
    ...way(-64.8, -131.86).slice(1),
    ...way(57.52, -136.04),
    ...way(62.39, -151.37).slice(1),
    ...way(62.16, 272.25).slice(1),
    ...way(67.47, 278.72).slice(1),
    ...way(76.45, 278.72).slice(1),
    [startRoll.x, startRoll.z],
  ],
  0,
  0,
)
const rollTime = exitTime + groundRoute.getLength() / 0.92
export const flightPeriod = rollTime + 136
const airRoute = (time) => {
  const t = time - 16
  if (t < exitTime)
    return { ...runwayPosition(true, t), runway: '02L', elapsed: t }
  if (t >= rollTime)
    return {
      ...runwayPosition(false, t - rollTime),
      runway: '02C',
      elapsed: t - rollTime,
    }
  const u = (t - exitTime) / (rollTime - exitTime)
  const position = groundRoute.getPoint(u),
    v = groundRoute.getTangent(u)
  position.y =
    0.138 +
    (ground - 0.138) *
      clamp((10 - runwayDistance(position.x, position.z)) / 5, 0, 1)
  return {
    position,
    yaw: Math.atan2(v.x, v.z),
    speed: 0.92,
    pitch: 0,
    phase: 'Taxi',
    elapsed: t - exitTime,
  }
}
// Both bridge spans are linked by pairs of mapped turning arcs.
const circuit = roadCurve(
  [
    ...way(-37.18, 105.68),
    ...reverse(-36.8, 116.32),
    [-11.89, 116.31],
    [2.54, 116.33],
    ...reverse(31.36, 111.58),
    ...way(31.36, 110.23),
    [2.58, 105.72],
    [-11.87, 105.61],
    [-37.18, 105.68],
  ],
  0,
  0,
)
export const bridgePeriod = circuit.getLength() / 0.9
// Cached sun maps cannot follow moving airframes. Project their plan
// onto the pavement independently of heading, pitch and gear position.
const silhouette = new T.PlaneGeometry(14, 14)
function shadowMask() {
  const n = 192,
    alpha = new Float32Array(n * n)
  const half = [
    [0, 6.5],
    [0.8, 4.5],
    [1, 2],
    [6.12, -0.6],
    [6.12, -2.1],
    [0.95, -0.6],
    [0.8, -4.25],
    [2.75, -5.15],
    [2.75, -5.98],
    [0, -5.91],
  ]
  // Fill the same planform on both sides of the centreline.
  for (let j = 0; j < n; j++) {
    const z = ((j + 0.5) / n) * 14 - 7
    for (let i = 1; i < half.length; i++) {
      const [a, b] = half[i - 1],
        [c, d] = half[i]
      if (z > b === z > d) continue
      const width = a + ((c - a) * (z - b)) / (d - b)
      for (let k = 0; k < n; k++)
        if (Math.abs(((k + 0.5) / n) * 14 - 7) < width)
          alpha[j * n + k] = 1 - alpha[j * n + k]
    }
  }
  // Apply the same weights in two passes. Each row sum is at most 25.
  const rows = new Uint8Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 4; i < n - 4; i++)
      for (let b = -4; b <= 4; b++)
        rows[j * n + i] += alpha[j * n + i + b] * (5 - Math.abs(b))
  const data = new Uint8Array(n * n * 4)
  for (let j = 4; j < n - 4; j++)
    for (let i = 4; i < n - 4; i++) {
      let sum = 0
      for (let a = -4; a <= 4; a++)
        sum += rows[(j + a) * n + i] * (5 - Math.abs(a))
      data.set([255, 255, 255, Math.round((sum * 255) / 625)], (j * n + i) * 4)
    }
  const map = new T.DataTexture(data, n, n)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
let penumbra
function aircraftShadow(group, plane) {
  const shadow = new T.Mesh(
    silhouette,
    new T.MeshBasicMaterial({
      color: 0x243549,
      map: (penumbra ??= shadowMask()),
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  group.add(shadow)
  shadow.userData.viewDynamic = true
  return {
    shadow,
    update(fade = 1) {
      const { x, y, z } = plane.position
      shadow.visible = solar.direct > 0 && plane.visible && y < 24 && fade > 0
      if (!shadow.visible) return
      const size = plane.scale.x
      const surface = plane.userData.runway ? 0.219 : taxiHeight(x, z)
      const h = Math.max(0, y - surface) + size * 1.25
      const offset = shadowOffset(h)
      const u = x + offset.x,
        v = z + offset.z
      const slope = (taxiHeight(u + 0.1, v) - taxiHeight(u - 0.1, v)) * 5
      shadow.position.set(
        u,
        (plane.userData.runway ? surface : taxiHeight(u, v)) + 0.018,
        v,
      )
      shadow.rotation.set(
        -pi / 2,
        plane.rotation.y + pi,
        Math.atan(slope),
        'ZYX',
      )
      shadow.scale.setScalar(size)
      shadow.material.opacity =
        solar.direct * fade * 0.31 * clamp(1 - h / 24, 0, 1)
    },
  }
}
// Keep the simulated layer out of the way of reports. This is a visual
// exclusion zone in map units, not an operational separation rule.
export function conflictsWithReport(p, q) {
  if (Math.abs(p.y - q.y) > 5) return false
  if (Math.hypot(p.x - q.x, p.z - q.z) < 18) return true
  return map.runways.some(([[x, a], [u, b]]) => {
    const on = ({ x: v, z }) =>
      z >= a - 6 &&
      z <= b + 6 &&
      Math.abs(v - (x + ((u - x) * (z - a)) / (b - a))) < 3.5
    return on(p) && on(q)
  })
}
export function gateTraffic(k, anim) {
  return {
    shadows: new Map(),
    trackShadow(plane) {
      const { shadow, update } = aircraftShadow(k.group, plane)
      this.shadows.set(plane, shadow)
      anim.push(() => update())
    },
  }
}

export function runwayTraffic(k, anim) {
  const colours = [dark, 0xe05c4e, blue, 0x178b87, 0xf6af33]
  const planes = Array.from({ length: Math.ceil(flightPeriod / 67) }, (_, i) =>
    jet(colours[i % colours.length]),
  )
  for (const plane of planes) plane.userData.viewDynamic = true
  const gears = []
  for (const [i, p] of planes.entries()) {
    p.repaint(undefined, demoFleet[i % demoFleet.length])
    k.group.add(p)
    const wheels = new Kit()
    for (const [x, z] of [
      [-1.08, -0.62],
      [1.08, -0.62],
      [0, 4.16],
    ]) {
      wheels.cyl(0x70889a, x, 0.34, z, 0.1, 0.49)
      wheels.cyl(0x202e40, x, 0.097, z, 0.268, 0.29, 0.268, 0, pi / 2)
      wheels.cyl(0x9db6c3, x, 0.097, z, 0.125, 0.31, 0.125, 0, pi / 2)
    }
    const gear = wheels.finish(false)
    p.add(gear)
    gears.push(gear)
  }
  const jets = [jet(0x207d91, false, true), jet(0xf1a520, false, true)]
  jets[0].repaint(undefined, 'SQ')
  jets[1].repaint(undefined, 'TR')
  for (const plane of jets) plane.userData.viewDynamic = true
  const traffic = {
    planes,
    ...gateTraffic(k, anim),
    enabled: true,
    taxiing: jets,
    bridge: jets[0],
    closest(arriving) {
      const runway = arriving ? '02L' : '02C'
      return planes
        .filter((p) => p.visible && p.userData.runway === runway)
        .sort(
          (a, b) =>
            Math.abs(a.userData.elapsed - 31) -
            Math.abs(b.userData.elapsed - 31),
        )[0]
    },
  }
  const bridgePoint = (u) => {
    const p = circuit.getPoint((u + 1) % 1)
    p.y = taxiHeight(p.x, p.z) + 0.035
    return p
  }
  for (const [i, aircraft] of jets.entries()) {
    k.group.add(aircraft)
    aircraft.scale.setScalar(0.48)
    anim.push((t) => {
      const f = (t / bridgePeriod + 0.294 + i * 0.5) % 1
      const b = bridgePoint(f + 0.002)
        .sub(bridgePoint(f - 0.002))
        .normalize()
      aircraft.position.copy(bridgePoint(f))
      aircraft.visible =
        traffic.enabled && !traffic.conflict?.(aircraft.position)
      aircraft.rotation.set(-Math.asin(b.y), Math.atan2(b.x, b.z), 0, 'YXZ')
    })
  }
  anim.push((t) =>
    planes.forEach((plane, i) => {
      const state = airRoute(
        (t + 45 + (i * flightPeriod) / planes.length) % flightPeriod,
      )
      gears[i].scale.y = clamp(1 - (state.position.y - 2) / 4, 0.01, 1)
      gears[i].position.y = (1 - gears[i].scale.y) * 0.62
      plane.position.copy(state.position)
      plane.rotation.set(-state.pitch, state.yaw, 0, 'YXZ')
      plane.userData = {
        ...state,
        airline: plane.userData.airline,
        frame: plane.userData.frame,
      }
      plane.visible =
        traffic.enabled &&
        nearField(state.position) &&
        !traffic.conflict?.(state.position)
      const size = 0.52
      plane.scale.setScalar(size)
    }),
  )
  for (const p of [...planes, ...jets]) {
    const lights = new Kit()
    for (const side of [-1, 1])
      lights.ball(lit(0xfff8e4), side * 0.13, 0.4, 4.25, 0.104)
    const bulbs = lights.finish(false)
    bulbs.name = 'Forward lights'
    p.add(bulbs)
    traffic.trackShadow(p)
  }
  return traffic
}

// 100 model units = 1 km. Measure from the nearest point along the actual
// runway or taxiway, including the ends of the staggered runways.
const tracks = [...map.runways, ...map.taxi].flatMap((points) =>
  points.slice(1).map(([u, v], i) => {
    const [x, z] = points[i],
      dx = u - x,
      dz = v - z
    return { x, z, dx, dz, len: dx * dx + dz * dz || 1 }
  }),
)
export function nearField(p) {
  return tracks.some(({ x, z, dx, dz, len }) => {
    const a = p.x - x,
      b = p.z - z
    const f = clamp((a * dx + b * dz) / len, 0, 1)
    return (a - f * dx) ** 2 + (b - f * dz) ** 2 <= 10000
  })
}
export function observation(p, now, at) {
  const surface = p.alt_baro === 'ground'
  if (surface) {
    if (!p.flight?.trim().match(/^[A-Z]{2,3}\d/) || p.gs > 90) return null
    p = { ...p, alt_baro: 0, baro_rate: 0, track: p.track ?? 0, gs: p.gs ?? 0 }
  }
  const age = (at - now) / 1000 + p.seen_pos
  if (
    ![age, p.lat, p.lon, p.track, p.gs, p.alt_baro].every(Number.isFinite) ||
    age > 45 ||
    age < -5 ||
    (!surface && p.gs < 25) ||
    p.alt_baro < 0
  )
    return null
  const heading = pi - (p.track * pi) / 180 + map.bearing
  const x = (p.lon - 103.988) * 11128,
    z = (1.355 - p.lat) * 11057.5
  const speed = p.gs * 0.0514444,
    climb = ((p.baro_rate || 0) * 0.03048) / 60
  const elapsed = Math.max(age, 0)
  const c = Math.cos(map.bearing),
    s = Math.sin(map.bearing)
  const pos = V(c * x + s * z, p.alt_baro * 0.03048, -s * x + c * z)
  const velocity = V(
    speed * Math.sin(heading),
    climb,
    speed * Math.cos(heading),
  )
  pos.addScaledVector(velocity, elapsed)
  pos.y = Math.max(ground, pos.y)
  return nearField(pos) ? { pos, velocity, heading, age, surface } : null
}

// The adsb.lol API has no browser CORS headers. Read it through public
// CORS bridges, in order. Each bridge returns the JSON body or a text field.
const airspaceFeed = 'https://api.adsb.lol/v2/lat/1.355/lon/103.99/dist/3'
const airspaceProxies = [
  {
    url: 'https://r.jina.ai/' + airspaceFeed,
    headers: { 'x-no-cache': 'true', 'x-respond-with': 'text' },
  },
  { url: 'https://cors.cheap/' + airspaceFeed },
  {
    url:
      'https://api.microlink.io/?url=' +
      encodeURIComponent(airspaceFeed) +
      '&meta=false&text=true',
    unwrap: (body) => JSON.parse(body.data.text),
  },
]

function aircraft(p) {
  return (
    typeof p?.hex === 'string' &&
    p.hex &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    (p.flight == null || typeof p.flight === 'string')
  )
}

export async function readAirspace(load = fetch) {
  let error,
    wait = 0
  for (const source of airspaceProxies) {
    try {
      const res = await load(source.url, {
        cache: 'no-store',
        headers: source.headers,
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) {
        wait = Math.max(
          wait,
          1000 * Number(res.headers?.get('Retry-After') || 0),
        )
        error = new Error(
          res.status === 429 ? 'Feed quota reached' : 'Feed unavailable',
        )
        continue
      }
      const body = await res.json()
      const data = source.unwrap ? source.unwrap(body) : body
      if (!Array.isArray(data?.ac) || !Number.isFinite(data?.now))
        throw new Error('No fresh reports')
      data.ac = data.ac.filter(aircraft)
      return { data, date: res.headers?.get('Date') }
    } catch (err) {
      error = err
    }
  }
  if (error && wait) error.wait = wait
  throw error || new Error('Feed unavailable')
}

// Live map layer. All timestamps come from the receiver network. Only
// project fresh reports, and ease corrections when a new sample arrives.
export function airspace(scene, container, select) {
  const group = new T.Group()
  scene.add(group)
  // A small passing layer of stylised cloud banks provides parallax
  // in the chase camera when the airport is beyond the frame.
  const sky = new Kit()
  for (let i = 0; i < 22; i++) {
    const x = ((i * 43.26) % 70) - 35,
      z = ((i * i * 23.57 + i * 14.25) % 70) - 35
    const size = 1 + 0.4 * Math.sin(i * 4.62)
    for (let j = 0; j < 9; j++) {
      const r = (1.8 + 0.6 * Math.cos(i + j * 2)) * size
      sky.ball(
        0xf2fbff,
        x + Math.cos(j * 2.4) * Math.sqrt(j) * 1.15 * size,
        (j < 2 ? 1.7 : 0.3) * size,
        z + Math.sin(j * 2.4) * Math.sqrt(j) * 0.78 * size,
        r * 1.7,
        r * 1.1,
        r * 1.35,
      )
    }
  }
  const clouds = sky.finish(false)
  for (const o of clouds.children) {
    o.material = new T.MeshLambertMaterial({ transparent: false })
  }
  const layers = []
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++) {
      const tile = clouds.clone()
      layers.push([x, z, tile])
      group.add(tile)
    }
  const pool = [],
    active = new Map(),
    projectPoint = V(),
    used = []
  let timer,
    version = 0,
    latest = 0,
    latestLabel = '',
    liveCount = 0,
    error = '',
    retry = 0
  function callsignSlot(x, y, offset, top) {
    const h = y + offset
    if (h <= top || h >= innerHeight - 90) return false
    for (let i = 0; i < used.length; i += 2)
      if (Math.abs(used[i] - x) < 80 && Math.abs(used[i + 1] - h) < 28)
        return false
    return true
  }
  function acquire(hex, surface) {
    if (active.has(hex) && active.get(hex).surface !== surface) release(hex)
    if (active.has(hex)) return active.get(hex)
    const index = pool.findIndex((e) => e.surface === surface)
    let entry = index < 0 ? null : pool.splice(index, 1)[0]
    if (!entry) {
      const model = jet(blue, false, surface),
        label = document.createElement('button')
      label.className = 'callsign'
      const trail = new T.Line(
        new T.BufferGeometry().setAttribute(
          'position',
          new T.BufferAttribute(new Float32Array(9 * 3), 3),
        ),
        new T.LineBasicMaterial({
          color: 0x3282bb,
          transparent: true,
          opacity: 0.64,
        }),
      )
      trail.frustumCulled = false
      group.add(model, trail)
      container.append(label)
      entry = {
        projection: aircraftShadow(group, model),
        model,
        label,
        trail,
        surface,
        correction: V(),
        screen: { x: 0, y: 0, id: hex },
      }
    }
    active.set(hex, entry)
    liveCount++
    entry.label.onclick = () => select(hex)
    entry.model.visible = entry.trail.visible = true
    entry.velocity = null
    entry.history = []
    entry.fadeStart = undefined
    entry.correction.setScalar(0)
    return entry
  }
  function release(hex) {
    const e = active.get(hex)
    if (e.fadeStart === undefined) liveCount--
    e.projection.shadow.visible = e.model.visible = e.trail.visible = false
    e.label.hidden = true
    e.data = null
    active.delete(hex)
    pool.push(e)
  }
  async function poll(token) {
    if (token !== version) return
    let delay = 21000
    if (!document.hidden && Date.now() >= retry) {
      try {
        const { data, date } = await readAirspace()
        const { ac, now } = data
        if (token !== version) return
        if (!feed.sync(now, date)) throw new Error('No fresh reports')
        latest = now
        latestLabel = new Date(now).toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Singapore',
        })
        error = ''
        const at = feed.read()
        for (const p of ac) {
          const fix = observation(p, now, at)
          if (!fix) continue
          const e = acquire(p.hex, fix.surface)
          const kind = airframe(p.t)
          const changed = e.model.userData.frame !== kind
          if (changed) fitAirframe(e.model, kind, fix.surface)
          if (e.data) {
            e.correction.copy(e.model.position).sub(fix.pos)
            if (e.correction.length() > 130) e.correction.setScalar(0)
          }
          const fixAt = now - p.seen_pos * 1000
          if (fixAt > (e.history[0]?.time ?? 0)) {
            const raw = observation(p, now, fixAt)
            if (raw) e.history.unshift({ time: fixAt, pos: raw.pos })
            if (e.history.length > 8) e.history.pop()
          }
          e.received = at
          e.data = p
          e.now = now
          e.name = p.flight?.trim().replace(/@/g, '') || p.hex.toUpperCase()
          const operator = p.flight ? airline(e.name) : ''
          if (e.model.userData.airline !== operator || changed || !e.painted) {
            for (const child of e.model.children) {
              if (child.userData.originalMaterial)
                child.material = child.userData.originalMaterial
              delete child.userData.originalMaterial
            }
            e.model.repaint(blue, operator)
            e.painted = true
          }
          e.label.textContent = e.name
          e.label.title = [
            p.t,
            fix.surface ? 'Ground' : p.alt_baro + ' ft',
            Math.round(p.gs ?? 0) + ' kt',
          ]
            .filter(Boolean)
            .join(' · ')
        }
      } catch (err) {
        if (token !== version) return
        error = ['Feed quota reached', 'No fresh reports'].includes(err.message)
          ? err.message
          : 'Feed unavailable'
        delay = Math.max(60000, delay, err.wait || 0)
        retry = Date.now() + delay
      }
    }
    if (token === version) timer = setTimeout(() => poll(token), delay)
  }
  function set(enabled) {
    clearTimeout(timer)
    group.visible = enabled
    container.hidden = !enabled
    version++
    if (enabled) poll(version)
    else {
      for (const hex of active.keys()) release(hex)
      liveCount = 0
    }
  }
  set(false)
  return {
    set,
    radar(canvas, selected) {
      const current = active.get(selected)
      canvas.hidden = !current
      if (!current) return
      const ctx = canvas.getContext('2d')
      const radius = canvas.width / 2
      ctx.setTransform(radius / 80, 0, 0, radius / 80, radius, radius)
      ctx.clearRect(-80, -80, 160, 160)
      ctx.strokeStyle = '#b7d5e6'
      ctx.lineWidth = 0.75
      for (let r = 18; r <= 72; r += 18) {
        ctx.beginPath()
        ctx.arc(0, 0, r, 0, 2 * pi)
        ctx.stroke()
      }
      const c = Math.cos(map.bearing),
        s = Math.sin(map.bearing)
      const scale =
        67 /
        Math.max(
          110,
          Math.hypot(current.model.position.x, current.model.position.z) * 1.15,
        )
      const project = (p) => [
        (p.x * c - p.z * s) * scale,
        (p.x * s + p.z * c) * scale,
      ]
      ctx.fillStyle = '#245577'
      ctx.beginPath()
      ctx.arc(0, 0, 3, 0, 2 * pi)
      ctx.fill()
      ctx.font = 'bold 10px -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('SIN', 0, 14)
      ctx.fillText('N', 0, -59)
      for (const [id, e] of active) {
        const [x, y] = project(e.model.position)
        if (id !== selected && Math.hypot(x, y) < 70) {
          ctx.beginPath()
          ctx.arc(x, y, 2.4, 0, 2 * pi)
          ctx.fillStyle = '#8ba2b9'
          ctx.fill()
        }
      }
      ctx.strokeStyle = '#1479e4'
      ctx.lineWidth = 1.7
      ctx.beginPath()
      ctx.moveTo(...project(current.model.position))
      for (const point of current.history) ctx.lineTo(...project(point.pos))
      ctx.stroke()
      ctx.translate(...project(current.model.position))
      ctx.rotate(((current.data.track ?? 0) * pi) / 180)
      ctx.beginPath()
      ctx.moveTo(0, -9)
      ctx.lineTo(6, 7)
      ctx.lineTo(0, 4)
      ctx.lineTo(-6, 7)
      ctx.closePath()
      ctx.fillStyle = '#1479e4'
      ctx.fill()
    },
    get status() {
      if (!this.count)
        return error || (latest ? 'No fresh tracks' : 'Connecting…')
      return (
        (error ? 'Last update' : 'Live') +
        ' · ' +
        this.count +
        ' aircraft · ' +
        latestLabel +
        ' SGT'
      )
    },
    get count() {
      return liveCount
    },
    conflict(pos) {
      if (!group.visible) return false
      for (const e of active.values())
        if (conflictsWithReport(pos, e.model.position)) return true
      return false
    },
    occupied(pos) {
      for (const e of active.values())
        if (
          e.fadeStart === undefined &&
          e.data.alt_baro === 'ground' &&
          e.model.position.distanceTo(pos) < 4
        )
          return true
      return false
    },
    nearest() {
      let id,
        min = Infinity
      for (const [hex, e] of active)
        if (e.fadeStart === undefined && e.model.position.length() < min) {
          min = e.model.position.length()
          id = hex
        }
      return id
    },
    update(span, selected, visible = true, base = 0) {
      group.position.y = base
      group.visible = visible

      container.hidden = !visible
      const at = feed.read()
      for (const [id, e] of active) {
        const fix = observation(e.data, e.now, at)
        // Keep the aircraft moving as it fades. Remove it from selection.
        if (!fix) {
          if (e.fadeStart === undefined) {
            e.fadeStart = at
            e.fadeOrigin = e.model.position.clone()
            liveCount--
          }
          e.label.hidden = true
          e.trail.visible = false
          e.model.userData.screen = null
          const opacity = 1 - (at - e.fadeStart) / 4200
          if (opacity <= 0) release(id)
          else {
            if (e.velocity) {
              const pos = e.model.position.copy(e.fadeOrigin)
              pos.addScaledVector(e.velocity, (at - e.fadeStart) / 1000)
              pos.y = Math.max(ground, pos.y)
            }
            e.fadeMaterial ??= e.model.children[0].material.clone()
            e.fadeMaterial.transparent = true
            e.fadeMaterial.opacity = opacity
            e.projection.update(opacity)
            for (const child of e.model.children) {
              child.userData.originalMaterial ??= child.material
              child.material = e.fadeMaterial
            }
          }
          continue
        }
        if (e.fadeStart !== undefined) {
          e.fadeStart = undefined
          liveCount++
        }
        if (e.fadeMaterial)
          for (const child of e.model.children) {
            if (child.userData.originalMaterial)
              child.material = child.userData.originalMaterial
          }
        const { model, trail } = e
        model.position
          .copy(fix.pos)
          .addScaledVector(e.correction, Math.exp((e.received - at) / 1050))
        model.scale.setScalar(0.52)
        e.velocity = fix.velocity
        trail.visible = span > 110
        if (selected === id) {
          const pos = model.position
          for (const [x, z, tile] of layers) {
            tile.position.set(
              pos.x + x * 70 - ((pos.x * 0.21) % 70),
              pos.y - 12,
              pos.z + z * 70 - ((pos.z * 0.21) % 70),
            )
          }
        }
        model.rotation.set(
          -Math.atan2(fix.velocity.y, (e.data.gs ?? 0) * 0.0514444),
          fix.heading,
          0,
          'YXZ',
        )
        e.projection.update()
        const attr = trail.geometry.attributes.position
        attr.setXYZ(0, ...model.position)
        for (let j = 0; j < e.history.length; j++)
          attr.setXYZ(j + 1, ...e.history[j].pos)
        trail.geometry.setDrawRange(0, 1 + e.history.length)
        attr.needsUpdate = true
      }
      const entry =
        active.get(selected)?.fadeStart === undefined
          ? active.get(selected)
          : undefined
      for (const [, , tile] of layers)
        tile.visible = !!entry && span < 55 && entry.model.position.y > 48
      return entry
    },
    pick(x, y) {
      let hit,
        nearest = 24
      for (const e of active.values()) {
        const p = e.model.userData.screen
        if (!p) continue
        const d = Math.hypot(x - p.x, y - p.y)
        if (d < nearest) {
          hit = p.id
          nearest = d
        }
      }
      if (hit && group.visible) {
        select(hit)
        return true
      }
    },
    project(camera, selected, labels = true) {
      if (!group.visible) return
      used.length = 0
      const top = innerWidth < 721 ? 169 : innerWidth < 881 ? 145 : 90
      for (const [id, entry] of active) {
        const { model, label, fadeStart, screen } = entry
        if (fadeStart !== undefined) continue
        const v = projectPoint
          .copy(model.position)
          .add(group.position)
          .project(camera)
        const x = ((v.x + 1) * innerWidth) / 2,
          y = ((1 - v.y) * innerHeight) / 2
        // Keep each callsign on the same side of its aircraft.
        let slot = label.offsetY || 0
        if (slot) {
          if (!callsignSlot(x, y, slot, top)) slot = 0
        } else if (callsignSlot(x, y, -32, top)) slot = -32
        else if (callsignSlot(x, y, 32, top)) slot = 32
        label.hidden =
          !labels ||
          id === selected ||
          Math.abs(v.z) > 1 ||
          x < 84 ||
          x > innerWidth - 84 ||
          !slot
        if (Math.abs(v.z) <= 1) {
          screen.x = x
          screen.y = y
          screen.id = id
          model.userData.screen = screen
        } else model.userData.screen = null
        if (!label.hidden) {
          label.offsetY = slot
          used.push(x, y + slot)
          label.style.transform =
            'translate(-50%,-50%) translate(' +
            Math.round(x) +
            'px,' +
            Math.round(y + slot) +
            'px)'
        }
      }
    },
  }
}
