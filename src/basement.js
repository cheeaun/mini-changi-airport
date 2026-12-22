import { heights } from './grade.js'
import { porticos } from './frontage.js'
import { hallLight } from './lighting.js'
import { illuminateHall, T, Kit, V, white, gold } from './kit.js'
import {
  streets,
  ways,
  roadCurve,
  ribbons,
  streetSection,
  busGrades,
  dropFromCrest,
  t1Crest,
  serviceRise,
  serviceHeadroom,
  serviceDepths,
  serviceClimb,
  servicePortals,
  t2Drive,
} from './roads.js'

// Centre, heading, length and stopping positions on the passenger plans.
export const stops = {
  't1.b2': [-4.9, -76.36, Math.PI / 2, 21, [-4.4, 0, 4.4]],
  't2.b1': [6.18, -5.37, 0, 25, [-6.5, -3.5, -0.55, 2.45, 5.6]],
  't3.b2': [-23.05, -20.8, 0, 8.4, [-1.65, 1.64]],
}
function busEnd(level, side) {
  const [x, z, a, d] = stops[level]
  return [x + (side * Math.sin(a) * d) / 2, z + (side * Math.cos(a) * d) / 2]
}
function pickup(level, side, second = false) {
  const p = porticos.filter((p) => p.level === level)[+second]
  const d = p.curb + p.width / 2
  return [
    p.x + ((Math.cos(p.a) * p.w) / 2) * side + Math.sin(p.a) * d,
    p.z - ((Math.sin(p.a) * p.w) / 2) * side + Math.cos(p.a) * d,
  ]
}

// Surface endpoints and long bends follow geography.json. Intermediate
// transitions, junctions and grades between the two maps are estimates.
// Start on the passenger plan. Only the outer ends of ramps rise to grade.
const fork = [-21.28, -59.38]
const west = [-14.6, -64.61],
  east = [5.35, -64.61]
