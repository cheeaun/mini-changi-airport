import { T, V, jet } from './kit.js'
import map from '../data/geography.json' with { type: 'json' }
import footprints from '../data/footprints.json' with { type: 'json' }

// Project the end of the stand lead-in onto the nearest taxiway segment.
// Reverse toward the line, swing the nose, then taxi along that segment.
function junction(end, heading) {
  let best = Infinity,
    join
  for (const path of map.taxi) {
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [u, v] = path[i]
      const a = V(x, end.y, z),
        d = V(u - x, 0, v - z),
        length = d.length()
      if (length < 2) continue
      d.normalize()
      const t = T.MathUtils.clamp(end.clone().sub(a).dot(d), 0, length)
      const p = a.addScaledVector(d, t)
      const distance = p.distanceTo(end)
      if (distance >= best || Math.abs(heading.dot(d)) > 0.73) continue
      const forward = length - t > t
      best = distance
      join = {
        p,
        axis: forward ? d : d.negate(),
        limit: Math.max(length - t, t),
        approach: Math.min(length - t, t),
      }
    }
  }
  return best < 2.8 ? join : null
}
const clamp = (t) => Math.min(1, Math.max(0, t))
const ease = (t) => t * t * (3 - 2 * t)
function clearTerminals(pos, radius) {
  let best = null
  for (const points of footprints.terminals) {
    let area = 0
    for (let i = 0; i < points.length; i++) {
      const [x1, z1] = points[i],
        [x2, z2] = points[(i + 1) % points.length]
      area += x1 * z2 - x2 * z1
    }
    let inside = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, az] = points[j],
        [bx, bz] = points[i]
      if (
        az > pos.z != bz > pos.z &&
        pos.x < ((bx - ax) * (pos.z - az)) / (bz - az) + ax
      )
        inside = !inside
    }
    for (let i = 0; i < points.length; i++) {
      const [ax, az] = points[i],
        [bx, bz] = points[(i + 1) % points.length],
        ex = bx - ax,
        ez = bz - az,
        length = ex * ex + ez * ez || 1,
        t = clamp(((pos.x - ax) * ex + (pos.z - az) * ez) / length),
        qx = ax + t * ex,
        qz = az + t * ez,
        d = Math.hypot(pos.x - qx, pos.z - qz)
      if (
        !best ||
        (inside && !best.inside) ||
        (inside === best.inside && d < best.d)
      ) {
        const len = Math.sqrt(length)
        let nx = ez / len,
          nz = -ex / len
        if (area < 0) {
          nx = -nx
          nz = -nz
        }
        best = { inside, qx, qz, d, nx, nz }
      }
    }
  }
  if (!best) return
  if (best.inside) {
    pos.x = best.qx + best.nx * radius
    pos.z = best.qz + best.nz * radius
    return
  }
  if (best.d >= radius || best.d < 1e-6) return
  pos.x = best.qx + ((pos.x - best.qx) / best.d) * radius
  pos.z = best.qz + ((pos.z - best.qz) / best.d) * radius
}
export function turnaround(
  k,
  anim,
  bridge,
  center,
  end,
  direction,
  size,
  color,
  reservations,
  ref,
) {
  const plane = jet(color, false, true)
  plane.userData.viewDynamic = true
  k.group.add(plane)
  const pose = turnaroundPose(plane, bridge, center, end, direction, size, ref)
  const phase = reserve(reservations, plane, pose, center)
  let parked = false
  anim.push((t) => {
    plane.userData.demoName ??= plane.name
    if (plane.userData.assigned) {
      parked = false
      return
    }
    plane.name = plane.userData.demoName
    const elapsed = (t + phase) % cycle
    if (parked && elapsed > 172) return
    parked = elapsed > 172
    pose(elapsed)
  })

  return plane
}

export function turnaroundPose(
  plane,
  bridge,
  center,
  end,
  direction,
  size,
  ref,
) {
  const join = junction(end, direction)
  const yaw = Math.atan2(-direction.x, -direction.z)
  const angle = join ? Math.atan2(join.axis.x, join.axis.z) - yaw : 0
  const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
  const reach = (join?.p ?? end).distanceTo(center)
  const radius = Math.min(1.8, reach * 0.39)
  const stop = (join?.p ?? end).clone().addScaledVector(direction, -radius)
  const dest = (join?.p ?? end).clone()
  if (join) dest.addScaledVector(join.axis, -radius)
  const arc = new T.QuadraticBezierCurve3(stop, join?.p ?? end, dest)
  return function pose(elapsed) {
    const atGate = elapsed > 172
    const trip = Math.min(elapsed, 172 - elapsed)
    if (bridge) bridge.scale.setScalar(1 - 0.999 * ease(clamp(trip / 8)))
    const push = ease(clamp((trip - 9) / 31))
    const swing = ease(clamp((trip - 40) / 12))
    const taxi = clamp((trip - 54) / 22)
    plane.position.copy(center).lerp(stop, push)
    if (swing > 0) arc.getPoint(swing, plane.position)
    if (join) {
      // A tow reverses along the same lead-in, with no hidden swap.
      plane.position.addScaledVector(
        join.axis,
        Math.min(5, join.limit) * ease(taxi),
      )
    }
    if (ref === 'F50' && trip > 9 && trip < 172)
      clearTerminals(plane.position, size * 6.95)
    plane.userData.elapsed = elapsed
    plane.rotation.y = yaw + turn * swing
    plane.scale.setScalar(size)
    plane.visible = true
    plane.userData.phase = atGate
      ? 'Parked'
      : trip < 9
        ? bridge
          ? 'Boarding bridge'
          : 'At stand'
        : trip < 52
          ? elapsed < 86
            ? 'Pushback'
            : 'Docking'
          : 'Taxi'
  }
}

// Test candidate slots against nearby aircraft over the full repeating
// timetable. Samples are transient and discarded once the fleet is built.
export const cycle = 600
function reserve(reservations, plane, pose, center) {
  const points = []
  for (let t = 0; t < cycle; t += 2) {
    pose(t)
    points.push({
      pos: plane.position.clone(),
      r: plane.visible ? plane.scale.x * 6.62 : 0,
    })
  }
  const neighbours = reservations.filter(
    (b) => center.distanceTo(b.center) < 52,
  )
  let best = Infinity,
    phase = 0
  for (let j = 0; j < points.length; j++) {
    let start = (reservations.length * 69 + j * 37) % points.length
    let cost = 0
    for (const b of neighbours) {
      for (let i = 0; i < points.length; i++) {
        const a = points[(i + start) % points.length],
          other = b.points[(i + b.start) % points.length]
        if (!a.r || !other.r) continue
        const overlap =
          (a.r + other.r) ** 2 - a.pos.distanceToSquared(other.pos)
        if (overlap > 0) cost += overlap ** 2
        if (cost >= best) break
      }
      if (cost >= best) break
    }
    if (cost < best) {
      best = cost
      phase = start
    }
    if (!best) break
  }
  reservations.push({ points, start: phase, center })
  pose(phase * 2)
  return phase * 2
}
