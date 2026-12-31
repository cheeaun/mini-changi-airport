#!/usr/bin/env node
// Audit every gate entrance with deterministic geometry checks and screenshots.
// Usage: node scripts/gate-audit.mjs [--url http://localhost:7878] [--out reports/gate-audit] [--no-shots]

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { mapHash } from '../src/map-hash.js'
import {
  pickScannerZone,
  openingHalf,
  BOARDING_DOOR_WIDTH,
} from '../src/gateway.js'
import bridgeData from '../data/bridges.json' with { type: 'json' }
import floors from '../data/floors.json' with { type: 'json' }
import layout from '../data/layout.json' with { type: 'json' }
import frontages from '../data/frontages.json' with { type: 'json' }

const args = process.argv.slice(2)
const arg = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const baseUrl = arg('--url', 'http://localhost:7878').replace(/\/$/, '')
const outDir = path.resolve(arg('--out', 'reports/gate-audit'))
const takeShots = !args.includes('--no-shots')
const openSeconds = 140

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
    style: {},
  }),
}
const { interior } = await import('../src/inside.js')

const insidePoly = (points, x, z) => {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, zi] = points[i],
      [xj, zj] = points[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
      inside = !inside
  }
  return inside
}
const edgeDistance = (points, x, z) => {
  let best = Infinity
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i],
      [bx, bz] = points[(i + 1) % points.length],
      ex = bx - ax,
      ez = bz - az,
      len = ex * ex + ez * ez || 1,
      t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len))
    best = Math.min(best, Math.hypot(x - ax - t * ex, z - az - t * ez))
  }
  return best
}
const nearSegment = (x, z, ax, az, bx, bz) => {
  const ex = bx - ax,
    ez = bz - az,
    len = ex * ex + ez * ez || 1,
    t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len))
  return Math.hypot(x - ax - t * ex, z - az - t * ez)
}
const boxes = new Map()
const getModel = (hall, level) => {
  if (!boxes.has(level)) boxes.set(level, interior(hall, level))
  return boxes.get(level)
}
const frontageContains = (hall, x, z) =>
  frontages.terminals[hall].some(
    ([outer, ...holes]) =>
      insidePoly(outer, x, z) && !holes.some((hole) => insidePoly(hole, x, z)),
  )

const gates = []
const levelInfo = [
  { level: 't1.l2', hall: 0, terminal: 'T1', refs: ['C', 'D'] },
  { level: 't2.l2', hall: 1, terminal: 'T2', refs: ['E', 'F'] },
  { level: 't3.l2', hall: 2, terminal: 'T3', refs: ['A', 'B'] },
]
for (const { level, hall, terminal, refs } of levelInfo) {
  const base = floors[level].areas.find(([kind]) => kind === 'base')[1]
  for (const [i, item] of bridgeData[level].entries()) {
    const id = `${terminal}-${String(i).padStart(2, '0')}`
    const [gx, gz] = item.root,
      [ux, uz] = item.tangent,
      ax = item.tip[0] - gx,
      az = item.tip[1] - gz,
      length = Math.hypot(ax, az) || 1,
      dx = ax / length,
      dz = az / length,
      inwardX = -uz,
      inwardZ = ux
    let nearestRef = null,
      nearestDistance = Infinity
    for (const [ref, threshold] of Object.entries(layout.gates)) {
      if (!refs.includes(ref[0])) continue
      const d = Math.hypot(threshold[0] - gx, threshold[1] - gz)
      if (d < nearestDistance) {
        nearestDistance = d
        nearestRef = ref
      }
    }
    gates.push({
      id,
      terminal,
      level,
      hall,
      ref: nearestRef,
      root: [gx, gz],
      tip: item.tip,
      tangent: [ux, uz],
      width: item.doorWidth ?? BOARDING_DOOR_WIDTH,
      outward: [-inwardX, -inwardZ],
      inward: [inwardX, inwardZ],
      axis: [dx, dz],
      length,
      base,
      model: getModel(hall, level),
    })
  }
}
{
  const level = 't4.l2',
    hall = 3,
    base = floors[level].areas.find(([kind]) => kind === 'base')[1]
  const seen = new Set()
  for (const [ref, threshold] of Object.entries(layout.gates)) {
    if (!ref.startsWith('G')) continue
    const baseRef = ref.replace(/[LR]$/, '')
    if (seen.has(baseRef)) continue
    seen.add(baseRef)
    const [gx, gz, ux, uz] = threshold
    let nx = uz,
      nz = -ux
    if (!insidePoly(base, gx + nx * 0.08, gz + nz * 0.08)) {
      nx = -nx
      nz = -nz
    }
    gates.push({
      id: `T4-${baseRef}`,
      terminal: 'T4',
      level,
      hall,
      ref,
      root: [gx, gz],
      tip: [gx - nx * 1.8, gz - nz * 1.8],
      tangent: [ux, uz],
      width: 0.59,
      outward: [-nx, -nz],
      inward: [nx, nz],
      axis: [-nx, -nz],
      length: 1.8,
      base,
      model: getModel(hall, level),
    })
  }
}