export const drives = []
function link(
  level,
  name,
  width,
  points,
  ramp = false,
  lift = 0.04,
  service = false,
) {
  const y = heights[level] + lift
  const flat = roadCurve(points, 0, y, service ? 0.74 : 0.43)
  const length = flat.getLength()
  const rise = ramp ? heights.L1 - y : heights[level] + 0.0155 - y
  const grade = busGrades.get(points.at(-1).join())
  if (grade && (grade.run > length || Math.abs(grade.rise - rise) > 1e-6))
    throw Error('Ramp does not fit ' + name)
  const run = Math.min(length, Math.max(1, rise / 0.18))
  const path = {
    getLength: () => length,
    getPoint(u) {
      const p = flat.getPoint(u)
      // Ease the service underpass at both crests and the shared low
      // point. Keep the sharp east turn nearly level inside the portal.
      if (service) p.y += serviceClimb(u * length, length)
      else if (grade) p.y = heights.L1 - dropFromCrest(grade, (1 - u) * length)
      else if (ramp || lift < 0)
        p.y += rise * Math.max(0, 1 - ((1 - u) * length) / run)
      return p
    },
  }
  const count = Math.ceil(length / 0.12)
  const trace = Array.from({ length: count + 1 }, (_, i) =>
    path.getPoint(i / count),
  )
  // Taper into the actual surface strip, with the same edge vertices on
  // both sides of the joint. Reuse these sections for the kerbs and hood.
  const end = trace.at(-1)
  const street = ramp && streetSection(end, end.clone().sub(trace.at(-2)))
  const sections = trace.map((p, i) => {
    const t = (trace[i + 1] ?? p).clone().sub(trace[i - 1] ?? p)
    const side = V(t.z, 0, -t.x).normalize()
    if (!street) return { width, side }
    const remaining = ((count - i) * length) / count
    const f = Math.max(0, 1 - remaining / (service ? 0.22 : 1.65))
    // Keep the open ramp as wide as the surface lane. The two lanes
    // at the bay merge before the long climb between parallel streets.
    const taper = grade
      ? T.MathUtils.smoothstep(remaining, grade.depth, grade.run)
      : 1 - f
    const { tangent: v } = street
    side.lerp(V(v.z, 0, -v.x), f).normalize()
    return { width: street.width + (width - street.width) * taper, side }
  })
  drives.push({
    level,
    name,
    width,
    path,
    trace,
    ramp,
    sections,
    grade,
    service,
  })
}
// Follow whole mapped underground ways, independent of vertex order.
// Fail on missing or ambiguous joins instead of drawing a straight shortcut.
function tunnel(...nodes) {
  const points = [nodes[0]]
  const same = (p, q) => p[0] === q[0] && p[1] === q[1]
  for (const end of nodes.slice(1)) {
    const start = points.at(-1)
    const matches = streets.filter(
      ([p, layer]) =>
        layer < 0 &&
        ((same(p[0], start) && same(p.at(-1), end)) ||
          (same(p.at(-1), start) && same(p[0], end))),
    )
    if (matches.length !== 1)
      throw Error(`Ambiguous or missing tunnel ${start} to ${end}`)
    const [way] = matches[0]
    points.push(...(same(way[0], start) ? way : way.toReversed()).slice(1))
  }
  return points
}
// Replace only the part inside each passenger bay with its straight kerb.
const t1 = tunnel(fork, [10.18, -76.27], t1Crest)
const t3 = tunnel(fork, [-22.27, 39.05])
for (const [site, line, axis, ends] of [
  ['t1.b2', t1, 0, ['T1 west', 'T1 east']],
  ['t3.b2', t3, 1, ['T3 north', 'T3 south']],
]) {
  for (const side of [-1, 1]) {
    const bay = busEnd(site, side)
    const outside = line.filter((p) => side * (p[axis] - bay[axis]) > 0)
    link(
      'B2',
      ends[+(side > 0)],
      1.23,
      [bay, ...(side < 0 ? outside.reverse() : outside)],
      side > 0,
    )
  }
}
link(
  'B2',
  'West ramp',
  1.12,
  tunnel(
    fork,
    [-19.05, -55.76],
    [-15.68, -52.21],
    [-16.47, -44.02],
    [-12.71, -35.62],
  ),
  true,
)
// Service 36 (30 Dec 2024, 24:35–24:50 and 0:05–0:20) follows
// the eastern drive, turns across to the passenger bay, then returns
// east before climbing south. Keep these transverse aisles level.
const [north, turn] = t2Drive
const approachZ = -23.6
const approachX = T.MathUtils.lerp(
  north[0],
  turn[0],
  (approachZ - north[1]) / (turn[1] - north[1]),
)
link(
  'B1',
  'T2 north',
  1.23,
  [
    busEnd('t2.b1', -1),
    [6.18, -21.25],
    [11.9, -21.25],
    [approachX, approachZ],
    north,
  ],
  true,
)
link(
  'B1',
  'T2 south',
  1.23,
  [busEnd('t2.b1', 1), [6.18, 11.96], [12.16, 11.96], ...t2Drive.slice(-2)],
  true,
)
link(
  'B1',
  'T3 pickup north',
  1.12,
  [pickup('t3.b1', 1), ...tunnel([-9.99, -23.17], [-10.43, -27.37])],
  true,
  0.0155,
)
link(
  'B1',
  'T3 pickup south',
  1.12,
  [pickup('t3.b1', -1), ...tunnel([-10.78, 14.39], [-12.12, 15.37])],
  true,
  0.0155,
)
for (const [side, node, sign] of [
  ['west', west, -1],
  ['east', east, 1],
]) {
  const x = node[0]
  link(
    'B1',
    'T1 pickup ' + side,
    1.25,
    [pickup('t1.b1', sign), [x - sign * 1.18, -65.235], node],
    false,
    0.0155,
  )
  link(
    'B1',
    'Jewel pickup ' + side,
    1.25,
    [pickup('t1.b1', -sign, true), [x - sign * 1.18, -63.975], node],
    false,
    0.0155,
  )
  link(
    'B1',
    'Taxi ' + side,
    0.84,
    [[sign < 0 ? -11.8 : 3.5, -68.32], [x, -68.32], node],
    false,
    -0.004,
  )
}
link(
  'B1',
  'West pickup ramp',
  1.12,
  [west, ...tunnel([-15.63, -62.17], [-15.4, -55.31])],
  true,
  0.0155,
)
link(
  'B1',
  'East pickup ramp',
  1.12,
  [east, [7.9, -64.61], ...tunnel([8.52, -64.17], [8.74, -60.41])],
  true,
  0.0155,
)

