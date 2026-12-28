import { T, Kit, white, dark, blue, gold, pi, V, vehicle } from './kit.js'
import { spatialGrid } from './spatial.js'

// A gate polygon can include the checkpoint or end at its entrance.
// Look for a stretch with clear floor on both sides, nearest the scanners.
export function lounges(
  k,
  glass,
  signs,
  areas,
  inside,
  support,
  clear,
  reserved,
  entrances = [],
) {
  const gates = areas.filter((a) => a.kind === 'gate')
  const scanners = areas.filter((a) => a.kind === 'security')
  const doors = [],
    panels = []
  const panelGrid = spatialGrid(2)
  const blocked = (x, z, pad = 0.036) =>
    panelGrid.at(x, z).some((p) => {
      const u = x - p.x,
        v = z - p.z
      return (
        Math.abs(u) <= p.r + pad &&
        Math.abs(v) <= p.r + pad &&
        Math.abs(u * p.dx + v * p.dz) < p.r + pad &&
        Math.abs(u * p.dz - v * p.dx) < pad
      )
    })
  // Turn the partition into the two jambs. The room stays on the gate side.
  function panel(a, b) {
    const length = a.distanceTo(b)
    if (length > 0.25)
      for (const { at, yaw } of entrances) {
        const [x, z] = at(0),
          dx = (b.x - a.x) / length,
          dz = (b.z - a.z) / length
        const along = (x - a.x) * dx + (z - a.z) * dz
        const gap = (x - a.x) * dz - (z - a.z) * dx
        if (
          along < 0.125 ||
          length - along < 0.125 ||
          Math.abs(gap) > 0.2 ||
          Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) > 0.08
        )
          continue
        const side = dx * Math.cos(yaw) - dz * Math.sin(yaw) > 0 ? 1 : -1
        const start = a.clone().lerp(b, (along - 0.112) / length)
        const end = a.clone().lerp(b, (along + 0.112) / length)
        const jamb = (t) => {
          const [u, v] = at(t)
          return V(u, 0, v)
        }
        segment(a, start.clone())
        segment(start, jamb(-side * 0.112))
        segment(jamb(side * 0.112), end.clone())
        segment(end, b)
        return
      }
    segment(a, b)
  }
  function segment(a, b) {
    const d = a.distanceTo(b)
    if (d < 0.008) return
    const panel = {
      x: (a.x + b.x) / 2,
      z: (a.z + b.z) / 2,
      r: d / 2,
      dx: (a.x - b.x) / d,
      dz: (a.z - b.z) / d,
    }
    panels.push(panel)
    panelGrid.around(panel, panel.x, panel.z, panel.r + 0.3)
    glass.line(0x75bed0, a.setY(0.169), b.setY(0.169), 0.014, 0.31)
    for (const [y, h, tint] of [
      [0.025, 0.028, 0x648797],
      [0.157, 0.009, 0xdbf6fd],
      [0.331, 0.019, 0x426379],
    ]) {
      k.line(tint, a.setY(y), b.setY(y), 0.021, h)
    }
    const n = Math.ceil(d / 0.66)
    for (let i = 0; i < n; i++) {
      const p = a.clone().lerp(b, i / n)
      k.box(0x789ba4, p.x, 0.171, p.z, 0.019, 0.323, 0.019)
    }
  }
  for (const g of gates) {
    const targets = g.scanner ? [g.scanner] : scanners
    let door,
      best = Infinity
    // Smooth short sawtooth edges on the seating polygons. The
    // glass follows the aisle rather than folding around each seat.
    const outline = g.p.map(([x, z], j, p) => {
      const [a, b] = p.at(j - 1),
        [u, v] = p[(j + 1) % p.length]
      if (Math.max(Math.hypot(x - a, z - b), Math.hypot(x - u, z - v)) > 0.25)
        return [x, z]
      return [(a + 2 * x + u) / 4, (b + 2 * z + v) / 4]
    })
    const edges = outline.map(([x, z], j) => {
      const [u, v] = outline[(j + 1) % outline.length]
      const d = Math.hypot(x - u, z - v)
      const dx = (u - x) / d,
        dz = (v - z) / d
      const at = (t, h = 0) => V(x + dx * t - dz * h, 0, z + dz * t + dx * h)
      for (let t = 0.22; t < d - 0.215; t += 0.085) {
        const p = at(t)
        const score =
          Math.min(...targets.map((q) => Math.hypot(q.x - p.x, q.z - p.z))) +
          0.032 / Math.min(t, d - t)
        if (score >= best) continue
        const good = [-0.23, -0.11, 0, 0.11, 0.23].every((h) => {
          const q = at(t, h)
          return (
            support(q.x, q.z) &&
            clear(q.x, q.z) &&
            !blocked(q.x, q.z, 0.08) &&
            !reserved(q.x, q.z)
          )
        })
        if (
          !good ||
          gates.some(
            (other) =>
              other !== g &&
              [-0.15, 0.15].some((h) => {
                const q = at(t, h)
                return inside(other, q.x, q.z)
              }),
          )
        )
          continue
        best = score
        door = { x: p.x, z: p.z, dx, dz, room: g }
      }
      return { at, d }
    })
    if (!door) continue
    doors.push(door)
    const { x, z, dx, dz } = door
    const yaw = Math.atan2(-dz, dx)
    for (const { at, d } of edges) {
      const n = Math.ceil(d / 0.054)
      let start = 0
      for (let j = 0; j < n; j++) {
        const p = at(((j + 0.5) * d) / n)
        // Leave the jet bridge throat, public travelators and stair approaches open.
        if (
          !support(p.x, p.z) ||
          reserved(p.x, p.z) ||
          blocked(p.x, p.z, 0.012) ||
          doors.some((q) => {
            const u = p.x - q.x,
              v = p.z - q.z
            return (
              Math.abs(u * q.dx + v * q.dz) < 0.177 &&
              Math.abs(u * q.dz - v * q.dx) < 0.31
            )
          })
        ) {
          if (start < j) panel(at((start * d) / n), at((j * d) / n))
          start = j + 1
        }
      }
      if (start < n) panel(at((start * d) / n), at(d))
    }
    for (const s of [-1, 1]) {
      k.box(
        dark,
        x + s * 0.18 * dx,
        0.183,
        z + s * 0.18 * dz,
        0.033,
        0.344,
        0.055,
        yaw,
      )
      k.box(
        0x4ef3a4,
        x + s * 0.18 * dx,
        0.234,
        z + s * 0.18 * dz,
        0.035,
        0.038,
        0.059,
        yaw,
      )
      signs.sign(
        'Screening',
        dark,
        x - s * 0.036 * dz,
        0.384,
        z + s * 0.036 * dx,
        yaw + (s < 0 ? pi : 0),
        0.48,
      )
    }
    k.box(dark, x, 0.384, z, 0.5, 0.108, 0.066, yaw)
  }
  return { doors, panels, blocked }
}