const findDoubleGlass = (model) => {
  const panels = model.lounge?.panels || [],
    found = []
  for (let i = 0; i < panels.length; i++) {
    const a = panels[i]
    for (let j = i + 1; j < panels.length; j++) {
      const b = panels[j]
      if (Math.abs(a.dx * b.dx + a.dz * b.dz) < 0.995) continue
      if (Math.abs((b.x - a.x) * a.dz - (b.z - a.z) * a.dx) > 0.035) continue
      const proj = (x, z) => (x - a.x) * a.dx + (z - a.z) * a.dz
      const lo = Math.max(
          -a.r,
          Math.min(
            proj(b.x - b.dx * b.r, b.z - b.dz * b.r),
            proj(b.x + b.dx * b.r, b.z + b.dz * b.r),
          ),
        ),
        hi = Math.min(
          a.r,
          Math.max(
            proj(b.x - b.dx * b.r, b.z - b.dz * b.r),
            proj(b.x + b.dx * b.r, b.z + b.dz * b.r),
          ),
        )
      if (hi - lo > 0.08) found.push([a.x, a.z, b.x, b.z])
    }
  }
  return found
}
const doubleGlass = new Map()
for (const gate of gates) {
  if (doubleGlass.has(gate.level)) continue
  doubleGlass.set(gate.level, findDoubleGlass(gate.model))
}
const panelHitsDoor = (gate) => {
  const [gx, gz] = gate.root,
    [ux, uz] = gate.tangent,
    [nx, nz] = gate.inward,
    frame = openingHalf(gate.width)
  for (const p of gate.model.lounge?.panels || []) {
    const dx = p.dx * p.r,
      dz = p.dz * p.r
    if (Math.hypot(p.x - gx, p.z - gz) > 2.5) continue
    const n = Math.max(2, Math.ceil((2 * p.r) / 0.03))
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        x = p.x - dx + 2 * dx * t - gx,
        z = p.z - dz + 2 * dz * t - gz,
        depth = x * nx + z * nz,
        lateral = x * ux + z * uz
      if (depth > -0.055 && depth < 0.39 && Math.abs(lateral) < frame - 0.002)
        return true
    }
  }
  return false
}
const nearDoorGap = (gate, door) => {
  if (!door || door.room.open) return 0
  const [gx, gz] = gate.root,
    [ux, uz] = gate.tangent,
    [nx, nz] = gate.inward,
    frame = openingHalf(gate.width),
    room = door.room.p,
    panels = gate.model.lounge.panels,
    doors = gate.model.lounge.doors,
    checkpoints = floors[gate.level].areas
      .filter(([kind]) => kind === 'security')
      .map(([, p]) => p),
    facade = floors[gate.level].areas
      .filter(([kind]) => kind === 'base')
      .map(([, p]) => p)
  let run = 0,
    worst = 0
  for (let i = 0; i < room.length; i++) {
    const [ax, az] = room[i],
      [bx, bz] = room[(i + 1) % room.length],
      len = Math.hypot(bx - ax, bz - az),
      steps = Math.max(1, Math.ceil(len / 0.04))
    for (let j = 0; j < steps; j++) {
      const t = (j + 0.5) / steps,
        x = ax + (bx - ax) * t,
        z = az + (bz - az) * t
      const dx = x - gx,
        dz = z - gz,
        depth = dx * nx + dz * nz,
        lateral = dx * ux + dz * uz
      if (Math.hypot(x - gx, z - gz) > 1.2 || depth > 0.5) {
        run = 0
        continue
      }
      const doorway = depth > -0.06 && depth < 0.39 && Math.abs(lateral) < frame
      const panel = panels.some((p) => {
        const px = p.dx * p.r,
          pz = p.dz * p.r
        return nearSegment(x, z, p.x - px, p.z - pz, p.x + px, p.z + pz) < 0.035
      })
      const screenDoor = doors.some((q) => Math.hypot(q.x - x, q.z - z) < 0.3),
        checkpoint = checkpoints.some(
          (p) => insidePoly(p, x, z) || edgeDistance(p, x, z) < 0.07,
        ),
        exterior = facade.some((p) => edgeDistance(p, x, z) < 0.06)
      if (panel || doorway || screenDoor || checkpoint || exterior) run = 0
      else worst = Math.max(worst, ++run * 0.04)
    }
  }
  return worst
}
const walkToScreen = (gate, door) => {
  const [gx, gz] = gate.root,
    [nx, nz] = gate.inward,
    start = [gx + nx * 0.16, gz + nz * 0.16]
  if (!gate.model.support(...start) || !gate.model.clear(...start))
    return 'START_BLOCKED'
  const minx = Math.min(start[0], door.x) - 3,
    maxx = Math.max(start[0], door.x) + 3,
    minz = Math.min(start[1], door.z) - 3,
    maxz = Math.max(start[1], door.z) + 3,
    step = 0.06,
    W = Math.ceil((maxx - minx) / step) + 1,
    H = Math.ceil((maxz - minz) / step) + 1,
    seen = new Uint8Array(W * H),
    index = (x, z) => z * W + x,
    walls = []
  for (const p of gate.model.lounge.panels) {
    const dx = p.dx * p.r,
      dz = p.dz * p.r
    if (Math.hypot(p.x - gx, p.z - gz) < 5)
      walls.push([p.x - dx, p.z - dz, p.x + dx, p.z + dz])
  }
  const ok = (x, z) => {
    const wx = minx + x * step,
      wz = minz + z * step
    if (Math.hypot(wx - door.x, wz - door.z) < 0.28) return true
    if (!gate.model.support(wx, wz) || !gate.model.clear(wx, wz)) return false
    return !walls.some((w) => nearSegment(wx, wz, ...w) < 0.032)
  }
  const sx = Math.round((start[0] - minx) / step),
    sz = Math.round((start[1] - minz) / step),
    dx = Math.round((door.x - minx) / step),
    dz = Math.round((door.z - minz) / step),
    queue = [[sx, sz]]
  seen[index(sx, sz)] = 1
  let head = 0
  while (head < queue.length) {
    const [x, z] = queue[head++]
    if (Math.hypot(x - dx, z - dz) <= 2) return null
    for (const [ox, oz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const cx = x + ox,
        cz = z + oz
      if (cx < 0 || cz < 0 || cx >= W || cz >= H || seen[index(cx, cz)])
        continue
      const wx = minx + cx * step,
        wz = minz + cz * step
      if (Math.hypot(wx - door.x, wz - door.z) < 0.22 || ok(cx, cz)) {
        seen[index(cx, cz)] = 1
        queue.push([cx, cz])
      }
    }
  }
  return 'NO_WALK_PATH_TO_SCREEN_DOOR'
}

const polyGap = (a, b) => {
  let gap = Infinity
  for (const [x, z] of b) gap = Math.min(gap, edgeDistance(a, x, z))
  for (const [x, z] of a) gap = Math.min(gap, edgeDistance(b, x, z))
  return gap
}
const holdroomFlags = new Map()
for (const { level, hall, terminal, refs } of levelInfo) {
  const model = getModel(hall, level),
    doors = model.lounge?.doors || [],
    rooms = [...new Set(doors.map((d) => d.room))],
    labels = floors[level].places.filter(
      (p) => p[0] === 'gate' && p[1].startsWith('Gate '),
    ),
    panels = model.lounge?.panels || [],
    rawPolys = (room) =>
      (room.members ?? [room.sourceIndex]).map(
        (i) => floors[level].areas[i][1],
      ),
    cleanRing = (p) => {
      const q = []
      for (const pt of p)
        if (
          !q.length ||
          Math.hypot(pt[0] - q.at(-1)[0], pt[1] - q.at(-1)[1]) > 1e-4
        )
          q.push(pt)
      if (
        q.length > 1 &&
        Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]) < 1e-4
      )
        q.pop()
      return q
    },
    cross = (a, b, c) =>
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    onSeg = (a, b, c) =>
      Math.abs(cross(a, b, c)) < 1e-9 &&
      Math.min(a[0], b[0]) - 1e-6 <= c[0] &&
      c[0] <= Math.max(a[0], b[0]) + 1e-6 &&
      Math.min(a[1], b[1]) - 1e-6 <= c[1] &&
      c[1] <= Math.max(a[1], b[1]) + 1e-6,
    hits = (a, b, c, d) =>
      (Math.sign(cross(a, b, c)) !== Math.sign(cross(a, b, d)) &&
        Math.sign(cross(c, d, a)) !== Math.sign(cross(c, d, b))) ||
      onSeg(a, b, c) ||
      onSeg(a, b, d) ||
      onSeg(c, d, a) ||
      onSeg(c, d, b),
    simpleRing = (p) => {
      const ring = cleanRing(p),
        n = ring.length
      for (let i = 0; i < n; i++) {
        const a = ring[i],
          b = ring[(i + 1) % n]
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) return false
        for (let j = i + 2; j < n; j++) {
          if (i === 0 && j === n - 1) continue
          if (hits(a, b, ring[j], ring[(j + 1) % n])) return false
        }
      }
      return true
    },
    ownedMap = new Map(rooms.map((room) => [room, []]))
  for (const b of bridgeData[level]) {
    let best = null,
      bestGap = 0.35
    for (const room of rooms) {
      const gap = Math.min(
        ...rawPolys(room).map((p) => edgeDistance(p, b.root[0], b.root[1])),
      )
      if (gap < bestGap) {
        bestGap = gap
        best = room
      }
    }
    if (best) ownedMap.get(best).push(b)
  }
  const flagRef = (name, code) => {
    const ref = name.replace(/^Gate /, '')
    if (!refs.includes(ref[0])) return
    const key = level + ':' + ref
    if (!holdroomFlags.has(key)) holdroomFlags.set(key, [])
    holdroomFlags.get(key).push(code)
  }
  const covered = new Set(
      rooms.flatMap((room) => room.members ?? [room.sourceIndex]),
    ),
    levelZones = floors[level].areas
      .filter(([kind]) => kind === 'security')
      .map(([, p]) => p)
  for (const g of model.gateRooms)
    if (!covered.has(g.sourceIndex))
      for (const p of labels.filter((p) => insidePoly(g.p, p[2], p[3])))
        flagRef(p[1], 'ROOM_WITHOUT_DOOR')
  for (const p of labels)
    if (!rooms.some((room) => insidePoly(room.p, p[2], p[3])))
      flagRef(p[1], 'GATE_OUTSIDE_HOLDROOM')
  for (const room of rooms) {
    const insideLabels = labels.filter((p) => insidePoly(room.p, p[2], p[3]))
    if (!insideLabels.length) continue
    const owned = ownedMap.get(room) || []
    if (!simpleRing(room.p))
      for (const p of insideLabels) flagRef(p[1], 'SELF_TOUCHING_GLASS')
    for (const zone of floors[level].areas
      .filter(([kind]) => kind === 'security')
      .map(([, p]) => p)) {
      if (polyGap(room.p, zone) > 0.12) continue
      const glass = panels.some((p) => {
        const dx = p.dx * p.r,
          dz = p.dz * p.r,
          n = Math.max(2, Math.ceil((2 * p.r) / 0.03))
        for (let i = 0; i <= n; i++) {
          const t = i / n,
            x = p.x - dx + 2 * dx * t,
            z = p.z - dz + 2 * dz * t
          if (insidePoly(zone, x, z) && edgeDistance(zone, x, z) > 0.08)
            return true
        }
        return false
      })
      if (glass)
        for (const p of insideLabels) flagRef(p[1], 'GLASS_AT_CHECKPOINT')
    }
    if (owned.length > insideLabels.length)
      for (const p of insideLabels) flagRef(p[1], 'BRIDGE_COUNT_MISMATCH')
    if (owned.length) continue
    for (const other of rooms) {
      if (other === room || polyGap(room.p, other.p) > 0.06) continue
      if (
        (ownedMap.get(other) || []).some(
          (b) => edgeDistance(room.p, b.root[0], b.root[1]) < 2,
        )
      ) {
        for (const p of insideLabels) flagRef(p[1], 'DIVIDER_BLOCKS_BRIDGE')
        break
      }
    }
  }
}
const flags = []
const usedHoldroomFlags = new Set()
for (const gate of gates) {
  const [gx, gz] = gate.root,
    [ux, uz] = gate.tangent,
    [nx, nz] = gate.inward,
    gateFlags = []
  const wall = edgeDistance(gate.base, gx, gz)
  if (wall > 0.1) gateFlags.push('ROOT_OFF_WALL')
  if (
    gate.terminal !== 'T4' &&
    frontageContains(gate.hall, gx + nx * 0.25, gz + nz * 0.25)
  )
    gateFlags.push('SHELL_BLOCKS_DOOR')
  let roomDoor = null,
    screenDistance = null,
    walk = null
  if (gate.terminal !== 'T4' && gate.model.lounge) {
    const start = [gx + nx * 0.16, gz + nz * 0.16]
    let bestRaw = Infinity
    for (const door of gate.model.lounge.doors) {
      const raw = (door.room.members ?? [door.room.sourceIndex]).map(
          (i) => floors[gate.level].areas[i][1],
        ),
        gap = Math.min(...raw.map((p) => edgeDistance(p, gx, gz))),
        d = Math.hypot(door.x - gx, door.z - gz)
      if (
        gap < 0.35 &&
        (roomDoor === null ||
          gap < bestRaw - 1e-6 ||
          (Math.abs(gap - bestRaw) <= 1e-6 && d < screenDistance))
      ) {
        bestRaw = gap
        screenDistance = d
        roomDoor = door
      }
    }
    if (!roomDoor) {
      for (const door of gate.model.lounge.doors) {
        if (!insidePoly(door.room.p, start[0], start[1])) continue
        const d = Math.hypot(door.x - gx, door.z - gz)
        if (screenDistance === null || d < screenDistance) {
          screenDistance = d
          roomDoor = door
        }
      }
      if (!roomDoor)
        for (const door of gate.model.lounge.doors) {
          const d = edgeDistance(door.room.p, gx, gz)
          if (screenDistance === null || d < screenDistance) {
            screenDistance = d
            roomDoor = door
          }
        }
    }
    if (!roomDoor) gateFlags.push('SCREEN_DOOR_MISSING')
    else {
      if (Math.hypot(roomDoor.x - gx, roomDoor.z - gz) < 0.7)
        gateFlags.push('SCREEN_DOOR_TOO_CLOSE')
      walk = walkToScreen(gate, roomDoor)
      if (walk) gateFlags.push(walk)
    }
    if (panelHitsDoor(gate)) gateFlags.push('GLASS_IN_DOOR')
    if (nearDoorGap(gate, roomDoor) > 0.09) gateFlags.push('DOOR_GLASS_GAP')
    const holdKey = gate.level + ':' + gate.ref
    usedHoldroomFlags.add(holdKey)
    for (const flag of holdroomFlags.get(holdKey) || []) gateFlags.push(flag)
    const dupes = doubleGlass.get(gate.level) || []
    if (
      dupes.some(
        ([ax, az, bx, bz]) =>
          Math.hypot((ax + bx) / 2 - gx, (az + bz) / 2 - gz) < 1.5,
      )
    )
      gateFlags.push('DOUBLE_GLASS')
  } else {
    const start = [gx + nx * 0.16, gz + nz * 0.16]
    if (!gate.model.support(...start) || !gate.model.clear(...start))
      gateFlags.push('START_BLOCKED')
  }
  gate.flags = gateFlags
  gate.metrics = {
    rootToWall: Number(wall.toFixed(3)),
    doorWidth: Number(gate.width.toFixed(3)),
    screeningDoorEdge:
      screenDistance === null ? null : Number(screenDistance.toFixed(3)),
    screeningDoor: roomDoor
      ? [Number(roomDoor.x.toFixed(3)), Number(roomDoor.z.toFixed(3))]
      : null,
    walkPath: gate.terminal === 'T4' ? null : walk === null,
    doubleGlass: (doubleGlass.get(gate.level) || []).length,
    nearDoorGap: Number(nearDoorGap(gate, roomDoor).toFixed(2)),
  }
  if (gateFlags.length)
    flags.push({
      id: gate.id,
      ref: gate.ref,
      flags: gateFlags,
      metrics: gate.metrics,
    })
}
for (const [key, list] of holdroomFlags) {
  if (usedHoldroomFlags.has(key)) continue
  const [level, ref] = key.split(':'),
    terminal = level.startsWith('t1')
      ? 'T1'
      : level.startsWith('t2')
        ? 'T2'
        : 'T3'
  flags.push({
    id: terminal + '-' + ref,
    ref,
    flags: list,
    metrics: null,
  })
}