// OSM 1188587856 -> 1188580956 -> the eastbound surface link.
// This is a separate one-way underpass, not the long T3 bus tunnel.
// Split the same mapped polyline into two uphill meshes for the renderer.
// Its depth is estimated, with no junction onto the passenger basement.
const service = tunnel(...servicePortals)
const [southPortal, bend, eastPortal] = service
const low = southPortal.map((v, i) => v + 0.53 * (bend[i] - v))
const serviceLift = heights.L1 - heights.B1 - serviceRise
link(
  'B1',
  'T3 service entry',
  0.74,
  [low, southPortal],
  true,
  serviceLift,
  true,
)
link(
  'B1',
  'T3 service exit',
  0.74,
  [low, bend, eastPortal],
  true,
  serviceLift,
  true,
)

// Index the swept width for clipping pedestrian glazing, parked cars and
// retaining walls. A guard must stop where another branch enters a fork.
const grid = new Map()
for (const drive of drives)
  for (const p of drive.trace) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const key =
          drive.level +
          ':' +
          (Math.floor(p.x) + i) +
          ',' +
          (Math.floor(p.z) + j)
        if (!grid.has(key)) grid.set(key, [])
        grid.get(key).push({ p, drive })
      }
  }
export function onDrive(
  level,
  x,
  z,
  except,
  floorOnly = false,
  margin = 0.055,
) {
  const samples = grid.get(level + ':' + Math.floor(x) + ',' + Math.floor(z))
  return (
    samples?.some(
      ({ p, drive }) =>
        drive !== except &&
        (!floorOnly || drive.service || p.y < heights[level] + 0.46) &&
        Math.hypot(p.x - x, p.z - z) < drive.width / 2 + margin,
    ) ?? false
  )
}
export function basementRoads(level, holes) {
  const k = new Kit()
  for (const drive of drives.filter((d) => d.level === level)) {
    const { path, width, trace, ramp, sections } = drive
    const road = ribbons()
    road.add(path, width, 0x526375, {
      step: 0.12,
      sectionAt: (i) => sections[i],
      lines: false,
      kerbs: false,
      depth: 0.14,
      footing: heights[level] - 0.11,
    })
    const mesh = road.finish()
    mesh.material.onBeforeCompile = hallLight
    mesh.name = drive.name
    k.group.add(mesh)
    if (drive.service) {
      // Direction follows the original way, even on the half meshed uphill.
      const sign = trace.at(-1).z > trace[0].z ? -1 : 1
      for (let i = 8; i < trace.length - 10; i += 14) {
        const tip = trace[i + sign].clone().add(V(0, 0.014, 0))
        for (const side of [-1, 1])
          k.line(
            white,
            tip,
            trace[i]
              .clone()
              .add(V(0, 0.014, 0))
              .addScaledVector(sections[i].side, 0.085 * side),
            0.025,
            0.008,
          )
      }
    }
    for (let j = 1; j < trace.length; j++) {
      const a = trace[j - 1],
        b = trace[j]
      const edge = (i, s) =>
        trace[i]
          .clone()
          .addScaledVector(sections[i].side, (s * sections[i].width) / 2)
      if (j % 8 < 4 && width > 1 && !onDrive(level, a.x, a.z, drive))
        k.line(
          white,
          a.clone().setY(a.y + 0.006),
          b.clone().setY(b.y + 0.006),
          0.016,
          0.006,
        )
      for (const side of [-1, 1]) {
        const p = edge(j - 1, side),
          q = edge(j, side)
        if (onDrive(level, p.x, p.z, drive) || onDrive(level, q.x, q.z, drive))
          continue
        p.y += 0.069
        q.y += 0.069
        k.line(0x8fa3ae, p, q, 0.052, 0.146)
        p.y += 0.074
        q.y += 0.074
        k.line(j % 12 < 3 ? gold : white, p, q, 0.055, 0.014)
      }
    }
    if (!ramp) {
      const p = trace.at(-1)
      k.cyl(0x526375, p.x, p.y - 0.076, p.z, width, 0.144)
    }
    if (ramp) {
      // Close the exposed face of the retaining walls below the
      // street. On a car-park cut the ground beyond is transparent.
      const end = trace.at(-1)
      const joint = sections.at(-1)
      const h = end.y - heights[level] - 0.008
      k.box(
        0x8094a3,
        end.x,
        end.y - h / 2 - 0.008,
        end.z,
        joint.width,
        h,
        0.02,
        Math.atan2(-joint.side.z, joint.side.x),
      )
      // Locate the hood at the same depth as the exterior portal.
      const index = drive.grade
        ? trace.length -
          1 -
          Math.round(
            ((drive.grade.depth - 0.51) * (trace.length - 1)) /
              path.getLength(),
          )
        : drive.service
          ? trace.length -
            1 -
            Math.round(
              (serviceDepths[trace.at(-1).z > trace[0].z ? 0 : 1] *
                (trace.length - 1)) /
                path.getLength(),
            )
          : trace.length - 6
      const p = trace[index]
      const { side, width } = sections[index]
      const yaw = Math.atan2(-side.z, side.x)
      // Measure headroom from the uphill edge of the horizontal hood.
      // Include the fixtures below the lintel in the clearance budget.
      const rise = trace[index + 2].y - p.y
      const lift = drive.service
        ? heights.L1 - p.y + serviceHeadroom - 0.44
        : rise + (drive.name === 'T2 south' ? 0.04 : 0)
      const frame = new Kit()
      for (const s of [-1, 1]) {
        frame.box(
          0x859da8,
          (s * width) / 2,
          0.18 + lift / 2,
          0,
          0.074,
          0.54 + lift,
          0.33,
        )
        frame.box(gold, (s * width) / 2, 0.21, 0, 0.082, 0.05, 0.35)
        frame.box(
          0xffebbc,
          s * width * 0.29,
          (drive.service ? 0.435 : 0.413) + lift,
          0,
          0.21,
          0.028,
          0.31,
        )
      }
      frame.box(white, 0, 0.48 + lift, 0, width + 0.14, 0.083, 0.36)
      const entrance = frame.finish(false)
      entrance.name = drive.name + ' entrance'
      entrance.position.copy(p)
      entrance.rotation.y = yaw
      k.group.add(entrance)
    }
  }
  // The excavation stencil also masks the street beyond some portals,
  // notably above the T3 car park. Continue the approach in stipple until
  // it emerges from the cut, leaving the floor underneath readable.
  const surface = ribbons()
  // The stencil does the exact clipping. Select by footprint so the
  // overlay cannot stop after an arbitrary number of street junctions.
  const cuts = holes.map((ring) =>
    new T.Box2().setFromPoints(ring.map(([x, z]) => new T.Vector2(x, z))),
  )
  for (const { path, w, l, pts } of ways) {
    if (l !== 0) continue
    const bounds = new T.Box2()
      .setFromPoints(pts.map(([x, z]) => new T.Vector2(x, z)))
      .expandByScalar(w)
    if (!cuts.some((box) => box.intersectsBox(bounds))) continue
    surface.add(path, w, 0x496277, {
      clip: true,
      lines: false,
      depth: 0,
      step: 0.18,
    })
  }
  const approach = surface.finish()
  // Keep a solid landing at the join before the surrounding surface
  // context fades to dots. Otherwise the portal opens directly over
  // the transparent cut in the T3 car park.
  const pos = approach.geometry.attributes.position
  const anchors = drives
    .filter((d) => d.level === level && d.ramp)
    .map((d) => d.trace.at(-1))
  const opacity = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const d = Math.min(
      ...anchors.map((p) => Math.hypot(p.x - pos.getX(i), p.z - pos.getZ(i))),
    )
    opacity[i] = T.MathUtils.smoothstep(d, 0.84, 2.4)
  }
  approach.geometry.setAttribute('stipple', new T.BufferAttribute(opacity, 1))
  approach.name = 'Surface links'
  Object.assign(approach.material, {
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    stencilWrite: true,
    stencilFunc: T.EqualStencilFunc,
    stencilRef: 1,
    stencilFuncMask: 1,
    stencilWriteMask: 0,
  })
  approach.material.onBeforeCompile = (shader) => {
    hallLight(shader)
    shader.vertexShader =
      'attribute float stipple; varying float fade;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfade=stipple;',
      )
    shader.fragmentShader =
      'varying float fade;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
       float r=length(mod(gl_FragCoord.xy,4.)-2.);
       diffuseColor.a=mix(1.,diffuseColor.a*(1.-.7*smoothstep(1.,1.9,r)),fade);
       #include <opaque_fragment>
    `,
      )
  }
  k.group.add(approach)
  const group = k.finish(false)
  illuminateHall(group)
  group.name = 'Basement approaches'
  return group
}
