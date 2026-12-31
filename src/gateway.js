export const BOARDING_DOOR_WIDTH = 0.36

export function openingHalf(width) {
  if (width === undefined) return 0.33
  return Math.max(0.12, width / 2)
}

// Cut the doorway through the glass wall, then keep a narrow passage clear
// behind the door frame. Side walls at the jambs stay attached to the frame.
export function doorwayOpenings(x, z, ux, uz, nx, nz, width) {
  const frame = openingHalf(width)
  return [
    {
      x,
      z,
      ux,
      uz,
      nx,
      nz,
      half: frame + 0.01,
      halfNormal: frame,
      d0: -0.06,
      d1: 0.39,
    },
  ]
}

function clipRect(ax, az, bx, bz, opening) {
  const { x, z, ux, uz, nx, nz, half, d0, d1 } = opening
  const local = (px, pz) => {
    const dx = px - x,
      dz = pz - z
    return [dx * nx + dz * nz, dx * ux + dz * uz]
  }
  const a = local(ax, az),
    b = local(bx, bz),
    dx = b[0] - a[0],
    dz = b[1] - a[1]
  const span =
    opening.halfNormal !== undefined && Math.abs(dz) <= Math.hypot(dx, dz) * 0.5
      ? opening.halfNormal
      : half
  let t0 = 0,
    t1 = 1
  for (const [start, delta, min, max] of [
    [a[0], dx, d0, d1],
    [a[1], dz, -span, span],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (start < min || start > max) return [[ax, az, bx, bz]]
      continue
    }
    const u = (min - start) / delta,
      v = (max - start) / delta
    t0 = Math.max(t0, Math.min(u, v))
    t1 = Math.min(t1, Math.max(u, v))
  }
  if (t0 >= t1) return [[ax, az, bx, bz]]
  const pieces = []
  if (t0 > 1e-5) pieces.push([ax, az, ax + (bx - ax) * t0, az + (bz - az) * t0])
  if (t1 < 1 - 1e-5)
    pieces.push([ax + (bx - ax) * t1, az + (bz - az) * t1, bx, bz])
  return pieces
}

export function clipSegment(ax, az, bx, bz, openings) {
  let pieces = [[ax, az, bx, bz]]
  for (const opening of openings) {
    const next = []
    for (const piece of pieces)
      next.push(...clipRect(piece[0], piece[1], piece[2], piece[3], opening))
    pieces = next
    if (!pieces.length) break
  }
  return pieces
}

const inPolygon = (p, x, z) => {
  let hit = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i],
      [xj, zj] = p[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
      hit = !hit
  }
  return hit
}

export function pointToEdges(x, z, p) {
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

export function polygonGap(a, b) {
  if (
    a.some(([x, z]) => inPolygon(b, x, z)) ||
    b.some(([x, z]) => inPolygon(a, x, z))
  )
    return 0
  let best = Infinity
  for (const [x, z] of a) best = Math.min(best, pointToEdges(x, z, b))
  for (const [x, z] of b) best = Math.min(best, pointToEdges(x, z, a))
  return best
}

// Pick one checkpoint for a gate holdroom. Prefer a checkpoint inside the
// room, then the closest touching checkpoint, then the one nearest its gate
// desks. The order is stable for the same map data.
export function pickScannerZone(room, zones, labels) {
  let bestIndex = -1,
    bestCenter = 0,
    bestGap = Infinity,
    bestLabel = Infinity
  zones.forEach((zone, index) => {
    const cx = zone.reduce((sum, p) => sum + p[0], 0) / zone.length,
      cz = zone.reduce((sum, p) => sum + p[1], 0) / zone.length,
      center =
        inPolygon(room, cx, cz) && pointToEdges(cx, cz, room) > 0.01 ? 1 : 0,
      gap = polygonGap(room, zone),
      label = Math.min(
        ...labels.map((pt) =>
          inPolygon(zone, pt[0], pt[1]) ? 0 : pointToEdges(pt[0], pt[1], zone),
        ),
      )
    if (
      center > bestCenter ||
      (center === bestCenter &&
        (gap < bestGap - 1e-9 ||
          (Math.abs(gap - bestGap) <= 1e-9 && label < bestLabel)))
    ) {
      bestCenter = center
      bestGap = gap
      bestLabel = label
      bestIndex = index
    }
  })
  return bestIndex
}