export function roomEdges(p, contains) {
  return p.map(([x, z], i) => {
    const [a, b] = p[(i + 1) % p.length],
      length = Math.hypot(a - x, b - z)
    const c = (a - x) / length,
      d = (b - z) / length
    const sign = contains((x + a) / 2 - d * 0.005, (z + b) / 2 + c * 0.005)
      ? -1
      : 1
    return {
      length,
      yaw: Math.atan2(-sign * d, sign * c),
      at: (u, v = 0) => [x + c * u - sign * d * v, z + d * u + sign * c * v],
    }
  })
}
// Several service labels can share an entrance. Keep the recess open.
export function fittedRooms(k, s, plans, points, inside) {
  const result = []
  const walls = new Set()
  for (const plan of plans) {
    const { labels, p, u } = plan
    const pins = points.filter((q) =>
      labels.some(([x, z]) => q.x === x && q.z === z),
    )
    const contains = (x, z) => inside(plan, x, z)
    const edges = roomEdges(p, contains)
    const edge = edges[plan.edge],
      { yaw } = edge,
      [x, z] = edge.at(u)
    const color = pins.some((q) => q.kind === 'wc')
      ? 0x438997
      : pins.some((q) => /baby/i.test(q.title))
        ? 0xc97c67
        : 0x377888
    s.plate(p, 0.311, 0.034, 0xe1f3f1)
    function wall([a, b], [c, d]) {
      // Adjacent rooms use one wall.
      const key = [
        [a, b],
        [c, d],
      ]
        .map((p) => p.map((v) => v.toFixed(4)).join(','))
        .sort()
        .join('/')
      if (walls.has(key)) return
      walls.add(key)
      k.line(color, V(a, 0.165, b), V(c, 0.165, d), 0.023, 0.31)
    }
    for (const e of edges) {
      if (e !== edge) wall(e.at(0), e.at(e.length))
      else {
        for (const side of [-1, 1]) {
          const t = u + side * 0.112
          wall(e.at(side < 0 ? 0 : e.length), e.at(t))
          wall(e.at(t), e.at(t, -0.16))
        }
        wall(e.at(u - 0.112, -0.16), e.at(u + 0.112, -0.16))
      }
    }
    const sign = new Kit()
    bathroomSign(sign, pins)
    k.merge(sign, x - 0.26 * Math.sin(yaw), 0, z - 0.26 * Math.cos(yaw), yaw)
    const entry = (a, b) => {
      const dx = a - x,
        dz = b - z
      const depth = dx * Math.sin(yaw) + dz * Math.cos(yaw)
      return (
        depth > -0.112 &&
        depth < 0.32 &&
        Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < 0.083
      )
    }
    result.push({ pins, p, x, z, yaw, contains, entry })
  }
  return result
}

