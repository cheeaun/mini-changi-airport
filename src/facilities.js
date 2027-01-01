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
  gateCut = () => false,
  gateClip = null,
  gateDoors = [],
  roomObstacles = [],
  wallOpen = () => false,
) {
  const gates = areas.filter((a) => a.kind === 'gate')
  const scanners = areas.filter((a) => a.kind === 'security')
  const doors = [],
    panels = []
  const panelGrid = spatialGrid(2)
  const edgeDistance = (x, z, p) => {
    let best = Infinity
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i],
        [bx, bz] = p[(i + 1) % p.length],
        ex = bx - ax,
        ez = bz - az,
        len = ex * ex + ez * ez || 1,
        t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len))
      best = Math.min(best, Math.hypot(x - ax - t * ex, z - az - t * ez))
    }
    return best
  }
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
  // Overlapping room outlines share one wall. Remove the second copy so
  // adjacent holdrooms do not render double glazing.
  function segment(a, b) {
    const d = a.distanceTo(b)
    if (d < 0.008) return
    const dx = (b.x - a.x) / d,
      dz = (b.z - a.z) / d
    let intervals = [[0, d]]
    for (const q of panels) {
      if (Math.abs(q.dx * dx + q.dz * dz) < 0.995) continue
      if (Math.abs((q.x - a.x) * dz - (q.z - a.z) * dx) > 0.035) continue
      const proj = (x, z) => (x - a.x) * dx + (z - a.z) * dz
      const t0 = proj(q.x - q.dx * q.r, q.z - q.dz * q.r),
        t1 = proj(q.x + q.dx * q.r, q.z + q.dz * q.r),
        o0 = Math.max(0, Math.min(t0, t1)),
        o1 = Math.min(d, Math.max(t0, t1))
      if (o1 - o0 <= 0.01) continue
      const next = []
      for (const [s0, s1] of intervals) {
        if (o1 <= s0 || o0 >= s1) {
          next.push([s0, s1])
          continue
        }
        if (o0 > s0) next.push([s0, o0])
        if (o1 < s1) next.push([o1, s1])
      }
      intervals = next
      if (!intervals.length) return
    }
    for (const [s0, s1] of intervals) {
      if (s1 - s0 < 0.012) continue
      addPanel(a.clone().lerp(b, s0 / d), a.clone().lerp(b, s1 / d))
    }
  }
  const inPoly = (p, x, z) => {
    let insideNow = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, zi] = p[i],
        [xj, zj] = p[j]
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
        insideNow = !insideNow
    }
    return insideNow
  }
  const inRoom = (x, z) => roomObstacles.some((p) => inPoly(p, x, z))
  // Turn the partition into the two jambs. The room stays on the gate side.
  function panel(a, b, room) {
    if (!gateClip) return panelCore(a, b)
    for (const [ax, az, bx, bz] of gateClip(a.x, a.z, b.x, b.z, room)) {
      if (Math.hypot(bx - ax, bz - az) < 0.008) continue
      panelCore(V(ax, 0, az), V(bx, 0, bz))
    }
  }
  function panelCore(a, b) {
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
  function addPanel(a, b) {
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
  const rooms = []
  for (const g of gates) {
    const targetSets = g.scanners?.length
      ? g.scanners.map((q) => [q])
      : [g.scanner ? [g.scanner] : g.scannerZone ? [g.scannerZone] : scanners]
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
      const bridge = gateDoors.some(([gx, gz]) => {
        const t = Math.max(0, Math.min(1, ((gx - x) * dx + (gz - z) * dz) / d))
        return Math.hypot(gx - (x + dx * d * t), gz - (z + dz * d * t)) < 0.15
      })
      return { at, d, dx, dz, bridge }
    })
    const placed = []
    for (const targets of targetSets) {
      let door,
        best = Infinity,
        fallback = null,
        fallbackBest = Infinity,
        loose = null,
        looseBest = Infinity
      for (const { at, d, dx, dz, bridge } of edges) {
        for (let t = 0.31; t < d - 0.305; t += 0.085) {
          const p = at(t)
          // Keep a short screening passage between the entry and every bridge door.
          if (
            gateDoors.some(([gx, gz]) => Math.hypot(gx - p.x, gz - p.z) < 0.7)
          )
            continue
          if (placed.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.5))
            continue
          const zoneGap = Math.min(
              ...targets.map((q) =>
                inside(q, p.x, p.z) ? 0 : edgeDistance(p.x, p.z, q.p),
              ),
            ),
            roomDistance = Math.hypot(p.x - g.x, p.z - g.z),
            score =
              zoneGap * 4 +
              roomDistance * 0.25 +
              (bridge ? 0.5 : 0) +
              0.032 / Math.min(t, d - t)
          if (score >= looseBest && score >= fallbackBest && score >= best)
            continue
          const center = at(t, 0),
            centerOk =
              support(center.x, center.z) &&
              clear(center.x, center.z) &&
              !blocked(center.x, center.z, 0.08) &&
              !(
                inside(g, center.x, center.z) && reserved(center.x, center.z)
              ) &&
              !inRoom(center.x, center.z),
            looseOk =
              centerOk &&
              !gateCut(center.x, center.z, dx, dz) &&
              !gates.some(
                (other) => other !== g && inside(other, center.x, center.z),
              )
          if (looseOk && score < looseBest) {
            looseBest = score
            loose = { x: p.x, z: p.z, dx, dz, score }
          }
          // A worse candidate cannot improve the fallback or the best door.
          if (score >= fallbackBest && score >= best) continue
          const good =
            centerOk &&
            [-0.23, -0.11, 0.11, 0.23].every((h) => {
              const q = at(t, h)
              return (
                support(q.x, q.z) &&
                clear(q.x, q.z) &&
                !blocked(q.x, q.z, 0.08) &&
                !(inside(g, q.x, q.z) && reserved(q.x, q.z)) &&
                !inRoom(q.x, q.z)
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
          if (score < fallbackBest) {
            fallbackBest = score
            fallback = { x: p.x, z: p.z, dx, dz, score }
          }
          if (score >= best) continue
          const sideOk = [-0.26, 0.26].every((side) =>
            [-0.11, 0, 0.11].every((h) => {
              const q = at(t + side, h)
              return (
                support(q.x, q.z) &&
                clear(q.x, q.z) &&
                !blocked(q.x, q.z, 0.08) &&
                !(inside(g, q.x, q.z) && reserved(q.x, q.z)) &&
                !gateCut(q.x, q.z, dx, dz) &&
                !inRoom(q.x, q.z)
              )
            }),
          )
          if (!sideOk || score >= best) continue
          best = score
          door = { x: p.x, z: p.z, dx, dz, score }
        }
      }
      const chosen = door || fallback || loose
      if (!chosen) continue
      const entry = {
        x: chosen.x,
        z: chosen.z,
        dx: chosen.dx,
        dz: chosen.dz,
        room: g,
        zone: targets[0],
      }
      placed.push(entry)
      doors.push(entry)
      rooms.push({ door: entry, edges, room: g })
    }
  }
  const shown = new Set()
  for (const { edges, room } of rooms) {
    const outline = shown.has(edges) ? [] : edges
    shown.add(edges)
    for (const { at, d } of outline) {
      const a = at(0),
        b = at(d)
      const pieces = gateClip
        ? gateClip(a.x, a.z, b.x, b.z, room)
        : [[a.x, a.z, b.x, b.z]]
      for (const [ax, az, bx, bz] of pieces) {
        const len = Math.hypot(bx - ax, bz - az)
        if (len < 0.012) continue
        const steps = Math.max(1, Math.ceil(len / 0.025))
        let start = 0
        for (let j = 0; j < steps; j++) {
          const t = (j + 0.5) / steps,
            x = ax + (bx - ax) * t,
            z = az + (bz - az) * t
          if (!wallOpen(x, z, room)) continue
          if (start < j)
            panel(
              V(
                ax + (bx - ax) * (start / steps),
                0,
                az + (bz - az) * (start / steps),
              ),
              V(ax + (bx - ax) * (j / steps), 0, az + (bz - az) * (j / steps)),
              room,
            )
          start = j + 1
        }
        if (start < steps)
          panel(
            V(
              ax + (bx - ax) * (start / steps),
              0,
              az + (bz - az) * (start / steps),
            ),
            V(bx, 0, bz),
            room,
          )
      }
    }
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
