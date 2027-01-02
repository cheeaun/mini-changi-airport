import doorMarkers from '../data/doors.json' with { type: 'json' }
import { palm } from './landscape.js'
import { heights, levelHeight } from './grade.js'
import {
  T,
  illuminateHall,
  lit,
  Kit,
  white,
  dark,
  blue,
  gold,
  vehicle,
  pi,
  sin,
  cos,
} from './kit.js'
import { shopSigns } from './shops.js'

import { porticos } from './frontage.js'

function waiting(k, x, z, i) {
  const skin = [0xc18863, 0xeeb58a, 0xc99060][i % 3]
  k.cyl(0x324053, x, 0.11, z, 0.074, 0.09)
  k.cyl(
    [0x255a84, 0x169886, 0xc34f41, 0xf2a937][i % 4],
    x,
    0.173,
    z,
    0.107,
    0.1,
  )
  k.ball(skin, x, 0.251, z, 0.096)
  k.ball(0x433438, x, 0.279, z, 0.108, 0.074, 0.112)
  k.box(0x455c68, x + 0.091, 0.155, z, 0.012, 0.106, 0.014)
  k.box(i % 2 ? gold : blue, x + 0.091, 0.114, z, 0.071, 0.107, 0.071)
}
function populate(p, roof, anim) {
  const asphalt = new T.BoxGeometry()
  const { x, z, a, w, doors, curb, width, level, basement, t1, t3 } = p
  const k = new Kit(),
    labels = shopSigns(k, [])
  const departure = level.endsWith('l2')
  const color = departure ? 0x216fa3 : 0x008675
  const lift = Math.max(0, levelHeight(level) - heights.L2)
  const lane = curb + width / 2
  const inset = roof ? Math.max(0.61, p.inset) : p.inset
  k.box(
    lit(0xd6d4c6, 0x8c8068),
    0,
    -0.033,
    (curb - inset) / 2,
    w,
    0.164,
    curb + inset,
  )
  if (lift && !roof) {
    // T3 L2 is a tall floor. Fill the gap below its raised kerb platform.
    k.box(0x6b7c83, 0, -lift / 2, (curb - inset) / 2, w, lift, curb + inset)
  }
  if (level.endsWith('l1')) k.box(0x9caeb2, 0, -0.153, curb / 2, w, 0.156, curb)
  k.box(white, 0, 0.025, curb, w, 0.071, 0.042)
  k.box(0xf4c458, 0, 0.027, curb + 0.04, w, 0.012, 0.037)
  // Departure traffic runs on the mapped viaduct itself. Only draw a
  // separate carriageway where the plan shows a covered arrival bay.
  if (basement || (!departure && level !== 't2.l1')) {
    k.put(
      asphalt,
      t3 ? 0xa45446 : basement ? 0x4a5d70 : 0x657684,
      0,
      -0.059,
      lane,
      w,
      0.149,
      width,
    )
    for (let u = -w / 2 + 0.36; u < w / 2 - 0.22; u += 0.96)
      k.box(white, u, 0.021, lane - 0.113, 0.44, 0.009, 0.021)
    k.box(white, 0, 0.027, curb + width - 0.048, w, 0.009, 0.026)
  }
  // Numbered bays, wheel guards and the planting strip along the
  // open side of the sheltered pick-up lane.
  if (t3 && !departure) {
    const edge = curb + width
    const count = Math.ceil(w / 0.23)
    for (let j = 0; j < count; j++)
      k.box(
        j % 2 ? 0x343f47 : 0xf6b13f,
        ((j + 0.5) * w) / count - w / 2,
        0.05,
        edge,
        w / count,
        0.075,
        0.062,
      )
    for (let u = -w / 2 + 1.04; u < w / 2 - 0.5; u += 2.26) {
      k.box(0xced7d6, u, 0.25, edge + 0.075, 0.165, 0.5, 0.164)
      k.box(0x34494f, u, 0.07, edge + 0.075, 0.186, 0.108, 0.186)
      k.box(0xfec75d, u, 0.135, edge + 0.075, 0.187, 0.025, 0.187)
      k.box(white, u, 0.035, lane + 0.18, 0.48, 0.012, 0.037)
      for (const side of [-1, 1])
        k.line(
          white,
          [u - 0.21, 0.035, lane + 0.18],
          [u - 0.08, 0.035, lane + 0.18 + side * 0.087],
          0.031,
          0.012,
        )
    }
    if (!basement) {
      k.box(0x697f81, 0, 0.032, edge + 0.24, w, 0.23, 0.29)
      for (let i = 0; i < 54; i++) {
        const u = (i - 26.5) * 0.388
        k.ball(
          i % 2 ? 0x419655 : 0x5eb962,
          u,
          0.193,
          edge + 0.25,
          0.466,
          0.21,
          0.26,
        )
        if (i % 7 === 2) palm(k, u, 0.09, edge + 0.26, 0.234)
      }
    }
  }
  if (basement || (!departure && (t3 || level === 't4.l1'))) {
    for (const s of [-1, 1]) {
      const u = (s * w) / 2
      if (!basement) k.box(dark, u, 0.247, lane, 0.042, 0.505, width)
      k.box(white, u - s * 0.396, 0.516, lane, 0.87, 0.059, width + 0.07)
      for (const dir of [-1, 1])
        k.box(
          0x9fb2ba,
          u - s * 0.39,
          0.24,
          lane + dir * width * 0.5,
          0.82,
          0.48,
          0.048,
        )
      for (const f of [-1, 1]) {
        k.box(0xb1c0ce, u, 0.246, lane + f * width * 0.5, 0.17, 0.512, 0.076)
        k.box(
          lit(0xffda8d),
          u - s * 0.088,
          0.429,
          lane + f * width * 0.34,
          0.04,
          0.036,
          0.219,
        )
      }
    }
  }
  if (!roof) {
    const glass = new Kit()
    let last = -w / 2
    for (const u of [...doors, w / 2 + 0.245].sort((a, b) => a - b)) {
      const end = u - 0.245,
        span = end - last
      if (span > 0.01) {
        const n = Math.ceil(span / 0.61)
        glass.box(0x61b0ca, last + span / 2, 0.183, 0, span, 0.287, 0.028)
        k.box(0x87abc0, last + span / 2, 0.082, 0, span, 0.059, 0.037)
        k.box(white, last + span / 2, 0.329, 0, span, 0.031, 0.051)
        for (let i = 0; i <= n; i++)
          k.box(0x7395a1, last + (i * span) / n, 0.186, 0, 0.021, 0.306, 0.043)
      }
      last = u + 0.245
    }
    for (const u of doors) {
      k.box(color, u, 0.351, 0, 0.627, 0.066, 0.084)
      k.box(lit(white), u, 0.34, 0.045, 0.35, 0.014, 0.01)
      k.box(0x57efb5, u, 0.318, 0.048, 0.061, 0.018, 0.01)
      for (const side of [-1, 1]) {
        k.box(white, u + 0.249 * side, 0.183, 0.021, 0.032, 0.307, 0.067)
        glass.box(0x5b9db7, u + 0.317 * side, 0.177, 0.036, 0.119, 0.241, 0.023)
      }
    }
    const shell = glass.finish(false)
    shell.name = 'Entrance glazing'
    for (const part of shell.children) {
      part.material = part.material.clone()
      part.material.transparent = true
      part.material.opacity = 0.48
      part.material.depthWrite = false
    }
    k.group.add(shell)
  }
  // Continuous projecting lattice above Terminal 3's kerb.
  if (roof && t3) {
    const h = 1.49
    for (let j = 0; j <= 16; j++) {
      const u = w * (j / 16 - 0.5)
      k.box(0x507989, u, h, 0.66, 0.061, 0.082, 4.04)
      if (j % 2 === 0) {
        k.cyl(0x7c9ca8, u, (h - lift) / 2, 0.32, 0.093, h + lift)
        k.line(0x9cbcc7, [u, h - 0.54, 0.32], [u, h, 1.72], 0.046)
      }
      if (j < 16) {
        k.box(
          lit(0xa5cdd6, 0x958972),
          u + w / 32,
          h - 0.043,
          0.66,
          w / 16 - 0.04,
          0.026,
          3.92,
        )
        k.box(lit(0xffdb91), u + w / 32, h - 0.084, 1.37, 0.88, 0.033, 0.046)
      }
    }
    for (let i = 0; i <= 12; i++)
      k.box(0x456b80, 0, h + 0.035, -1.35 + i * 0.334, w, 0.039, 0.033)
  }
  for (const [i, u] of doors.entries()) {
    // Doors on the T4 return and opposite T1 kerbs run in reverse order.
    const marker = doorMarkers.find(
      ([l, , dx, dz]) =>
        l === level &&
        Math.hypot(dx - x - cos(a) * u, dz - z + sin(a) * u) < 0.5,
    )
    const number =
      marker?.[1].replace(/^(Door|Entrance) /, '').replace(' and ', '–') ??
      (departure ? i + 1 : '')
    const h = !departure ? 0.384 : 0.51
    const v = curb - 0.18
    if (!basement || !t1) {
      for (const s of [-1, 1]) {
        k.cyl(0xb7c8c7, u + s * 0.53, h / 2, v, 0.066, h)
        k.box(lit(0xffdc80), u + s * 0.53, 0.14, v, 0.08, 0.036, 0.081)
      }
      if (roof && !t3) {
        k.box(white, u, h + 0.057, v - 0.32, 1.69, 0.059, 1.27)
        for (let j = -2; j <= 2; j++)
          k.box(0x85bfd0, u + j * 0.303, h + 0.096, v - 0.31, 0.27, 0.034, 1.07)
      }
      if (i % 3 === 1 && !t1) {
        for (let j = -3; j <= 3; j++)
          k.box(white, u + j * 0.113, 0.029, lane, 0.065, 0.012, width * 0.86)
      }
    } else k.cyl(0xa4b5b8, u - 0.357, h / 2, v, 0.064, h)
    k.box(color, u, h, v, 0.91, 0.136, 0.045)
    for (const side of [-1, 1])
      labels.sign(
        (departure ? 'Departures ' : basement ? 'Pick-up ' : 'Arrivals ') +
          number,
        color,
        u,
        h,
        v + side * 0.025,
        side > 0 ? 0 : pi,
        0.86,
      )
    for (let j = 0; j < 2 + (i % 2); j++)
      waiting(k, u + (j % 2 ? 0.293 : -0.293), v - 0.046 - j * 0.088, i + j)
    if (i % 3 !== 1) {
      const car = vehicle([white, 0x3788e3, 0x24a7a7, gold][i % 4], !!(i % 2))
      if (i % 2) car.box(white, 0, 0.202, 0, 0.092, 0.04, 0.051)
      k.merge(car, u + 0.056, 0.021, curb + 0.226, -pi / 2)
      for (let s of [-1, 1])
        k.box(
          white,
          u + 0.056 + s * 0.36,
          0.029,
          curb + 0.208,
          0.022,
          0.015,
          0.283,
        )
    }
  }
  // A cab leaves the through lane, dwells alongside the footway and rejoins.
  // Only enclosed pickup lanes can hide a turn behind a tunnel portal.
  // Outdoor traffic follows the continuous road circuits in roads.js.
  if ((basement || level === 't3.l1') && doors.length > 1) {
    const car = vehicle(0x228ad3)
    car.box(white, 0, 0.2, 0, 0.095, 0.039, 0.051)
    const cab = car.finish(false)
    cab.name = 'Pickup taxi'
    cab.userData.viewDynamic = true
    k.group.add(cab)
    const halt = doors[1],
      start = w / 2,
      leg = w / 0.77,
      pause = 12
    anim.push((t) => {
      if (!k.group.visible) return
      const elapsed = (t + Math.abs(z * 3.57)) % (leg + pause)
      const stop = (start - halt) / 0.77
      const u =
        start - 0.77 * (elapsed - Math.max(0, Math.min(pause, elapsed - stop)))
      const d = Math.abs(u - halt),
        f = Math.min(1, d / 1.74)
      const v = curb + 0.21 + 0.568 * f * f * (3 - 2 * f)
      cab.position.set(u, 0.021, v)
      cab.rotation.y = -pi / 2 - Math.sign(u - halt) * f * (1 - f) * 1.47
      cab.visible = Math.abs(u) < start - 0.32
    })
  }
  labels.finish()
  const g = k.finish()
  illuminateHall(g)
  for (const mesh of g.children)
    if (mesh.geometry === asphalt) {
      mesh.name = 'Covered pickup pavement'
    }
  g.rotation.y = a
  g.position.set(x, 0, z)
  g.name = 'Kerb portico'
  g.userData.viewDynamic = true
  return g
}
export function kerbs(root, anim) {
  const parts = []
  for (const p of porticos) {
    const g = populate(p, false, anim)
    root.add(g)
    parts.push({ g, p })
    if (p.level.endsWith('.l2')) {
      const ext = populate(p, true, anim)
      ext.position.y = levelHeight(p.level)
      root.add(ext)
      parts.push({ g: ext, p, roof: true })
    }
  }
  return (decks) => {
    for (const { p, g, roof } of parts) {
      const m = decks[Number(p.level[1]) - 1]
      const arrival = p.level.endsWith('.l1')
      g.visible = arrival
        ? !decks.length || (m && m.group.position.y >= levelHeight(p.level))
        : roof
          ? !decks.length
          : !!m && m.group.position.y >= levelHeight(p.level)
      if (!roof && g.visible) g.position.y = levelHeight(p.level)
    }
  }
}