function bathroomSign(m, pins) {
  if (!pins.some((q) => q.kind === 'wc')) {
    const baby = pins.some((q) => /baby/i.test(q.title))
    m.box(baby ? 0xc97c67 : blue, 0, 0.368, 0.303, 0.156, 0.12, 0.032)
    for (const side of [-1, 1]) {
      const z = 0.303 + side * 0.018
      m.ball(white, 0, 0.397, z, 0.028, 0.028, 0.009)
      m.box(white, 0, 0.36, z, 0.027, 0.042, 0.006)
      if (baby)
        for (const dx of [-1, 1])
          m.box(white, 0.022 * dx, 0.364, z, 0.014, 0.053, 0.006, 0, dx * 0.65)
      else {
        m.box(white, 0.023, 0.353, z, 0.062, 0.013, 0.006)
        m.cyl(white, -0.015, 0.345, z, 0.05, 0.008, 0.05, 0, 0, pi / 2)
      }
    }
    return
  }
  // Paired illuminated pictograms over a doorless vestibule. The
  // symbols are raised on both faces, independent of font support.
  for (const side of [-1, 1]) {
    const cx = side * 0.059
    m.box(side === 1 ? 0xd64177 : blue, cx, 0.368, 0.304, 0.116, 0.121, 0.032)
    for (const face of [-1, 1]) {
      const z = 0.304 + face * 0.018
      m.ball(white, cx, 0.403, z, 0.021, 0.021, 0.009)
      m.box(white, cx, 0.371, z, 0.022, 0.036, 0.005)
      for (const sign of [-1, 1]) {
        m.box(white, cx + sign * 0.008, 0.34, z, 0.009, 0.032, 0.005)
        m.box(
          white,
          cx + sign * 0.017,
          0.375,
          z,
          0.008,
          0.029,
          0.005,
          0,
          0,
          sign * (side === 1 ? 0.34 : 0.05),
        )
      }
      if (side === 1) m.cyl(white, cx, 0.361, z, 0.025, 0.031, 0.006)
      if (side === 1) m.box(white, cx, 0.352, z, 0.041, 0.012, 0.006)
    }
  }
}
export function restrooms(k, points, open, fits) {
  const rooms = []
  for (const p of points.filter((p) => p.kind === 'wc')) {
    if (rooms.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.55)) continue
    let room
    search: for (const scale of [1, 0.78, 0.61]) {
      for (const [u, v] of [
        [0, 0],
        [0.2, 0],
        [-0.2, 0],
        [0, 0.2],
        [0, -0.2],
        [0.37, 0],
        [-0.37, 0],
        [0, 0.37],
        [0, -0.37],
      ]) {
        const x = p.x + u,
          z = p.z + v
        for (let i = 0; i < 4; i++) {
          const yaw = (i * pi) / 2,
            c = Math.cos(yaw),
            s = Math.sin(yaw)
          const ok = (a, b) =>
            fits(x + scale * (a * c + b * s), z + scale * (b * c - a * s))
          if (
            ![-0.37, 0, 0.37].every((a) =>
              [-0.27, 0, 0.27].every((b) => ok(a, b)),
            ) ||
            !ok(0, 0.45) ||
            !ok(0, 0.31) ||
            !ok(0, 0.2) ||
            !Array.from(
              { length: 14 },
              (_, j) => 0.274 * scale + j * 0.02,
            ).every(
              (t) =>
                open(x + t * s, z + t * c) &&
                !rooms.some(
                  (r) =>
                    Math.abs(r.x - x - t * s) < r.rx + 0.05 &&
                    Math.abs(r.z - z - t * c) < r.rz + 0.05,
                ),
            )
          )
            continue
          if (rooms.some((r) => Math.hypot(r.x - x, r.z - z) < 0.83 * scale))
            continue
          room = {
            x,
            z,
            yaw,
            scale,
            pins: [p],
            entry(px, pz) {
              const u = ((px - x) * c - (pz - z) * s) / scale
              const v = ((px - x) * s + (pz - z) * c) / scale
              return Math.abs(u) < 0.092 && v > 0.16 && v < 0.51
            },
            rx: (i % 2 ? 0.27 : 0.36) * scale,
            rz: (i % 2 ? 0.36 : 0.27) * scale,
          }
          break search
        }
      }
    }
    if (!room) continue
    const { x, z, yaw, scale } = room
    rooms.push(room)
    const tile = 0xe1f3f1,
      teal = 0x438997
    const m = new Kit()
    m.box(tile, 0, 0.015, 0, 0.74, 0.025, 0.54)
    m.box(teal, 0, 0.174, -0.267, 0.74, 0.31, 0.023)
    for (const side of [-1, 1])
      m.box(teal, side * 0.36, 0.167, 0, 0.022, 0.29, 0.54)
    // Keep the full room opaque on every cut, leaving only the vestibule.
    m.box(tile, 0, 0.328, 0, 0.76, 0.034, 0.568)
    for (const side of [-1, 1]) {
      m.box(teal, side * 0.251, 0.171, 0.26, 0.236, 0.304, 0.028)
      m.box(white, side * 0.132, 0.171, 0.26, 0.019, 0.31, 0.038)
    }
    m.box(teal, 0, 0.164, 0.085, 0.334, 0.285, 0.024)
    m.box(white, 0, 0.311, 0.085, 0.344, 0.014, 0.03)
    bathroomSign(m, [p])
    const resize = new T.Matrix4().makeScale(scale, 1, scale)
    for (const pieces of m.parts.values())
      for (const [mat] of pieces) mat.premultiply(resize)
    k.merge(m, x, 0, z, yaw)
  }
  return rooms
}