fs.mkdirSync(outDir, { recursive: true })
const shotsDir = path.join(outDir, 'shots')
let shotsTaken = 0,
  shotError = null
if (takeShots) {
  fs.mkdirSync(shotsDir, { recursive: true })
  try {
    const browser = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-unsafe-swiftshader'],
    })
    const page = await browser.newPage({
      viewport: { width: 560, height: 360 },
      deviceScaleFactor: 1,
    })
    await page.goto(baseUrl + '/')
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('loading'),
      null,
      { timeout: 30000 },
    )
    for (const gate of gates) {
      const [gx, gz] = gate.root,
        [ux, uz] = gate.tangent,
        [tx, tz] = gate.outward,
        [dx, dz] = gate.axis,
        px = -dz,
        pz = dx,
        inwardYaw = Math.atan2(ux * 0.38 - dx, uz * 0.38 - dz),
        exteriorYaw = Math.atan2(tx + px * 0.42, tz + pz * 0.42),
        mid = [gx + dx * gate.length * 0.45, gz + dz * gate.length * 0.45],
        span = Math.min(8.2, Math.max(4.6, gate.length + 2.6)),
        hashes = [
          [
            'L2',
            mapHash(
              { x: gx + dx * 0.15, y: 1.9, z: gz + dz * 0.15 },
              3.1,
              inwardYaw,
              0.56,
              'L2',
            ),
          ],
          [
            'Roof',
            mapHash(
              { x: mid[0], y: 1.9, z: mid[1] },
              span,
              exteriorYaw,
              0.48,
              'Roof',
            ),
          ],
        ]
      for (const [view, hash] of hashes) {
        await page.evaluate((h) => {
          location.hash = h
        }, hash)
        await page.waitForTimeout(openSeconds)
        const file = `${gate.id}-${view}.jpg`
        await page.screenshot({
          path: path.join(shotsDir, file),
          type: 'jpeg',
          quality: 78,
        })
        if (view === 'L2') gate.shotInterior = `shots/${file}`
        else gate.shotExterior = `shots/${file}`
        shotsTaken++
      }
    }
    await browser.close()
  } catch (error) {
    shotError = error.message
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  baseUrl,
  total: gates.length,
  flagged: flags.length,
  flagCounts: flags.reduce((count, item) => {
    for (const flag of item.flags) count[flag] = (count[flag] || 0) + 1
    return count
  }, {}),
  shotsTaken,
  shotError,
  gates: gates.map((g) => ({
    id: g.id,
    terminal: g.terminal,
    level: g.level,
    ref: g.ref,
    root: g.root.map((n) => Number(n.toFixed(3))),
    tangent: g.tangent,
    width: Number(g.width.toFixed(3)),
    flags: g.flags,
    metrics: g.metrics,
    shotInterior: g.shotInterior || null,
    shotExterior: g.shotExterior || null,
  })),
}
fs.writeFileSync(
  path.join(outDir, 'summary.json'),
  JSON.stringify(report, null, 2),
)
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Gate audit</title>
<style>body{font:13px/1.35 system-ui,sans-serif;margin:20px;background:#eef1f3;color:#17212b}h1{margin:0 0 4px}.sub{color:#5c6b77;margin-bottom:14px}.badge{display:inline-block;background:#fff;border:1px solid #ccd5db;border-radius:5px;padding:5px 9px;margin:0 6px 6px 0}.badge.bad{border-color:#d46a6a;background:#fff1f1}.card{background:#fff;border:1px solid #c8d2d9;border-radius:7px;padding:10px;margin:8px 0}.card.bad{border-color:#d46a6a}.flag{display:inline-block;background:#ffd9d9;color:#8b1d1d;border-radius:4px;padding:1px 6px;margin:2px 3px 0 0;font-size:11px;font-weight:600}.ok{color:#1f6d3d;font-weight:600;font-size:11px}</style></head><body>
<h1>Gate audit</h1><div class="sub">${gates.length} physical gates audited · ${flags.length} flagged · ${shotsTaken} screenshots${shotError ? ' · screenshot error: ' + shotError : ''}</div>
<div>${
  Object.entries(report.flagCounts)
    .map(([flag, count]) => `<span class="badge bad">${flag}: ${count}</span>`)
    .join('') || '<span class="badge">No flags</span>'
}</div>
<div>${gates
  .map(
    (g) =>
      `<div class="card ${g.flags.length ? 'bad' : ''}"><b>${g.id}</b> <small>${g.ref || ''} · screening door ${g.metrics.screeningDoor ? g.metrics.screeningDoor.join(', ') : 'n/a'} · path ${g.metrics.walkPath}</small><br>${
        g.flags.length
          ? g.flags.map((f) => `<span class="flag">${f}</span>`).join('')
          : '<span class="ok">No flags</span>'
      }</div>`,
  )
  .join('')}</div></body></html>`
fs.writeFileSync(path.join(outDir, 'report.html'), html)
console.log(
  `${gates.length} gates audited, ${flags.length} flagged` +
    (flags.length
      ? '\n' +
        flags.map((f) => `${f.id} ${f.ref}: ${f.flags.join(', ')}`).join('\n')
      : ''),
)