// The public plans locate the taxi queues. The rank and its tunnel
// mouths are illustrative, bounded by the B1 excavation.
export function interchange(k, signs, level, points, links) {
  const taxi = points.filter((p) => p.title === 'Taxi Queue')
  function board(title, x, z, width, yaw = 0, h = 0.395, color = dark) {
    k.box(color, x, h, z, width, 0.13, 0.051, yaw)
    for (const i of [-1, 1]) {
      signs.sign(
        title,
        color,
        x + 0.028 * i * Math.sin(yaw),
        h,
        z + 0.028 * i * Math.cos(yaw),
        yaw + (i < 0 ? pi : 0),
        width * 0.93,
      )
      k.cyl(
        0x91a9b4,
        x + 0.48 * width * i * Math.cos(yaw),
        h / 2,
        z - 0.48 * width * i * Math.sin(yaw),
        0.023,
        h,
      )
    }
  }
  if (level === 't1.b1') {
    k.box(0x536371, -4.15, -0.091, -68.32, 15.3, 0.174, 0.84)
    k.box(0x93acbb, -4.15, 0.104, -68.734, 15.34, 0.293, 0.053)
    k.box(white, -4.15, 0.254, -68.734, 15.34, 0.031, 0.062)
    k.box(gold, -4.15, 0.009, -67.939, 15.3, 0.018, 0.028)
    for (let x = -11.53; x < 3.25; x += 0.53)
      k.box(white, x, 0.001, -68.33, 0.29, 0.007, 0.015)
    for (const x of [-11.68, 3.37]) {
      for (const s of [-1, 1])
        k.box(0x7a96a4, x, 0.19, -68.32 + s * 0.41, 0.084, 0.391, 0.054)
      k.box(0xb7cbd2, x, 0.412, -68.32, 0.29, 0.085, 0.88)
      k.box(0xffdc7a, x, 0.366, -68.32, 0.295, 0.021, 0.73)
    }
    for (const { x } of taxi) {
      board('Taxi  ↓', x, -67.861, 0.554)
      for (let i = -2; i <= 2; i++) {
        const u = x + i * 0.63
        if (i !== 1) {
          const cab = vehicle(i % 2 === 0 ? blue : gold)
          cab.box(white, 0, 0.201, 0, 0.094, 0.037, 0.066)
          k.merge(cab, u, 0, -68.135, pi / 2)
        }
        k.box(white, u - 0.31, 0.001, -68.131, 0.014, 0.006, 0.29)
      }
    }
    return taxi
  }
  if (level === 't1.l1') {
    for (const p of links) {
      board('↑  Jewel', p.x, -69.64, 0.806, pi, 0.425, 0x117367)
      for (let j = -1; j <= 1; j++)
        k.box(0xb9dccc, p.x + j * 0.034, 0.011, -69.15, 0.018, 0.002, 0.51)
    }
  }
  if (level === 't1.l2') {
    board('T1  •  Departures', -6.49, -72.126, 1.18, 0, 0.486, 0x175687)
  }
  if (level === 't3.l2') {
    k.box(0xd3cdbb, -16.184, 0.015, 10.334, 0.136, 0.044, 1.66)
    k.box(gold, -16.121, 0.04, 10.334, 0.027, 0.013, 1.66)
    board('First Class', -16.183, 10.33, 0.76, pi / 2, 0.461)
    for (let j = -2; j <= 2; j++)
      k.cyl(0x668395, -16.153, 0.087, 10.334 + j * 0.356, 0.032, 0.128)
  }
  return []
}
