import wallPlans from '../data/shared-walls.json' with { type: 'json' }
import {
  openingHalf,
  doorwayOpenings,
  BOARDING_DOOR_WIDTH,
  clipSegment,
  pickScannerZone,
  pointToEdges,
} from './gateway.js'
import roomPlans from '../data/restrooms.json' with { type: 'json' }
import { amenities } from './amenities.js'
import { heritage } from './heritage.js'
import { stone } from './stone.js'
import { floorFinish, zones } from './carpet.js'
import { butterflies } from './butterflies.js'
import { hallLight } from './lighting.js'
import {
  sameArea,
  arrivalExit,
  partition,
  transit,
  clippedUnit,
} from './access.js'
import { onDrive } from './basement.js'
import {
  lounges,
  fittedRooms,
  restrooms,
  interchange,
  roomEdges,
} from './facilities.js'
import {
  sites,
  levels,
  directory,
  levelName,
  stairPairs,
  liftStops,
  loadDirectory,
} from './directory.js'
export {
  sites,
  levels,
  directory,
  levelName,
  stairPairs,
  liftStops,
  loadDirectory,
}
import { outsideCar, onRoad } from './roads.js'
import { walkways, publicBays } from './concourse.js'
import {
  gardenHeadroom,
  platformAt,
  onGuideway,
  trainOpening,
} from './skytrain.js'
import { sidewalk, jewelCrossings } from './frontage.js'
import layout from '../data/layout.json' with { type: 'json' }
import bridgeData from '../data/bridges.json' with { type: 'json' }
import { heights } from './grade.js'
import { carousel } from './carousel.js'
import { spatialGrid } from './spatial.js'
import { installation } from './installations.js'
import { parking, playArea, slidePoint, shortSlide } from './t3.js'
import { boutique, shopSigns, orchisAisle } from './shops.js'
import { rainVortex, overlooks, vortexRim, lightValley } from './vortex.js'
import {
  illuminateHall,
  mergeInstances,
  T,
  Kit,
  V,
  sin,
  cos,
  pi,
  white,
  blue,
  dark,
  glass,
  green,
  gold,
  random,
  pick,
} from './kit.js'
import { hotel, hotelLobby, traveller, cabinModel } from './hotel.js'
import { importFloors } from './floor-source.js'
// The directory and interior data load on demand in the browser.
let floors, outlines, slabs, floorLoad
if (typeof window === 'undefined') {
  floors = (await importFloors()).default
  outlines = (await import('../data/outlines.json', { with: { type: 'json' } }))
    .default
  slabs = (await import('../data/slabs.json', { with: { type: 'json' } }))
    .default
}
export function loadFloorData() {
  return (floorLoad ??= (async () => {
    await loadDirectory()
    if (!floors) {
      const mod = await importFloors()
      floors = mod.default
      if (!floors['t1.l2']?.areas && mod.loadAreas) {
        const areas = (await mod.loadAreas()).default
        for (const level of Object.keys(floors))
          floors[level] = { ...floors[level], ...(areas[level] ?? {}) }
      }
    }
    if (!outlines) {
      const [o, s] = await Promise.all([
        import('../data/outlines.json'),
        import('../data/slabs.json'),
      ])
      outlines = o.default
      slabs = s.default
    }
  })().catch((error) => {
    floorLoad = null
    throw error
  }))
}

// The west link belongs to T3 L2 in the passenger map, including the
// landing shared with Jewel L3. Raise the entire span only once.
export function bridgeRise(x, z) {
  if (x < -20.45 || z > -30.25 || z < -58 || x > -13.65) return 0
  return (heights.L3 - heights.L2) * Math.min(1, (-z - 30.25) / 22.6)
}
function slopeLink(mesh, k, decals = []) {
  for (const target of [mesh, ...decals]) {
    const attr = target.geometry.attributes.position
    for (let i = 0; i < attr.count; i++)
      attr.setY(i, attr.getY(i) + bridgeRise(attr.getX(i), attr.getZ(i)))
    target.geometry.computeVertexNormals()
  }
  slopeParts(k)
}
function slopeParts(k) {
  for (const items of k.parts.values())
    for (const [m] of items) {
      const e = m.elements,
        y = bridgeRise(e[12], e[14])
      if (y <= 0) continue
      e[13] += y
      if (e[14] > -52.85)
        for (const i of [0, 4, 8])
          e[i + 1] -= (e[i + 2] * (heights.L3 - heights.L2)) / 22.6
    }
}
const attractions = [
  'Kinetic Rain',
  'The Wonderfall',
  'Butterfly Garden',
  'Petalclouds',
  'Rain Vortex',
]
const theme = [0x2989c9, 0xe45459, 0x0c9f87, 0xad61aa, 0x15a1ba]
const along = (p, f) => p.forEach((a, i) => f(a, p[(i + 1) % p.length]))
const vec = ([x, z], y) => V(x, y, z)
function bounds(p) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (const [x, z] of p) {
    if (x < l) l = x
    if (x > r) r = x
    if (z < t) t = z
    if (z > b) b = z
  }
  return { l, r, t, b, x: (l + r) / 2, z: (t + b) / 2, w: r - l, d: b - t }
}
export function inside({ p, l, r, t, b }, x, z) {
  if (x < l || x > r || z < t || z > b) return false
  let ok = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i][0],
      v = p[i][1],
      u = p[j][0],
      h = p[j][1]
    if (v > z != h > z && x < ((u - a) * (z - v)) / (h - v) + a) ok = !ok
  }
  return ok
}
const floorFinishHeight = (level) => (level.endsWith('.l1') ? 0.009 : 0)

const tintCache = new Map()
function tintColor(tint) {
  if (typeof tint !== 'number' && typeof tint !== 'string')
    return new T.Color(tint)
  let color = tintCache.get(tint)
  if (!color) tintCache.set(tint, (color = new T.Color(tint)))
  return color
}

// Collect the floor, wall panels and counter tops in one mesh per storey.
function surfaces() {
  const positions = [],
    slabFaces = [],
    colors = []
  const decalFills = [],
    decalLines = [],
    checkpointRings = []
  function tri(a, b, c, tint) {
    positions.push(...a, ...b, ...c)
    const color = tintColor(tint)
    colors.push(
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
    )
  }
  function plate(p, y, h, top, side = top, holes = [], structural = false) {
    let pts = p.map(([x, z]) => new T.Vector2(x, z))
    const rings = [p, ...holes]
    if (holes.length) p = rings.flat()
    const start = positions.length / 3
    for (let [a, b, c] of T.ShapeUtils.triangulateShape(
      pts,
      holes.map((r) => r.map(([x, z]) => new T.Vector2(x, z))),
    ))
      tri(vec(p[c], y + h), vec(p[b], y + h), vec(p[a], y + h), top)
    if (structural) slabFaces.push([start, positions.length / 3, h])
    if (h)
      for (const ring of rings)
        along(ring, (a, b) => {
          tri(vec(a, y), vec(b, y), vec(b, y + h), side)
          tri(vec(a, y), vec(a, y + h), vec(b, y + h), side)
        })
  }
  function finish(level, index, extent, resources) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()
    const m = new T.Mesh(
      g,
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.88,
        // Bit 0 belongs to terrain openings. Bit 1 bounds X-ray to slabs.
        stencilWrite: true,
        stencilRef: 2,
        stencilWriteMask: 2,
        stencilZPass: T.ReplaceStencilOp,
      }),
    )
    // Use the same plan coordinates for the floor and access mask.
    const hasZones = zones(level).length > 0
    const zoned = hasZones || checkpointRings.length > 0
    let finishUniforms
    const crystal = level === 't3.l2'
    m.material.customProgramCacheKey = () =>
      crystal
        ? 'plan-crystal'
        : hasZones
          ? 'plan-zones'
          : zoned
            ? 'plan-checkpoint'
            : 'plan'
    m.material.onBeforeCompile = (shader) => {
      hallLight(shader)
      shader.uniforms.stonePattern = { value: stone(level, index) }
      if (zoned) {
        finishUniforms ??= floorFinish(
          level,
          index,
          extent,
          resources,
          checkpointRings,
        )
        Object.assign(shader.uniforms, finishUniforms)
        shader.fragmentShader =
          `#define ZONED_FLOOR
${hasZones ? '' : '#define CHECKPOINT_ONLY\n'}uniform sampler2D floorMask, floorPattern;
uniform vec4 floorBounds;
uniform float carpeted, carpetRepeat;
${crystal ? '#define CRYSTAL_GARDEN\nuniform sampler2D gardenPattern;' : ''}
` + shader.fragmentShader
      }
      shader.vertexShader =
        'varying vec3 tilePos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntilePos=position;',
        )
      shader.fragmentShader =
        'uniform sampler2D stonePattern; varying vec3 tilePos;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
 // Keep the materials quiet behind signs and people. Fade detail at map scale.
 float overview=smoothstep(.012,.065,length(fwidth(tilePos.xz)));
 float bias=2.5*overview;
 float detail=mix(.46,.14,overview);
 vec3 stone=texture2D(stonePattern,tilePos.xz/1.2,bias).rgb;
 stone=mix(vec3(.74,.70,.63),stone,detail);
 #ifdef ZONED_FLOOR
 vec3 zone=texture2D(floorMask,(tilePos.xz-floorBounds.xy)/floorBounds.zw).rgb;
 vec3 weave=texture2D(floorPattern,tilePos.xz/carpetRepeat,bias).rgb;
 #ifdef CRYSTAL_GARDEN
 vec2 garden=(tilePos.xz-vec2(-28.06,-5.43))/vec2(2.9,4.2);
 vec3 sprays=texture2D(gardenPattern,tilePos.xz/1.8,bias).rgb;
 weave=mix(sprays,weave,smoothstep(.87,1.,length(garden)));
 #endif
 // Preserve the stone inlays on both sides of passport control.
 vec3 tint=mix(vec3(.92,.64,.39),vec3(.42,.39,.75),zone.r);
 bool reader=zone.b>.5;
 vec3 hardFloor=mix(stone,tint,reader ? .30 : .10);
 #endif
 if(abs(tilePos.y)<.010){
   #ifdef ZONED_FLOOR
   vec3 fabric=mix(vec3(.54,.54,.55),weave,detail*.78);
   fabric=mix(fabric,tint,.09);
   #ifdef CHECKPOINT_ONLY
   diffuseColor.rgb=reader ? mix(stone,tint,.30) : stone;
   #else
   diffuseColor.rgb=reader ? hardFloor : mix(hardFloor,fabric,carpeted*zone.r+zone.g);
   #endif
   #else
   diffuseColor.rgb=stone;
   #endif
 }`,
        )
    }
    m.renderOrder = -1 // Stamp the deck before opaque furniture for tower masking.
    m.castShadow = m.receiveShadow = true
    const finishHeight = floorFinishHeight(level)
    function finishMaterial(opacity, units) {
      const material = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.88,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: units,
      })
      material.onBeforeCompile = (shader) => hallLight(shader)
      return material
    }
    function pushVerts(pos, cols, x, y, z, color) {
      pos.push(x, y, z)
      cols.push(color.r, color.g, color.b)
    }
    const decals = []
    if (decalFills.length) {
      const pos = [],
        cols = []
      for (const { rings, color } of decalFills) {
        const [outer, ...holes] = rings
        const flat = rings.flat()
        const tint = tintColor(color)
        for (const [a, b, c] of T.ShapeUtils.triangulateShape(
          outer.map(([x, z]) => new T.Vector2(x, z)),
          holes.map((r) => r.map(([x, z]) => new T.Vector2(x, z))),
        ))
          for (const i of [c, b, a]) {
            const [x, z] = flat[i]
            pushVerts(pos, cols, x, finishHeight, z, tint)
          }
      }
      if (pos.length) {
        const fg = new T.BufferGeometry()
        fg.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
        fg.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
        fg.computeVertexNormals()
        const fm = finishMaterial(0.86, -4)
        const fill = new T.Mesh(fg, fm)
        fill.name = 'Floor finishes'
        fill.renderOrder = -0.5
        fill.receiveShadow = true
        resources.push(fg, fm)
        decals.push(fill)
      }
    }
    if (decalLines.length) {
      const pos = [],
        cols = []
      for (const { ring, color, width } of decalLines) {
        const n = ring.length
        if (n < 3) continue
        const normals = []
        for (let i = 0; i < n; i++) {
          const a = ring[i],
            b = ring[(i + 1) % n]
          const dx = b[0] - a[0],
            dz = b[1] - a[1]
          const len = Math.hypot(dx, dz) || 1
          normals.push([-dz / len, dx / len])
        }
        const sides = ring.map((p, i) => {
          const n1 = normals[(i - 1 + n) % n],
            n2 = normals[i]
          let mx = n1[0] + n2[0],
            mz = n1[1] + n2[1]
          const ml = Math.hypot(mx, mz)
          if (ml < 1e-6) {
            mx = n2[0]
            mz = n2[1]
          } else {
            mx /= ml
            mz /= ml
          }
          const s = width / 2 / Math.max(0.35, mx * n2[0] + mz * n2[1])
          return [
            [p[0] + mx * s, p[1] + mz * s],
            [p[0] - mx * s, p[1] - mz * s],
          ]
        })
        const tint = tintColor(color)
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n
          const [al, ar] = sides[i],
            [bl, br] = sides[j]
          pushVerts(pos, cols, al[0], finishHeight, al[1], tint)
          pushVerts(pos, cols, bl[0], finishHeight, bl[1], tint)
          pushVerts(pos, cols, br[0], finishHeight, br[1], tint)
          pushVerts(pos, cols, al[0], finishHeight, al[1], tint)
          pushVerts(pos, cols, br[0], finishHeight, br[1], tint)
          pushVerts(pos, cols, ar[0], finishHeight, ar[1], tint)
        }
      }
      if (pos.length) {
        const lg = new T.BufferGeometry()
        lg.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
        lg.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
        lg.computeVertexNormals()
        const lm = finishMaterial(0.86, -8)
        const line = new T.Mesh(lg, lm)
        line.name = 'Floor markings'
        line.renderOrder = -0.4
        line.receiveShadow = true
        resources.push(lg, lm)
        decals.push(line)
      }
    }
    m.userData.decals = decals
    return m
  }
  function covering(area, y, h, top, side = top) {
    for (const [outline, ...holes] of area.finish ?? [[area.p]])
      plate(outline, y, h, top, side, holes)
  }
  function floorFill(area, color) {
    for (const [outline, ...holes] of area.finish ?? [[area.p]])
      floorFillPolygon([outline, ...holes], color)
  }
  function floorFillPolygon(rings, color) {
    decalFills.push({ rings, color })
  }
  function floorLine(ring, color, width = 0.009) {
    decalLines.push({ ring, color, width })
  }
  function floorCheckpoint(area) {
    for (const [outline, ...holes] of area.finish ?? [[area.p]])
      checkpointRings.push([outline, ...holes])
  }
  return {
    slabFaces,
    plate,
    covering,
    floorFill,
    floorFillPolygon,
    floorLine,
    floorCheckpoint,
    finish,
    glass: new Kit(),
  }
}
// Thin triangular wall traces sometimes continue across a train door
// or a terminal portal. Slice perpendicular to the long axis and keep
// the same remaining polygons for the mesh and walking collisions.
function stationWalls(p) {
  if (p.length !== 3) return [p]
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const tips = p.map((a, i) => distance(p[(i + 1) % 3], p[(i + 2) % 3]))
  const i = tips.indexOf(Math.min(...tips))
  if (tips[i] > 0.15) return [p]
  const a = p[i],
    b = p[(i + 1) % 3],
    c = p[(i + 2) % 3]
  const n = Math.ceil(Math.max(...tips) / 0.04)
  const at = (q, j) => a.map((v, k) => v + ((q[k] - v) * j) / n)
  const parts = []
  let start = 0
  for (let j = 0; j <= n; j++) {
    if (j < n && ![b, c].some((q) => trainOpening(...at(q, j + 0.5), 0.215)))
      continue
    if (start < j) {
      if (!start && j === n) return [p]
      parts.push([
        at(b, start),
        at(b, j),
        at(c, j),
        ...(start ? [at(c, start)] : []),
      ])
    }
    start = j + 1
  }
  return parts
}
// The floor plans have long continuous perimeter lines across the station openings.
// Keep the stretches of glass on either side of each platform.
function railing(area, draw) {
  const openings = (area.gates || []).flatMap(
    ([x, z, ux, uz, width, doorWidth]) => {
      let nx = uz,
        nz = -ux
      if (!inside(area, x + nx * 0.08, z + nz * 0.08)) {
        nx = -nx
        nz = -nz
      }
      return doorwayOpenings(
        x,
        z,
        ux,
        uz,
        nx,
        nz,
        doorWidth ?? BOARDING_DOOR_WIDTH,
      )
    },
  )
  const segments = []
  const safeDraw = (a, b, collect = true) => {
    if (!openings.length) {
      if (collect) segments.push([a[0], a[1], b[0], b[1]])
      return draw(a, b)
    }
    for (const [ax, az, bx, bz] of clipSegment(
      a[0],
      a[1],
      b[0],
      b[1],
      openings,
    )) {
      if (collect) segments.push([ax, az, bx, bz])
      draw([ax, az], [bx, bz])
    }
  }
  along(area.p, (a, b) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    const step =
      area.stationLevel ||
      area.landings?.some(
        (p) =>
          p.x >= Math.min(a[0], b[0]) - 1 &&
          p.x <= Math.max(a[0], b[0]) + 1 &&
          p.z >= Math.min(a[1], b[1]) - 1 &&
          p.z <= Math.max(a[1], b[1]) + 1,
      )
        ? 0.025
        : 0.1
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step))
    const point = (t) => [a[0] + (dx * t) / n, a[1] + (dz * t) / n]
    let start = 0
    for (let j = 0; j < n; j++) {
      const [x, z] = point(j + 0.5)
      // A through shaft has no doorway, even beside an entrance kerb.
      if (area.shaftEdge?.(x, z)) continue
      if (
        (area.hotelDoor &&
          z < -30.14 &&
          z > -30.36 &&
          Math.abs(x + 17.89) < 0.46) ||
        area.pavement?.(x, z, true) ||
        area.street?.(x, z) ||
        area.crossing?.(x, z) ||
        (area.stationLevel && (platformAt(x, z) || trainOpening(x, z))) ||
        (area.railOpening && onGuideway(x, z)) ||
        area.adjoining?.some((other) => inside(other, x, z)) ||
        area.landings?.some((p) => p.open(x, z))
      ) {
        if (start < j) safeDraw(point(start), point(j))
        start = j + 1
      }
    }
    if (start < n) safeDraw(point(start), b)
  })
}
// The map polygons describe the space used by a row, including its queues.
// Paired islands put collectors on facing edges and desks on the
// outside. A tapered outline often has a longer passenger edge (T3).
function checkIn(k, area, accent, rows) {
  let start,
    axis,
    length = 0,
    best = 0
  // Join nearly collinear pieces of the same back edge (T1 rows).
  const outline = area.p.filter(([x, z], i, p) => {
    const [a, b] = p.at(i - 1),
      [u, v] = p[(i + 1) % p.length]
    return (
      Math.abs((x - a) * (v - b) - (z - b) * (u - a)) >
      0.055 * Math.hypot(u - a, v - b)
    )
  })
  along(outline, (a, b) => {
    const v = vec(b, 0).sub(vec(a, 0))
    const size = v.length()
    if (!size) return
    const dir = v.normalize(),
      back = V(-dir.z, 0, dir.x)
    const mid = vec(a, 0).addScaledVector(dir, size / 2)
    const probe = mid.clone().addScaledVector(back, 0.08)
    if (inside(area, probe.x, probe.z)) back.negate()
    const paired = [0.08, 0.18, 0.29].some((d) => {
      const q = mid.clone().addScaledVector(back, d)
      return rows.some((other) => other !== area && inside(other, q.x, q.z))
    })
    const score = size * (paired ? 1.55 : 1)
    if (score <= best) return
    best = score
    length = size
    start = vec(a, 0)
    axis = dir
  })
  const normal = V(-axis.z, 0, axis.x)
  const at = (u, v) =>
    start.clone().addScaledVector(axis, u).addScaledVector(normal, v)
  const fits = (p) => inside(area, p.x, p.z)
  if (!fits(at(length / 2, 0.08))) normal.negate()
  const theta = Math.atan2(normal.x, normal.z)
  area.front = normal
  area.desks = []
  const n = Math.max(1, Math.round(length / 0.56))
  const obstacles = []
  // A scale beside each desk feeds a narrow collector at the back.
  // Stop at a hood within the row. The plans omit the sorting system.
  const feeders = []
  for (let i = 0; i < n; i++) {
    const u = (length * (i + 0.5)) / n
    const { x, z } = at(u, 0.197)
    if (
      ![-0.114, 0.114].every(
        (dx) => fits(at(u + dx, 0.05)) && fits(at(u + dx, 0.26)),
      )
    )
      continue
    area.desks.push(at(u, 0.197))
    const desk = new Kit()
    desk.box(0xd4dade, 0, 0.081, 0, 0.212, 0.162, 0.181)
    desk.box(dark, 0, 0.17, 0, 0.226, 0.032, 0.194)
    desk.box(accent, 0, 0.145, 0.094, 0.212, 0.024, 0.012)
    desk.box(0x273d53, 0, 0.228, -0.025, 0.142, 0.096, 0.026)
    desk.box(0x56bfdb, 0, 0.228, -0.009, 0.121, 0.072, 0.009)
    desk.box(white, 0, 0.231, -0.003, 0.07, 0.013, 0.005)
    desk.box(0x334e5a, 0, 0.098, 0.094, 0.134, 0.025, 0.012)
    desk.box(0x67efc4, 0, 0.099, 0.102, 0.087, 0.009, 0.004)
    k.merge(desk, x, 0, z, theta)
    obstacles.push([u, 0, 0.31, 0.155])
    if (area.ticketing) continue
    const feed = u + (length / n) * 0.34
    if (
      [-0.066, 0.066].every(
        (a) => fits(at(feed + a, 0.31)) && fits(at(feed + a, 0.03)),
      )
    ) {
      const p = at(feed, 0.177)
      const scale = new Kit()
      scale.box(0x4b5d65, 0, 0.053, 0, 0.133, 0.075, 0.27)
      scale.box(0x202f39, 0, 0.093, 0, 0.106, 0.01, 0.265)
      for (const a of [-1, 1])
        scale.box(0xc3cfd1, a * 0.061, 0.097, 0, 0.011, 0.025, 0.27)
      for (let i = -3; i <= 3; i++)
        scale.box(0x65717c, 0, 0.099, i * 0.033, 0.1, 0.004, 0.006)
      k.merge(scale, p.x, 0, p.z, theta)
      obstacles.push([feed, 0, 0.335, 0.081])
      feeders.push(feed)
    }
  }
  if (feeders.length) {
    const end = feeders.at(-1) + 0.06
    const a = at(0.07, 0.049),
      b = at(end, 0.049)
    k.line(0x253743, a.clone().setY(0.067), b.clone().setY(0.067), 0.088, 0.05)
    for (let d = 0.12; d < end; d += 0.069) {
      const p = at(d, 0.049)
      k.box(0x74828b, p.x, 0.094, p.z, 0.012, 0.005, 0.077, theta)
    }
    const hood = at(0.12, 0.049)
    k.box(dark, hood.x, 0.126, hood.z, 0.14, 0.106, 0.093, theta)
    k.box(0x0d1b23, hood.x, 0.123, hood.z, 0.145, 0.063, 0.073, theta)
    if (feeders.length >= 3) {
      const p = at(feeders[1], 0.21)
      k.box(0xe88735, p.x, 0.143, p.z, 0.087, 0.086, 0.118, theta)
      k.box(white, p.x, 0.188, p.z, 0.012, 0.009, 0.115, theta)
    }
    area.collector = { a, b, feeders }
    obstacles.push([(end + 0.07) / 2, -0.001, 0.104, (end - 0.07) / 2])
  }
  // Short, open-ended belts only where a queue fits in front of the desks.
  for (let i = 1; i < n; i++) {
    const u = (length * i) / n
    let v = 0.345
    while (v < 1.35 && fits(at(u, v + 0.12))) v += 0.075
    if (v < 0.48) continue
    const count = Math.ceil((v - 0.345) / 0.37)
    for (let j = 0; j <= count; j++) {
      const p = at(u, 0.345 + ((v - 0.345) * j) / count)
      k.cyl(0x586d78, p.x, 0.009, p.z, 0.075, 0.018)
      k.cyl(0xa4b7bd, p.x, 0.084, p.z, 0.021, 0.154)
      k.cyl(dark, p.x, 0.16, p.z, 0.034, 0.036)
    }
    k.line(accent, at(u, 0.345).setY(0.154), at(u, v).setY(0.154), 0.012, 0.029)
    obstacles.push([u, 0.315, v + 0.03, 0.04])
  }
  area.walkable = (x, z) => {
    const dx = x - start.x,
      dz = z - start.z
    const u = dx * axis.x + dz * axis.z,
      v = dx * normal.x + dz * normal.z
    return !obstacles.some(
      ([a, b, c, w]) => Math.abs(u - a) < w && v > b && v < c,
    )
  }
}
function balustrade(k, s, a, b) {
  const start = vec(a, 0.069),
    end = vec(b, 0.069)
  s.glass.line(0x85c8d6, start, end, 0.014, 0.128)
  k.line(0x5a7789, vec(a, 0.137), vec(b, 0.137), 0.019, 0.016)
  k.line(white, vec(a, 0.016), vec(b, 0.016), 0.028, 0.03)
  const n = Math.ceil(start.distanceTo(end) / 0.55)
  for (let i = 0; i < n; i++) {
    const p = start.clone().lerp(end, i / n)
    k.cyl(0xcbdbde, p.x, 0.069, p.z, 0.015, 0.136)
  }
}
function furnish(k, s, area, accent, anim, rows) {
  let { kind, p, x, z, w, d } = area
  const plate = s.plate
  if (kind === 'base') {
    railing(area, (a, b) => {
      if (
        area.landings.some(
          (p) =>
            Math.hypot((a[0] + b[0]) / 2 - p.x, (a[1] + b[1]) / 2 - p.z) < 0.62,
        )
      ) {
        balustrade(k, s, a, b)
        return
      }
      if (area.wallStyle === 'solid') {
        k.line(0xd9e5df, vec(a, 0.17), vec(b, 0.17), 0.052, 0.34)
        return
      }
      if (area.wallStyle === 'open') return
      if (area.wallStyle === 'glass') {
        s.glass.line(0x75bed0, vec(a, 0.169), vec(b, 0.169), 0.02, 0.32)
        k.line(0x6f8d9b, vec(a, 0.014), vec(b, 0.014), 0.036, 0.028)
        const start = vec(a, 0),
          end = vec(b, 0),
          len = start.distanceTo(end),
          panes = Math.max(1, Math.round(len / 1.2))
        for (let j = 1; j < panes; j++) {
          const v = start.clone().lerp(end, j / panes)
          k.box(0x6f8d9b, v.x, 0.17, v.z, 0.012, 0.32, 0.012)
        }
        return
      }
      s.glass.line(0x5395b1, vec(a, 0.15), vec(b, 0.15), 0.044, 0.222)
      k.line(0x7a9bab, vec(a, 0.039), vec(b, 0.039), 0.069, 0.077)
      k.line(white, vec(a, 0.265), vec(b, 0.265), 0.09, 0.04)
      let len = vec(a, 0).distanceTo(vec(b, 0))
      for (let j = 0; j < len; j += 1.35) {
        let v = vec(a, 0.14).lerp(vec(b, 0.14), j / len)
        k.box(white, v.x, 0.14, v.z, 0.06, 0.28, 0.06)
      }
    })
  } else if (['food', 'retail', 'lounge'].includes(kind)) {
    const tint =
      kind === 'food'
        ? pick([0xfaa455, 0xed7754, 0xe8a86d])
        : pick([0x7199ce, 0xb997d6, 0x64bba9, 0x619fb0, 0xeb9696])
    const h = 0.36 + (area.sourceIndex % 5) * 0.038 + random() * 0.003
    plate(p, 0.01, h, tint, 0x45647c)
    plate(p, h + 0.01, 0.095, kind === 'food' ? 0xffdbaf : 0xe1eaf3, tint)
    along(p, (a, b) => {
      let len = vec(a, 0).distanceTo(vec(b, 0))
      if (len < 0.25) return
      k.line(tint, vec(a, h), vec(b, h), 0.056, 0.095)
      k.line(white, vec(a, h + 0.102), vec(b, h + 0.102), 0.045, 0.035)
      const panels = Math.ceil(len / 0.42)
      for (let i = 0; i < panels; i++) {
        let v = vec(a, h / 2).lerp(vec(b, h / 2), i / panels)
        k.box(white, v.x, h / 2, v.z, 0.034, h, 0.034)
        if (i % 3 === 1) {
          let start = vec(a, h * 0.49).lerp(vec(b, h * 0.49), i / panels)
          k.line(
            0xffe4a6,
            start,
            start.clone().lerp(vec(b, h * 0.49), 0.8 / (panels - i)),
            0.021,
            h * 0.72,
          )
        }
      }
    })
    if (w > 0.78 && d > 0.78 && inside(area, x, z)) {
      k.box(tint, x, h + 0.13, z, Math.min(w * 0.53, 0.85), 0.055, 0.27)
      for (let i = -1; i <= 1; i++)
        k.box(white, x + 0.13 * i, h + 0.166, z, 0.066, 0.025, 0.16)
    }
  } else if (kind === 'row') {
    checkIn(k, area, accent, rows)
  } else if (kind === 'baggage') {
    plate(p, 0.012, 0.15, dark, 0x76848d)
    carousel(k, p, anim)
    along(p, (a, b) => {
      k.line(0xaab6ba, vec(a, 0.167), vec(b, 0.167), 0.054, 0.039)
      const start = vec(a, 0.17),
        end = vec(b, 0.17),
        len = start.distanceTo(end)
      const angle = Math.atan2(end.x - start.x, end.z - start.z)
      for (let j = 0; j < len; j += 0.124) {
        const q = start.clone().lerp(end, j / len)
        k.box(0x526777, q.x, 0.179, q.z, 0.115, 0.034, 0.067, angle)
      }
    })
  } else if (kind === 'gate') {
    s.floorFill(area, 0xcbdde4)
    for (let u = x - w * 0.42; u < x + w * 0.45; u += 1.1)
      for (let v = z - d * 0.4; v < z + d * 0.43; v += 0.95) {
        if (
          !inside(area, u - 0.1, v) ||
          !inside(area, u + 0.47, v) ||
          area.seatBlocked(u + 0.17, v)
        )
          continue
        if (
          area.finish &&
          !area.finish.some(([outline, ...holes]) => {
            const covers = (p) => inside({ p, ...bounds(p) }, u + 0.17, v)
            return covers(outline) && !holes.some(covers)
          })
        )
          continue
        for (let j = 0; j < 3; j++) {
          k.box(0x859fac, u + 0.17 * j, 0.047, v, 0.032, 0.09, 0.136)
          k.box(
            0xc4d2d2,
            u + 0.17 * j - 0.081,
            0.134,
            v - 0.012,
            0.019,
            0.028,
            0.184,
          )
          k.box(
            j === 1 ? 0x457997 : glass,
            u + 0.17 * j,
            0.095,
            v,
            0.154,
            0.066,
            0.22,
          )
          k.box(dark, u + 0.17 * j, 0.156, v - 0.093, 0.153, 0.14, 0.054)
        }
      }
  } else if (kind === 'garden' || kind === 'water') {
    // Keep pooled water above the planting bed where the map polygons overlap.
    plate(
      p,
      0.01,
      kind === 'garden' ? 0.07 : 0.09,
      kind === 'garden' ? 0x80c561 : 0x40c0df,
    )
    if (kind === 'garden') {
      // Walking collisions must not depend on the order of floor visits.
      let seed = Math.abs(Math.round(x * 1000 + z * 90000)) + 1
      const sample = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      for (let i = 0; i < Math.min(300, w * d * 13); i++) {
        let u = x + (sample() - 0.5) * w,
          v = z + (sample() - 0.5) * d
        if (inside(area, u, v) && !area.reserved(u, v)) {
          area.trees.push({ x: u, z: v })
          const size = 0.092 + sample() * 0.109
          const room = area.underSkytrain
            ? gardenHeadroom(u, heights.L2 + 0.04, v, size * 0.825)
            : Infinity
          k.tree(u, 0.04, v, Math.min(size, room / 2.9))
        }
      }
    }
  } else if (kind === 'void') {
    railing(area, (a, b) => {
      balustrade(k, s, a, b)
    })
  } else if (kind === 'parking') {
    s.floorFill(area, 0x98a9b3)
  } else if (kind === 'wall') plate(p, 0.01, 0.27, white, 0xc1cbd2)
  else if (kind === 'security' || kind === 'immigration') {
    s.floorCheckpoint(area)
    // Lines of readers face the short dimension of each checkpoint.
    // Glazed screens sit on the pedestals, leaving the lanes open.
    const passport = kind === 'immigration'
    const rotate = d > w
    const span = Math.max(w, d)
    const depth = Math.min(0.4, Math.min(w, d) * 0.65)
    const count = Math.max(2, Math.floor(span / (passport ? 0.42 : 0.39)))
    for (let i = 0; i < count; i++) {
      const t = span * ((i + 0.5) / count - 0.5)
      const u = x + (rotate ? 0 : t),
        v = z + (rotate ? t : 0)
      const box = (tint, y, b, h, len) =>
        k.box(tint, u, y, v, rotate ? len : b, h, rotate ? b : len)
      const rx = rotate ? depth / 2 : 0.061,
        rz = rotate ? 0.061 : depth / 2
      if (
        ![-1, 1].every((a) =>
          [-1, 1].every((b) => inside(area, u + a * rx, v + b * rz)),
        ) ||
        area.seatBlocked(u, v)
      )
        continue
      area.checkpoints.push({
        x: u,
        z: v,
        rx: rx + 0.02,
        rz: rz + 0.02,
        passport,
      })
      box(dark, 0.1, 0.122, 0.15, depth)
      box(passport ? 0x268186 : 0x427fa5, 0.172, 0.13, 0.029, depth)
      box(white, 0.196, 0.11, 0.022, 0.147)
      box(0x1c394a, 0.219, 0.085, 0.028, 0.102)
      box(0x62ffd2, 0.236, 0.061, 0.009, 0.022)
      if (passport) {
        s.glass.box(
          0x66bed0,
          u,
          0.267,
          v,
          rotate ? depth : 0.012,
          0.15,
          rotate ? 0.012 : depth,
        )
        box(0xc1d9d9, 0.348, 0.022, 0.015, depth)
      }
    }
  }
}
function landmark(k, { title, x, z }, anim, level, resources) {
  if (installation(k, { title, x, z }, anim)) return
  if (/Wonderfall/i.test(title)) {
    const height = 1.4
    for (let side of [-1, 1])
      for (let i = 0; i < 18; i++) {
        const u = x - 0.12 + 0.31 * cos(i * 0.08),
          w = z + side * (1.03 + 0.049 * i)
        k.cyl(0xc0925a, u, height / 2, w, 0.048, height + 0.08)
        k.ball(
          i % 2 ? 0x589249 : 0x336947,
          u - 0.063,
          0.25 + 0.047 * i,
          w,
          0.201,
          0.37,
          0.178,
        )
      }
    k.box(0x168cbc, x + 0.1, height / 2, z, 0.2, height, 1.92)
    for (let side of [-1, 1])
      for (let i = 0; i < 36; i++)
        k.ball(
          pick([green, 0x8dcc49, 0x398359]),
          x,
          random() * height,
          z + side * (1 + random() * 0.54),
          0.39,
        )
    // The LED wall faces the check-in hall. Scroll the water on its
    // surface so the highlights can't disappear behind static geometry.
    const seconds = { value: 0 }
    const screen = new T.Mesh(
      new T.PlaneGeometry(1.92, height),
      new T.ShaderMaterial({
        uniforms: { seconds },
        vertexShader: `
        varying vec2 st;
        void main(){
          st=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
        fragmentShader: `
        varying vec2 st;
        uniform float seconds;
        float hash(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
          q+=dot(q,q.yzx+19.19);
          return fract((q.x+q.y)*q.z);
        }
        float noise(vec2 p){
          vec2 a=floor(p),f=fract(p);
          f=f*f*(3.-2.*f);
          return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),
                     mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
        }
        void main(){
          float t=seconds,x=st.x,y=st.y;
          float fall=1.-sqrt(1.08-y);
          float stream=x+.012*sin(11.*x+t+3.*y)+.003*sin(41.*x-6.*y+t);
          float volume=noise(vec2(stream*13.,fall*6.+t*3.));
          float flow=noise(vec2(stream*62.,fall*11.+t*6.+volume));
          float spray=noise(vec2(stream*201.,fall*31.+t*16.));
          float light=smoothstep(.23,.8,volume*.48+flow*.37+spray*.23);
          float lip=.15+.028*sin(x*17.+t*2.)+.055*noise(vec2(x*24.,t*5.));
          vec3 sea=vec3(.009,.117,.206), aqua=vec3(.032,.62,.79);
          vec3 water=mix(sea,aqua,light);
          water=mix(water,vec3(.87,.99,1.),smoothstep(.53,1.,light));
          float ripple=noise(vec2(x*20.,y*111.+t*6.));
          vec3 pool=mix(sea,aqua,ripple*.9);
          vec3 color=mix(pool,water,smoothstep(lip-.03,lip+.03,y));
          float foam=1.-smoothstep(.014,.13+spray*.062,abs(y-lip));
          color=mix(color,vec3(1.),foam*(.81+.19*ripple));
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`,
      }),
    )
    screen.rotation.y = -pi / 2
    screen.position.set(x - 0.011, height / 2 + 0.008, z)
    screen.name = 'The Wonderfall'
    k.group.add(screen)
    resources.push(screen.geometry, screen.material)
    anim.push((t) => {
      seconds.value = t
    })
  } else if (title === 'Heritage Zone') {
    heritage(k)
  } else if (/garden|dreamscape|valley|Canopy Park|Maze/i.test(title)) {
    // The two Butterfly Garden cuts share the same planting regardless of load order.
    const butterfly = /butterfly/i.test(title)
    let seed = 31
    const sample = butterfly
      ? () => (seed = (seed * 16807) % 2147483647) / 2147483647
      : random
    k.cyl(green, x, 0.09, z, 1.63, 0.18)
    for (let j = 0; j < 14; j++) {
      k.tree(
        x + 0.63 * cos(j),
        0.12,
        z + 0.62 * sin(j),
        (0.18 + sample() * 0.26) * (butterfly && sin(j) > 0 ? 0.43 : 1),
        sample,
      )
      k.ball(
        [gold, white, 0xf66280][Math.floor(sample() * 3)],
        x + 0.67 * cos(j),
        0.32,
        z + 0.65 * sin(j),
        0.22,
      )
    }
    if (butterfly) {
      k.cyl(0x53b9c1, x, 0.18, z, 0.98, 0.05)
      for (let j = 0; j < 14; j++) {
        const u = x + 0.52 * sin(j * 0.21 - 1.4),
          v = z - 0.54 * cos(j * 0.21 - 1.4)
        k.ball(
          j % 3 ? 0x587979 : 0x768779,
          u,
          0.44,
          v,
          0.34,
          0.77 + 0.32 * cos(j),
          0.43,
        )
        k.cyl(
          0x9ce3ed,
          x + (j - 7) * 0.035,
          0.48,
          z - 0.21 + 0.05 * sin(j),
          0.046,
          0.55 + 0.21 * cos(j * 0.4),
        )
        k.ball(white, x + (j - 7) * 0.035, 0.21, z - 0.172, 0.076)
      }
      butterflies(k, x, z, anim)
    }
  }
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
// The two B1 lift symbols flank the narrow passage to Orchis.
export const orchisLift = (p) =>
  p.level === 't1.b1' && p.kind === 'lift' && (p.x === 4.39 || p.x === 4.97)

export function stairPlan({ p, q, up }) {
  const [a, b] = up ? [p, q] : [q, p]
  return layout.banks[
    [
      a.level,
      b.level,
      ...[a.x, a.z, b.x, b.z].map((n) => Math.round(n * 100)),
    ].join(':')
  ]
}

export function markerPosition(p, deck) {
  const anchor = deck?.anchors?.get(p)
  if (anchor) return anchor
  if (p.kind !== 'stairs') return p
  const links = stairPairs.get(p)
  const link = links?.find((r) => r.up) ?? links?.[0]
  if (!link) return p
  const [x, z, yaw, d, w] = stairPlan(link)
  const t = link.up ? 0 : d,
    side = 0.116 * w * (link.up ? 1 : -1)
  return {
    x: x + sin(yaw) * t + cos(yaw) * side,
    z: z + cos(yaw) * t - sin(yaw) * side,
  }
}

// Match the ends named on the passenger map, retaining the public/transit distinction.
function transfersFor(points, index) {
  let transfers = []
  for (let p of points) {
    if (p.title === 'The Slide@T3') {
      transfers.push({
        p,
        q: directory.find((q) => q.level === 't3.b3' && q.title === 'T3 Slide'),
        title: 'Slide to B3',
        slide: true,
      })
      continue
    }
    let train = p.title.match(/^Skytrain to (T[123]) (.+)$/)
    let q
    if (train && train[1].toLowerCase() !== sites[index]) {
      const title = 'Skytrain to ' + sites[index].toUpperCase() + ' ' + train[2]
      q = directory
        .filter(
          (v) =>
            v.level === train[1].toLowerCase() + '.l2' && v.title === title,
        )
        .sort((u, v) => Math.abs(p.z - u.z) - Math.abs(p.z - v.z))[0]
    } else if (
      /^(Entrance to Jewel|Connector to Jewel|Connector to T1|Bridge to T[23]|Crosswalk to T1)$/.test(
        p.title,
      )
    ) {
      q = directory
        .filter(
          (v) =>
            v.index !== p.index &&
            /^(Entrance to Jewel|Connector to Jewel|Connector to T1|Bridge to T[23]|Crosswalk to T1)$/.test(
              v.title,
            ) &&
            distance(v, p) < 1,
        )
        .sort((a, b) => distance(a, p) - distance(b, p))[0]
    }
    if (
      p.title === 'Skytrain to A15-A21 (transit)' ||
      (p.title === 'Skytrain to T3 (transit)' && index === 2)
    ) {
      q = directory.find(
        (v) =>
          v.level === p.level &&
          v.title ===
            (train
              ? 'Skytrain to A15-A21 (transit)'
              : 'Skytrain to T3 (transit)'),
      )
      if (q) transfers.push({ p, q, title: p.title.split(' (')[0] })
      continue
    }
    if (q)
      transfers.push({
        p,
        q,
        title: train
          ? 'Skytrain to ' + train[1]
          : 'Walk to ' +
            (q.index === 4 ? 'Jewel' : sites[q.index].toUpperCase()),
      })
  }
  return transfers
}
// Index the actual fixture and balustrade meshes before batching the crowd.
// Conservative boxes also catch narrow posts between two path samples.
function crowdSpace(radius, height, kits, oriented = false) {
  const cells = new Map(),
    box = new T.Box3()
  for (const kit of kits)
    for (const [geometry, parts] of kit.parts) {
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      for (const [matrix] of parts) {
        box.copy(geometry.boundingBox).applyMatrix4(matrix)
        if (box.min.y > height || box.max.y < 0.046) continue
        const l = box.min.x,
          r = box.max.x,
          t = box.min.z,
          b = box.max.z
        const obstacle = { l, r, t, b }
        if (
          oriented &&
          matrix.elements[2] &&
          !matrix.elements[1] &&
          !matrix.elements[9]
        ) {
          const m = matrix.elements
          obstacle.axes = [0, 8].map((i) => {
            const size = Math.hypot(m[i], m[i + 2]),
              dx = m[i] / size,
              dz = m[i + 2] / size
            return (x, z, margin) =>
              Math.abs((x - m[12]) * dx + (z - m[14]) * dz) < size / 2 + margin
          })
        }
        for (let a = Math.floor(l - radius); a <= r + radius; a++)
          for (let b0 = Math.floor(t - radius); b0 <= b + radius; b0++) {
            const key = a * 1024 + b0
            if (!cells.has(key)) cells.set(key, [])
            cells.get(key).push(obstacle)
          }
      }
    }
  return (x, z, r, depth = r) =>
    !cells
      .get(Math.floor(x) * 1024 + Math.floor(z))
      ?.some(
        (b) =>
          x > b.l - r &&
          x < b.r + r &&
          z > b.t - depth &&
          z < b.b + depth &&
          (!b.axes || b.axes.every((test) => test(x, z, r))),
      )
}
function crowds(k, points, clear, anim, level, boundary, blocks, space) {
  // Crowd placement is repeatable even if the user visits floors out of order.
  let seed = 1,
    walking = 0
  for (const c of level) seed = (seed * 31 + c.charCodeAt(0)) % 2147483647
  const sample = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const people = []
  // Include arms, cap, backpack and the suitcase beside a stationary guest.
  // A thin wall can fit entirely between two valid centre samples.
  const solids = blocks.filter((b) =>
    [
      'wall',
      'retail',
      'food',
      'row',
      'baggage',
      'water',
      'wc',
      'lounge',
    ].includes(b.kind),
  )
  function fits(x, z, r) {
    if (!space(x, z, r) || boundary(x, z, r + 0.025) || !clear(x, z))
      return false
    for (const b of solids) {
      if (x < b.l - r || x > b.r + r || z < b.t - r || z > b.b + r) continue
      if (inside(b, x, z)) return false
      for (let i = 0, j = b.p.length - 1; i < b.p.length; j = i++) {
        const [a, c] = b.p[j],
          dx = b.p[i][0] - a,
          dz = b.p[i][1] - c
        const t = Math.max(
          0,
          Math.min(1, ((x - a) * dx + (z - c) * dz) / (dx * dx + dz * dz || 1)),
        )
        if ((x - a - t * dx) ** 2 + (z - c - t * dz) ** 2 < r * r) return false
      }
    }
    return true
  }
  let count = 0
  const walkers = []
  for (let p of points) {
    if (!['gate', 'row', 'food', 'fun', 'retail', 'stairs'].includes(p.kind))
      continue
    const row =
      p.kind === 'row' &&
      solids.find((b) => b.kind === 'row' && inside(b, p.x, p.z))
    for (let j = 0; j < 6; j++) {
      let x = p.x + sample() * 3 - 1.5,
        z = p.z + sample() * 3 - 1.5
      // Never place a passenger or suitcase in the service gap.
      if (row && j < 4 && row.desks.length) {
        const desk =
          row.desks[(j + Math.floor(row.desks.length / 2)) % row.desks.length]
        const q = desk.clone().addScaledVector(row.front, 0.49 + j * 0.33)
        x = q.x
        z = q.z
      }
      if (
        row &&
        row.desks.length &&
        V(x, 0, z).sub(row.desks[0]).dot(row.front) < 0.21
      )
        continue
      if (!fits(x, z, 0.07)) continue
      let tint = pick([blue, 0x397263, 0xf67c4c, gold, 0x9e7cd6, 0x365a78])
      let dx = cos(count * 1.7) * 0.95,
        dz = sin(count * 1.7) * 0.95
      if (
        !row &&
        count % 5 === 0 &&
        walking < 14 &&
        sameArea(level, { x, z }, { x: x + dx, z: z + dz }, boundary) &&
        Array.from({ length: 41 }, (_, i) => i / 40).every((f) =>
          fits(x + dx * f, z + dz * f, 0.096),
        )
      ) {
        walking++
        const guest = new T.Object3D()
        guest.scale.setScalar(0.12)
        people.push({ x, z, dx, dz, guest })
        walkers.push({ x, z, dx, dz, guest, tint })
      } else {
        k.cyl(dark, x, 0.045, z, 0.06, 0.09)
        k.cyl(tint, x, 0.115, z, 0.102, 0.116)
        k.ball(0xf8bc87, x, 0.206, z, 0.11)
        k.ball(0x483643, x, 0.235, z, 0.123, 0.078, 0.123)
        const bag = j % 2 === 0 && fits(x + 0.1, z, 0.07)
        people.push({ x, z, bag })
        if (bag) k.box(tint, x + 0.1, 0.071, z, 0.079, 0.135, 0.107)
      }
      count++
      break
    }
  }
  if (walkers.length) {
    const template = traveller(0)
    const pieces = []
    template.traverse((o) => {
      if (!o.isInstancedMesh) return
      pieces.push({
        geometry: o.geometry,
        material: o.material,
        count: o.count,
        matrices: o.instanceMatrix.array,
        colors: o.instanceColor?.array,
        castShadow: o.castShadow,
        receiveShadow: o.receiveShadow,
        mask: o.layers.mask,
      })
    })
    const group = new T.Group()
    group.name = 'Walking travellers'
    group.userData.dynamic = true
    const batches = []
    const color = new T.Color()
    for (const piece of pieces) {
      const mesh = new T.InstancedMesh(
        piece.geometry,
        piece.material,
        piece.count * walkers.length,
      )
      mesh.castShadow = piece.castShadow
      mesh.receiveShadow = piece.receiveShadow
      mesh.layers.mask = piece.mask
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      let at = 0
      for (const walker of walkers) {
        const tint = new T.Color(walker.tint)
        for (let j = 0; j < piece.count; j++, at++) {
          if (!piece.colors) continue
          const o = j * 3
          if (
            piece.colors[o] === 0 &&
            piece.colors[o + 1] === 0 &&
            piece.colors[o + 2] === 0
          )
            color.copy(tint)
          else
            color.setRGB(
              piece.colors[o],
              piece.colors[o + 1],
              piece.colors[o + 2],
            )
          mesh.setColorAt(at, color)
        }
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      group.add(mesh)
      batches.push({ mesh, piece })
    }
    k.group.add(group)
    const matrix = new T.Matrix4()
    const update = (t) => {
      for (const walker of walkers) {
        const { x, z, dx, dz, guest } = walker,
          a = t * 0.89 + x,
          u = 0.5 + 0.5 * sin(a)
        const px = x + dx * u,
          pz = z + dz * u
        guest.position.set(
          px,
          0.018 +
            0.01 * sin(11 * t) +
            (level === 't3.l2' ? bridgeRise(px, pz) : 0),
          pz,
        )
        guest.rotation.y = Math.atan2(dx, dz) + (cos(a) < 0 ? pi : 0)
        guest.updateMatrix()
      }
      for (const { mesh, piece } of batches) {
        for (const [i, walker] of walkers.entries()) {
          const transform = walker.guest.matrix
          for (let j = 0; j < piece.count; j++) {
            matrix.fromArray(piece.matrices, j * 16).premultiply(transform)
            mesh.setMatrixAt(i * piece.count + j, matrix)
          }
        }
        mesh.instanceMatrix.needsUpdate = true
      }
    }
    update(0)
    anim.push(update)
  }
  return people
}
export function interior(
  index,
  level = index === 5
    ? 'hotel.l3'
    : index === 4
      ? 'jewel.l1'
      : sites[index] + '.l2',
  fitRooms,
) {
  if (index === 5) return level === 'hotel.l2' ? hotelLobby() : hotel()
  const k = new Kit(),
    resources = [],
    s = surfaces(),
    anim = [],
    accent = theme[index]
  const boundary = partition(level, k, resources)
  // Reserve the reviewed walls before selecting shop entrances.
  const markedRooms = roomPlans[level]
    .filter((q) => q.marked && !fitRooms)
    .map(({ p }) => ({ p, ...bounds(p) }))
  const baseShapes = floors[level].areas
      .filter(([kind]) => kind === 'base')
      .map(([, points]) => ({ p: points, ...bounds(points) })),
    baseWall = (points) =>
      baseShapes.some((base) =>
        points.every(([x, z]) => pointToEdges(x, z, base.p) <= 0.06),
      )
  const baseEdges = new Map(),
    baseKey = (x, z) => Math.floor(x) * 1024 + Math.floor(z)
  for (const base of baseShapes) {
    const p = base.p
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i],
        [bx, bz] = p[(i + 1) % p.length]
      if (ax === bx && az === bz) continue
      const edge = {
        x: ax,
        z: az,
        dx: bx - ax,
        dz: bz - az,
        len: (bx - ax) ** 2 + (bz - az) ** 2 || 1,
      }
      const l = Math.min(ax, bx) - 0.05,
        r = Math.max(ax, bx) + 0.05,
        t = Math.min(az, bz) - 0.05,
        b = Math.max(az, bz) + 0.05
      for (let gx = Math.floor(l); gx <= Math.floor(r); gx++)
        for (let gz = Math.floor(t); gz <= Math.floor(b); gz++) {
          const id = baseKey(gx, gz)
          let list = baseEdges.get(id)
          if (!list) baseEdges.set(id, (list = []))
          list.push(edge)
        }
    }
  }
  function nearBaseEdge(x, z, radius = 0.04) {
    const list = baseEdges.get(baseKey(x, z))
    if (!list) return false
    const r2 = radius * radius
    for (const e of list) {
      const a = x - e.x,
        b = z - e.z,
        t = Math.max(0, Math.min(1, (a * e.dx + b * e.dz) / e.len))
      if ((a - t * e.dx) ** 2 + (b - t * e.dz) ** 2 < r2) return true
    }
    return false
  }
  const areas = floors[level].areas.flatMap(([kind, ring], i) => {
    const unit = clippedUnit(level, i),
      rawRing = unit?.ring ?? ring,
      gateWall = kind === 'wall' ? layout.gateWalls?.[level]?.[i] : null
    if (kind === 'wall' && baseWall(rawRing)) return []
    const polygons = gateWall
      ? gateWall
      : kind === 'wall' && index < 3 && level.endsWith('.l2')
        ? stationWalls(ring)
        : [rawRing]
    return polygons.map((p) => ({
      sourceIndex: i,
      finish: unit?.finish ?? layout.finishes[level][i],
      kind,
      p,
      ...bounds(p),
    }))
  })
  // The T2 south car park, its aisles and parked vehicles already
  // belong to the outdoor scene. Keep its footprint for navigation.
  const openLot = (a) =>
    level === 't2.l1' && a.t > 38 && a.r < 9 && a.b < 50 && a.l > 2
  const shafts = layout.shafts[level].map((p) => ({
    kind: 'void',
    p,
    ...bounds(p),
    shaft: true,
  }))
  areas.push(...shafts)
  const inShaft = (x, z) => shafts.some((a) => inside(a, x, z))
  // T2 contains two traces of the same holdroom with a few cm of drift.
  const gateRooms = []
  for (const g of areas.filter((a) => a.kind === 'gate')) {
    if (
      gateRooms.some((q) =>
        ['l', 'r', 't', 'b'].every((key) => Math.abs(g[key] - q[key]) < 0.042),
      )
    )
      continue
    gateRooms.push(g)
  }
  // Retain separate seating and boarding desks. Only the glass follows
  // the union of rooms that share a mapped screening area.
  const shared = layout.shared[level] ?? []
  const partitions = gateRooms.filter(
    (g) => !shared.some((q) => q.rooms.includes(g.sourceIndex)),
  )
  for (const { outline, scanners, scanner, rooms: members, open } of shared) {
    const list = scanners || (scanner ? [scanner] : []),
      zones = list.map((p) => ({ p, ...bounds(p) }))
    partitions.push({
      kind: 'gate',
      p: outline,
      ...bounds(outline),
      scanners: zones,
      scanner: zones[0],
      members,
      open,
    })
  }
  const screenZones = areas.filter((a) => a.kind === 'security')
  for (const g of partitions) {
    if (g.scanner || g.scanners?.length) continue
    const labels = directory.filter(
      (p) =>
        p.level === level &&
        p.kind === 'gate' &&
        p.title.startsWith('Gate ') &&
        inside(g, p.x, p.z),
    )
    const points = labels.length ? labels.map((p) => [p.x, p.z]) : [[g.x, g.z]],
      nearest = pickScannerZone(
        g.p,
        screenZones.map((zone) => zone.p),
        points,
      )
    if (nearest >= 0) g.scannerZone = screenZones[nearest]
  }
  const bases = areas.filter((a) => a.kind === 'base')
  let adjoining
  const joint = []
  if (['jewel.l3', 't2.l3', 't3.l2'].includes(level)) {
    const otherLevels = index === 4 ? ['t2.l3', 't3.l2'] : ['jewel.l3']
    // The three plans share ramp and belt surfaces. Each patch is
    // drawn by one plan but carries passengers approaching from either.
    for (const other of otherLevels)
      for (const rings of slabs[other])
        joint.push(rings.map((p) => ({ p, ...bounds(p) })))
    adjoining = otherLevels.flatMap((l) =>
      floors[l].areas
        .filter(([k]) => k === 'base')
        .map(([, p]) => ({ p, ...bounds(p) })),
    )
  }
  // A three-point line on the First Class driveway is the kerb,
  // already traced by the road mesh, not an interior partition.
  const drive = (a) =>
    level === 't3.l2' &&
    a.kind === 'wall' &&
    a.p.length === 3 &&
    street(a.x, a.z)
  const blocks = areas.filter((a) =>
    [
      'void',
      'wall',
      'retail',
      'food',
      'row',
      'baggage',
      'water',
      'wc',
      'lounge',
    ].includes(a.kind),
  )
  // Most placement probes ask if a point is inside any room. Index the
  // bounding boxes so the exact polygon test only runs for nearby rooms.
  const blockGrid = spatialGrid(4),
    baseGrid = spatialGrid(4)
  for (const b of blocks) blockGrid.add(b, b.l, b.t, b.r, b.b)
  for (const b of bases) baseGrid.add(b, b.l, b.t, b.r, b.b)
  const extent = bounds(bases.flatMap((a) => a.p))
  const rows = areas.filter((a) => a.kind === 'row')
  const points = directory.filter((a) => a.level === level)
  for (const row of rows)
    row.ticketing = points.some(
      (p) =>
        p.kind === 'row' && /ticketing/i.test(p.title) && inside(row, p.x, p.z),
    )
  const gates = points.filter((a) => a.kind === 'gate' && level.endsWith('l2'))
  const stairs = points.filter((a) => a.kind === 'stairs')
  const links = stairs.flatMap((p) => stairPairs.get(p))
  const landings = links.flatMap((link) => {
    const [x, z, yaw, d, w] = stairPlan(link)
    return Array.from({ length: 11 }, (_, j) => ({
      x: x + sin(yaw) * (d * (j / 10 - 0.04) + 0.08 * (j / 5 - 1)),
      z: z + cos(yaw) * (d * (j / 10 - 0.04) + 0.08 * (j / 5 - 1)),
      radius: 0.29 * w + 0.105,
    }))
  })
  // The rail needs to end before the walk-off pad, including the
  // upper comb where the stairs end just beyond the source symbol.
  const railOpenings = links.map((link) => {
    const [u, v, yaw, d, w] = stairPlan(link)
    const x = u + (link.up ? 0 : d) * sin(yaw),
      z = v + (link.up ? 0 : d) * cos(yaw)
    // Where a rising flight leaves an infill pad over a void, the bank
    // itself guards the edge. Stop the floor panel at its outer stringer.
    const rise = Math.abs(
      heights[levelName(link.q.level)] - heights[levelName(link.p.level)],
    )
    // Allow for the full facade height plus the rider radius and panel end.
    const depth = link.up ? 0.132 + ((d - 0.264) * 0.26) / rise + 0.075 : 0.1
    return {
      x,
      z,
      open(a, b) {
        const t = ((a - x) * sin(yaw) + (b - z) * cos(yaw)) * (link.up ? -1 : 1)
        return (
          t > -depth &&
          t < 0.085 &&
          Math.abs((a - x) * cos(yaw) - (b - z) * sin(yaw)) < 0.2 * w + 0.046
        )
      },
    }
  })
  const landingGrid = spatialGrid(1)
  for (const p of landings) landingGrid.around(p, p.x, p.z, 0.7)
  const inLanding = (x, z) =>
    landingGrid
      .at(x, z)
      .some(
        (p) =>
          Math.abs(p.x - x) < 0.56 &&
          Math.hypot(p.x - x, p.z - z) < p.radius + 0.09,
      )
  const transfers = transfersFor(points, index)
  // The two labels at the Jewel end mark the same door. Stay in the
  // L3 cut all the way across. Only cross levels at the T3 concourse.
  const west = transfers.find(
    (r) =>
      r.p.title === 'Bridge to T3' ||
      (level === 't3.l2' && r.p.title === 'Entrance to Jewel'),
  )
  if (west) {
    const threshold = { x: -19.62, z: -30.29 }
    west.sign = west.p
    west.p = { ...west.p, ...threshold }
    west.q = { ...west.q, ...threshold }
    west.west = true
  }
  const onLink = (x, z) =>
    !!west && x > -20.45 && x < -13.65 && z < -30.24 && z > -58
  const westBases =
    level === 'jewel.l3'
      ? floors['t3.l2'].areas
          .filter(([k]) => k === 'base')
          .map(([, p]) => ({ p, ...bounds(p) }))
      : []
  const extension = (x, z) =>
    onLink(x, z) && westBases.some((b) => inside(b, x, z))
  const lifts = points.flatMap((p) => liftStops.get(p) || [])
  const forbidden = points.filter(
    (p) =>
      /Rain Vortex|Wonderfall/i.test(p.title) ||
      p.kind === 'gate' ||
      p.kind === 'lift' ||
      transfers.some((t) => t.p === p),
  )
  // Keep furniture away from wayfinding signs, but let travellers pass
  // under the overhead walkway markers.
  const walks = transfers.filter((t) => t.title.startsWith('Walk'))
  const slide =
    level === 't3.l1' ? slidePoint(0) : level === 't3.b2' ? shortSlide(0) : null
  const approach = (x, z) =>
    slide &&
    Math.abs(x - slide.x) < 0.19 &&
    z < slide.z - 0.035 &&
    z > slide.z - 1.2
  const obstacles = forbidden.filter(
    (p) =>
      !walks.some((t) => t.p === p) && !(slide && p.title === 'The Slide@T3'),
  )
  const signs = shopSigns(k, resources)
  const boards = new Kit(),
    lettering = shopSigns(boards, resources)
  boards.group.name = 'Overhead row and reclaim signs'
  const offset =
    level === 't3.l2'
      ? bridgeRise
      : (x, z) =>
          extension(x, z) ? bridgeRise(x, z) - (heights.L3 - heights.L2) : 0
  const belts = walkways(k, level, anim, offset)
  if (level === 'jewel.l3')
    for (const [x, z, u, v, width, length] of layout.belts['t3.l2']) {
      if (onLink(x, z))
        belts.push({ center: V(x, 0, z), axis: V(u, 0, v), width, length })
    }
  const busLane = publicBays(k, level, signs, anim)
  const shops = points.filter((p) => p.kind === 'retail' || p.kind === 'food')
  const access = level.includes('.b')
    ? (x, z) => onDrive(levelName(level), x, z, undefined, true)
    : () => false
  const street = (x, z) =>
    access(x, z) ||
    (/\.l[12]$/.test(level) &&
      onRoad(x, z, undefined, heights[levelName(level)], -0.055))
  const blocked = (x, z) =>
    blockGrid.at(x, z).some((a) => inside(a, x, z)) ||
    !baseGrid.at(x, z).some((a) => inside(a, x, z))
  const pavement = sidewalk(level)
  const checkpoints = [],
    arrivalsBanks = []
  const arrivals = directory.filter(
    (p) => p.level === 't1.l1' && p.title === 'Connector to Jewel',
  )
  function crossing(x, z) {
    if (level === 't1.l1' || level === 'jewel.l1')
      return (
        z >= -66.06 &&
        z <= -65.73 &&
        arrivals.some((p) => Math.abs(x - p.x) < 0.36)
      )
    return (
      (level === 't1.l2' || level === 'jewel.l2') &&
      z >= -72.27 &&
      z <= -68.8 &&
      jewelCrossings.some((c) => Math.abs(x - c) < 0.38)
    )
  }

  const ranks = interchange(k, signs, level, points, arrivals)
  const valley = level === 'jewel.l3'
  const bridgeRows = bridgeData[level]?.map((item) => [
    item.root[0],
    item.root[1],
    item.tangent[0],
    item.tangent[1],
    item.width,
    item.doorWidth ?? BOARDING_DOOR_WIDTH,
  ])
  const thresholds = bridgeRows?.length
    ? bridgeRows
    : gates.length
      ? Object.entries(layout.gates)
          .filter(([ref]) => ['CD', 'EF', 'AB', 'G'][index]?.includes(ref[0]))
          .map(([, p]) => p)
      : []
  function seatBlocked(x, z) {
    return (
      thresholds.some(([a, b]) => Math.hypot(x - a, z - b) < 0.73) ||
      forbidden.some(
        (p) => Math.abs(p.x - x) < 0.59 && Math.abs(p.z - z) < 0.47,
      ) ||
      inLanding(x, z) ||
      belts.some(({ center, axis, width, length }) => {
        const u = x - center.x,
          v = z - center.z
        return (
          Math.abs(u * axis.z - v * axis.x) < width / 2 + 0.33 &&
          Math.abs(u * axis.x + v * axis.z) < length / 2 + 0.39
        )
      })
    )
  }
  // The outline of a void may coincide with the exterior footprint.
  // Keep a rail only when a real slab touches at least one side of it.
  const faces = slabs[level].map((rings) =>
    rings.map((p) => ({ p, ...bounds(p) })),
  )
  const extensions = layout.extensions[level].map(([p]) => ({
    p,
    ...bounds(p),
  }))
  const extensionGrid = spatialGrid(4)
  for (const a of extensions) extensionGrid.add(a, a.l, a.t, a.r, a.b)
  const apron = (x, z) => extensionGrid.at(x, z).some((a) => inside(a, x, z))
  // A slab may cover a large floor with holes. Index the outer ring, then
  // run the exact outer and hole tests only in nearby cells.
  const faceGrid = spatialGrid(4),
    jointGrid = spatialGrid(4)
  for (const rings of faces) {
    const outer = rings[0]
    faceGrid.add(rings, outer.l, outer.t, outer.r, outer.b)
  }
  for (const rings of joint) {
    const outer = rings[0]
    jointGrid.add(rings, outer.l, outer.t, outer.r, outer.b)
  }
  const supportedBy = (grid, x, z) =>
    grid
      .at(x, z)
      .some(
        ([outer, ...holes]) =>
          inside(outer, x, z) && !holes.some((h) => inside(h, x, z)),
      )
  const support = (x, z) => supportedBy(faceGrid, x, z)
  // Keep a clear corridor inside every gate entrance. Partition glass and
  // furniture must not cross the lane behind a doorway.
  const gatePaths = []
  const liftPoints = points.filter((p) => p.kind === 'lift'),
    nearLift = (x, z) =>
      liftPoints.some(
        (p) => Math.abs(x - p.x) < 0.27 && Math.abs(z - p.z) < 0.275,
      )
  function gateApproach(x, z) {
    for (const [ax, az, bx, bz] of gatePaths) {
      const ex = bx - ax,
        ez = bz - az,
        len = ex * ex + ez * ez || 1,
        t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len))
      if (Math.hypot(x - ax - t * ex, z - az - t * ez) < 0.16) return true
    }
    for (const [gx, gz, ux, uz, width] of thresholds) {
      let nx = width === undefined ? uz : -uz,
        nz = width === undefined ? -ux : ux
      if (width === undefined && !support(gx + nx * 0.08, gz + nz * 0.08)) {
        nx = -nx
        nz = -nz
      }
      const dx = x - gx,
        dz = z - gz,
        depth = dx * nx + dz * nz
      if (depth < -0.06 || depth > 0.8) continue
      const half = width === undefined ? 0.45 : Math.max(0.22, width / 2 + 0.06)
      if (Math.abs(dx * ux + dz * uz) < half) return true
    }
    return false
  }
  function gatePanelCut(x, z, ex, ez) {
    if (nearLift(x, z)) return true
    for (const [gx, gz, ux, uz, width, doorWidth] of thresholds) {
      let nx = width === undefined ? uz : -uz,
        nz = width === undefined ? -ux : ux
      if (width === undefined && !support(gx + nx * 0.08, gz + nz * 0.08)) {
        nx = -nx
        nz = -nz
      }
      const dx = x - gx,
        dz = z - gz,
        depth = dx * nx + dz * nz
      if (depth < -0.06 || depth > 1.2) continue
      const half = openingHalf(doorWidth ?? BOARDING_DOOR_WIDTH) + 0.015
      if (Math.abs(dx * ux + dz * uz) >= half) continue
      if (depth <= 0.35) return true
    }
    return false
  }
  const thresholdOwners = thresholds.map(([gx, gz]) => {
    let best = null,
      bestDistance = Infinity
    for (const raw of gateRooms) {
      const d = pointToEdges(gx, gz, raw.p)
      if (d < bestDistance) {
        bestDistance = d
        best = raw.sourceIndex
      }
    }
    return (
      partitions.find(
        (g) => g.sourceIndex === best || g.members?.includes(best),
      ) ?? null
    )
  })
  const gateOpenings = thresholds.flatMap(
    ([gx, gz, ux, uz, width, doorWidth], index) => {
      let nx = width === undefined ? uz : -uz,
        nz = width === undefined ? -ux : ux
      if (width === undefined && !support(gx + nx * 0.08, gz + nz * 0.08)) {
        nx = -nx
        nz = -nz
      }
      const owner = thresholdOwners[index]
      return doorwayOpenings(
        gx,
        gz,
        ux,
        uz,
        nx,
        nz,
        doorWidth ?? BOARDING_DOOR_WIDTH,
      ).map((o) => ({
        ...o,
        owner,
      }))
    },
  )
  const gateOpeningsByRoom = new Map(
    partitions.map((room) => [
      room,
      gateOpenings.map((o) =>
        o.owner === room ? o : { ...o, d1: Math.max(o.d1, 0.4) },
      ),
    ]),
  )
  function gateHit(frame) {
    for (const [gx, gz, ux, uz, width] of thresholds) {
      let nx = width === undefined ? uz : -uz,
        nz = width === undefined ? -ux : ux
      if (width === undefined && !support(gx + nx * 0.08, gz + nz * 0.08)) {
        nx = -nx
        nz = -nz
      }
      const half =
          width === undefined ? 0.45 : Math.max(0.22, width / 2 + 0.06),
        local = ([x, z]) => {
          const dx = x - gx,
            dz = z - gz
          return [dx * nx + dz * nz, dx * ux + dz * uz]
        }
      for (let index = 0; index < frame.p.length; index++) {
        const a = local(frame.p[index]),
          b = local(frame.p[(index + 1) % frame.p.length])
        let enter = 0,
          leave = 1
        for (const [start, end, min, max] of [
          [a[0], b[0], -0.06, 0.8],
          [a[1], b[1], -half, half],
        ]) {
          const delta = end - start
          if (Math.abs(delta) < 1e-9) {
            if (start < min || start > max) {
              enter = 2
              break
            }
            continue
          }
          const t0 = (min - start) / delta,
            t1 = (max - start) / delta
          enter = Math.max(enter, Math.min(t0, t1))
          leave = Math.min(leave, Math.max(t0, t1))
        }
        if (enter <= leave) return true
      }
      for (const [depth, side] of [
        [-0.06, -half],
        [-0.06, half],
        [0.8, -half],
        [0.8, half],
      ]) {
        const x = gx + nx * depth + ux * side,
          z = gz + nz * depth + uz * side
        if (inside(frame, x, z)) return true
      }
    }
    return false
  }
  const sharedFloor = (x, z) =>
    joint.length > 0 &&
    (extension(x, z) || baseGrid.at(x, z).some((b) => inside(b, x, z))) &&
    supportedBy(jointGrid, x, z)
  // A shallow kerb separates the tiled finish from asphalt at the L1 datum.
  const finishHeight = floorFinishHeight(level)
  for (const [outline, ...holes] of slabs[level]) {
    s.plate(outline, -0.104, 0.024, white, 0x8badba, holes, true)
    s.plate(outline, -0.08, 0.08 + finishHeight, 0xf7f1df, white, holes)
  }
  // The map gives no use or access rules for these outlines.
  for (const [outer, ...holes] of outlines[level][1])
    s.floorFillPolygon([outer, ...holes], 0xd7d3e0)
  for (const [outer, ...holes] of outlines[level][0])
    for (const ring of [outer, ...holes]) s.floorLine(ring, 0x9896a4)
  if (valley) {
    overlooks(k, signs)
    for (const sign of [-1, 1]) {
      const u = sign > 0 ? 2.26 : -12.04
      k.box(0x6fabbc, u, 0.115, -60.71, 3.74, 0.226, 0.041)
      k.box(white, u, 0.241, -60.71, 3.76, 0.032, 0.052)
      for (let j = -3; j <= 3; j++)
        k.box(white, u + j * 0.53, 0.115, -60.71, 0.028, 0.236, 0.042)
    }
  }
  // Trace the finished slab, including stair wells, infill and extensions.
  // Original hole outlines can end well away from a newly cut edge.
  const underground = level.includes('.b'),
    parkingAreas = areas.filter((a) => a.kind === 'parking'),
    parkingDeck = (area) => {
      if (!parkingAreas.length) return false
      let hit = 0,
        total = 0
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 10; j++) {
          const x = area.l + ((i + 0.5) * (area.r - area.l)) / 10,
            z = area.t + ((j + 0.5) * (area.b - area.t)) / 10
          if (!inside(area, x, z)) continue
          total++
          if (parkingAreas.some((q) => inside(q, x, z))) hit++
        }
      return total > 0 && hit / total > 0.6
    }
  // The T1 drop-off road leaves the pedestrian refuge as a separate base
  // slab between the two carriageways. It is street pavement, not a room.
  const streetRefuge = (area) =>
    level === 't1.l2' &&
    area.t >= -71.1 &&
    area.b <= -68.4 &&
    area.l >= -16 &&
    area.r <= 7
  const edges = faces.flatMap((rings) =>
    rings.map((a, i) => {
      const kind = i ? 'void' : 'base'
      return {
        ...a,
        kind,
        wallStyle:
          kind === 'base'
            ? underground
              ? 'solid'
              : parkingDeck(a)
                ? 'balcony'
                : streetRefuge(a)
                  ? 'open'
                  : 'glass'
            : undefined,
        shaftEdge: shafts.length
          ? (x, z) =>
              inShaft(x + 0.002, z) ||
              inShaft(x - 0.002, z) ||
              inShaft(x, z + 0.002) ||
              inShaft(x, z - 0.002)
          : null,
        gates: thresholds,
        pavement,
        adjoining,
      }
    }),
  )
  const trees = []
  for (let area of [
    ...edges,
    ...areas.filter((a) => !['void', 'base'].includes(a.kind)),
  ]) {
    if (
      drive(area) ||
      (area.kind === 'wall' &&
        (access(area.x, area.z) ||
          (level === 't1.b2' && onDrive('B2', area.x, area.z))))
    )
      continue
    if (['garden', 'wc', 'gate'].includes(area.kind)) continue
    if (level === 't3.l2' && area.kind === 'wall' && onLink(area.x, area.z))
      continue
    if (area.kind === 'belt' || openLot(area)) continue
    if (
      area.kind === 'wall' &&
      level === 't1.b1' &&
      pavement(area.x, area.z, true)
    )
      continue
    area.checkpoints = checkpoints
    if (area.kind === 'security' || area.kind === 'immigration')
      area.seatBlocked = seatBlocked
    if (
      index === 4 &&
      area.kind === 'water' &&
      Math.hypot(area.x - vortexRim.x, area.z - vortexRim.z) < 1.54
    )
      continue
    if (valley && !['base', 'void'].includes(area.kind) && area.z < -60.74)
      continue
    if (!area.shaft && (area.kind === 'base' || area.kind === 'void'))
      area.landings = railOpenings.filter(
        (p) =>
          p.x > area.l - 1 &&
          p.x < area.r + 1 &&
          p.z > area.t - 1 &&
          p.z < area.b + 1,
      )
    area.crossing = (x, z) =>
      (slide &&
        Math.abs(z - slide.z + 0.025) < 0.015 &&
        Math.abs(x - slide.x) < 0.18) ||
      ranks.some(
        (q) => Math.abs(q.x - x) < 0.24 && Math.abs(z + 67.9) < 0.12,
      ) ||
      crossing(x, z) ||
      walks.some(({ p }) => Math.hypot(p.x - x, p.z - z) < 0.4)
    area.street = street
    area.hotelDoor = level === 't3.l2'
    area.railOpening = valley
    area.stationLevel = index < 3 && level.endsWith('.l2')
    const shop =
      ['food', 'retail'].includes(area.kind) &&
      shops.find((p) => inside(area, p.x, p.z))
    if (shop) {
      const side = transit(level, shop.x, shop.z)
      area.transit = side
      area.sameSide = (x, z) => transit(level, x, z) === side && !boundary(x, z)
      // Reject shopfronts facing a lift, escalator, transfer trigger or another unit.
      function obstruction(x, z, interior) {
        if (!area.sameSide(x, z) || markedRooms.some((q) => inside(q, x, z)))
          return true
        if (valley && z < -60.69) return true
        if (
          interior
            ? blockGrid.at(x, z).some((b) => b !== area && inside(b, x, z))
            : blocked(x, z)
        )
          return true
        return (
          inLanding(x, z) ||
          forbidden.some(
            (p) =>
              Math.hypot(p.x - x, p.z - z) <
              (p.kind === 'fun'
                ? 1.15
                : orchisLift(p)
                  ? 0.23
                  : p.kind === 'lift'
                    ? 0.45
                    : p.kind === 'gate'
                      ? 0.32
                      : 0.8),
          )
        )
      }
      area.heritage =
        level === 't4.l2' &&
        Math.abs(area.b - 168.31) < 0.02 &&
        area.l >= 28.09 &&
        area.r <= 32.18
      boutique(k, s, area, shop.title, inside, obstruction, signs.sign)
    } else furnish(k, s, area, accent, anim, rows)
  }
  const bays = floors[level].bays ?? []
  if (!floors[level].bays)
    for (const lot of areas.filter(
      (a) => a.kind === 'parking' && !openLot(a),
    )) {
      for (let x = lot.l + 0.38; x < lot.r - 0.26; x += 1.72)
        for (let z = lot.t + 0.22; z < lot.b - 0.14; z += 0.288)
          for (const u of [x, x + 1.12]) {
            if (
              [-1, 1].every((i) =>
                [-1, 1].every((j) => inside(lot, u + i * 0.276, z + j * 0.13)),
              )
            )
              bays.push([u, z, u === x ? pi / 2 : -pi / 2, 0.288])
          }
    }
  const parked = bays.length
    ? parking(
        k,
        bays,
        points,
        (x, z) =>
          blocked(x, z) ||
          street(x, z) ||
          (level.includes('.b') && onDrive(levelName(level), x, z)),
      )
    : null
  const slides = index === 2 && playArea(k, level, resources)
  const boutiques = areas.filter((a) => ['food', 'retail'].includes(a.kind))
  const boutiqueGrid = spatialGrid(4)
  for (const b of boutiques) boutiqueGrid.add(b, b.l, b.t, b.r, b.b)
  const publicFloor = (x, z) =>
    !boutiqueGrid.at(x, z).some((a) => inside(a, x, z))
  const stores = areas.filter((a) => a.door)
  const storeGrid = spatialGrid(4),
    doorGrid = spatialGrid(1)
  for (const b of stores) {
    storeGrid.add(b, b.l, b.t, b.r, b.b)
    doorGrid.around(b, b.door.x, b.door.z, 0.44)
  }

  const nearStore = (x, z) =>
    doorGrid
      .at(x, z)
      .some(
        ({ door }) =>
          Math.abs(x - door.x) < 0.44 && Math.abs(z - door.z) < 0.44,
      )
  for (const area of areas.filter((a) => a.kind === 'garden')) {
    if (valley && area.z < -60.74) continue
    area.underSkytrain = level === 'jewel.l2'
    area.trees = trees
    area.reserved = (x, z) =>
      seatBlocked(x, z) ||
      nearStore(x, z) ||
      pavement(x, z) ||
      crossing(x, z) ||
      points.some((p) => p.kind === 'wc' && Math.hypot(x - p.x, z - p.z) < 0.9)
    furnish(k, s, area, accent, anim, rows)
  }
  const waterfall = index === 4 && rainVortex(k, anim, resources, level)
  const bed = new Kit()
  for (let a of points) {
    let { x, z, kind } = a
    if (kind === 'fun' && /butterfly garden/i.test(a.title)) {
      landmark(bed, a, anim, level, resources)
    } else if (kind === 'fun' && a.title !== 'Forest Valley')
      landmark(k, a, anim, level, resources)
    if (transfers.some((t) => (t.sign ?? t.p) === a && !t.slide)) {
      if (a.title.startsWith('Skytrain')) continue
      if (!baseGrid.at(x, z).some((b) => inside(b, x, z))) {
        k.box(white, x, -0.085, z, 1.18, 0.16, 1.54)
      }

      if (
        (level.endsWith('.l3') || level === 't3.l2') &&
        /Entrance to Jewel|Bridge to T/.test(a.title)
      ) {
        if (index !== 4) continue
        const yaw = x > 0 ? 0.97 : -0.99
        k.box(dark, x, 0.545, z, 0.65, 0.135, 0.052, yaw)
        for (const side of [-1, 1]) {
          k.cyl(
            0x527584,
            x + side * 0.31 * cos(yaw),
            0.25,
            z - side * 0.31 * sin(yaw),
            0.024,
            0.5,
          )
          signs.sign(
            side > 0 ? (x > 0 ? 'Bridge to T2' : 'Bridge to T3') : 'Jewel',
            dark,
            x + side * 0.028 * sin(yaw),
            0.545,
            z + side * 0.028 * cos(yaw),
            yaw + (side > 0 ? 0 : pi),
            0.56,
          )
        }
        continue
      }
      if (level === 'jewel.l2' && a.title === 'Crosswalk to T1') continue
      if (level === 't1.l2' && a.title === 'Entrance to Jewel') {
        // One double-sided sign on the pavement, clear of both car lanes.
        const kerb = -68.86
        k.box(dark, x, 0.518, kerb, 0.91, 0.143, 0.067)
        for (const side of [-1, 1]) {
          signs.sign(
            side === 1 ? 'Terminal 1' : 'Jewel',
            dark,
            x,
            0.518,
            kerb + side * 0.035,
            side === 1 ? 0 : pi,
            0.7,
          )
          k.cyl(dark, x + side * 0.427, 0.24, kerb, 0.032, 0.48)
        }
        continue
      }
      k.box(dark, x, 0.52, z, 0.84, 0.25, 0.13)
      for (let side of [-1, 1])
        k.cyl(dark, x + side * 0.34, 0.21, z, 0.04, 0.42)
      k.box(0xffca53, x, 0.52, z, 0.6, 0.094, 0.14)
    } else if (kind === 'row' || kind === 'baggage') {
      boards.cyl(0x748794, x, 0.39, z, 0.041, 0.78)
      const label = a.title.split(' ').at(-1)
      const theta = index === 0 ? 0 : pi / 2
      const name =
        kind === 'baggage' ? 'BELT ' : theta === 0 ? 'ROW ' : 'CHECK-IN '
      boards.box(dark, x, 0.784, z, 0.62, 0.198, 0.129, theta)
      boards.box(accent, x, 0.89, z, 0.626, 0.044, 0.136, theta)
      for (const side of [-1, 1]) {
        lettering.sign(
          /^\d+$/.test(label) ? name + label : a.title,
          dark,
          x + 0.066 * sin(theta) * side,
          0.797,
          z + 0.066 * cos(theta) * side,
          theta + (side < 0 ? pi : 0),
          0.489,
        )
        boards.box(
          0x7be7ce,
          x + 0.069 * sin(theta) * side,
          0.719,
          z + 0.069 * cos(theta) * side,
          0.34,
          0.019,
          0.018,
          theta,
        )
      }
    } else if (kind === 'gate') {
      k.box(dark, x, 0.16, z, 0.43, 0.32, 0.27)
      k.box(gold, x, 0.36, z, 0.44, 0.086, 0.28)
      k.cyl(0x677b87, x, 0.528, z, 0.032, 0.32)
      k.box(dark, x, 0.633, z, 0.48, 0.275, 0.08)
      for (let side of [-1, 1]) {
        signs.sign(
          a.title,
          dark,
          x,
          0.682,
          z + side * 0.043,
          side > 0 ? 0 : pi,
          0.36,
        )
        for (let j = 0; j < 3; j++) {
          k.box(
            j ? 0x8cb9cc : 0x3af6af,
            x - 0.077,
            0.607 - 0.026 * j,
            z + 0.043 * side,
            0.217,
            0.012,
            0.012,
          )
          k.box(
            j ? 0xffd13b : white,
            x + 0.128,
            0.607 - 0.026 * j,
            z + 0.043 * side,
            0.106,
            0.012,
            0.012,
          )
        }
      }
      k.box(white, x, 0.213, z, 0.364, 0.034, 0.295)
      k.box(glass, x - 0.103, 0.429, z, 0.118, 0.102, 0.053)
    } else if (kind === 'lift') {
      const lobby = orchisLift(a)
      const car = new Kit()
      const width = lobby ? 0.38 : 0.46
      const depth = lobby ? 0.31 : 0.47
      car.box(0x59839e, 0, 0.29, 0, width, 0.56, depth)
      for (const side of lobby ? [1] : [-1, 1]) {
        for (const door of [-1, 1])
          car.box(
            0xa7c9d7,
            door * 0.09,
            0.245,
            side * (depth / 2 + 0.003),
            0.17,
            0.48,
            0.018,
          )
        car.box(dark, 0, 0.524, side * (depth / 2 + 0.003), 0.18, 0.068, 0.018)
        car.box(
          liftStops.has(a) ? 0x73ffdf : 0x8c9eab,
          0,
          0.524,
          side * (depth / 2 + 0.016),
          0.076,
          0.03,
          0.012,
        )
      }
      car.box(white, 0, 0.59, 0, width + 0.04, 0.05, depth + 0.04)
      k.merge(car, x, 0, z, lobby ? (x < orchisAisle ? pi / 2 : -pi / 2) : 0)
    }
  }

  // An escalator symbol can be centred on a void in the map. In that case
  // connect the steps to the nearest walkable edge with a small landing.
  const pads = links.map((link) => {
    const [x, z, yaw, d, w] = stairPlan(link)
    return (a, b) => {
      const t =
        ((a - x) * sin(yaw) + (b - z) * cos(yaw) - (link.up ? 0 : d)) *
        (link.up ? -1 : 1)
      return (
        t > 0.052 &&
        t < 0.333 &&
        Math.abs((a - x) * cos(yaw) - (b - z) * sin(yaw)) < 0.26 * w
      )
    }
  })
  const mechanisms = []
  const wells = links
    .filter((r) => !r.up)
    .map((r) => {
      const [x, z, yaw, d, w] = stairPlan(r)
      return (a, b) => {
        const t = (a - x) * sin(yaw) + (b - z) * cos(yaw)
        return (
          t > -0.158 &&
          t < d - 0.08 &&
          Math.abs((a - x) * cos(yaw) - (b - z) * sin(yaw)) < 0.267 * w
        )
      }
    })
  const reservedBase = (x, z) =>
    inLanding(x, z) ||
    nearStore(x, z) ||
    pavement(x, z) ||
    crossing(x, z) ||
    belts.some(({ center, axis, width, length }) => {
      const u = x - center.x,
        v = z - center.z
      return (
        Math.abs(u * axis.z - v * axis.x) < width / 2 + 0.06 &&
        Math.abs(u * axis.x + v * axis.z) < length / 2 + 0.17
      )
    })
  const thresholdCut = (x, z) =>
    thresholds.some(([a, b]) => Math.hypot(a - x, b - z) < 0.33)
  const reservedPath = (x, z) =>
    reservedBase(x, z) || thresholdCut(x, z) || gateApproach(x, z)
  const exteriorWall = (x, z) => {
    if (!nearBaseEdge(x, z, 0.04)) return false
    return [
      [0.06, 0],
      [-0.06, 0],
      [0, 0.06],
      [0, -0.06],
    ].some(([dx, dz]) => !bases.some((base) => inside(base, x + dx, z + dz)))
  }
  const farScreeningOpen = new WeakMap()
  const opensFarSide = (room, x, z) => {
    let segments = farScreeningOpen.get(room)
    if (segments === undefined) {
      segments = []
      if (
        room?.kind === 'gate' &&
        !room.open &&
        Array.isArray(room.scanners) &&
        !room.scanners.length
      ) {
        const roots = thresholds
          .filter((_, index) => thresholdOwners[index] === room)
          .map(([rx, rz]) => [rx, rz])
        if (roots.length) {
          const points = room.p
          let far = -1,
            index = -1
          for (let i = 0; i < points.length; i++) {
            const [vx, vz] = points[i],
              d = Math.min(
                ...roots.map(([rx, rz]) => Math.hypot(vx - rx, vz - rz)),
              )
            if (d > far) {
              far = d
              index = i
            }
          }
          if (index >= 0) {
            const n = points.length
            segments = [
              [
                points[(index - 1 + n) % n][0],
                points[(index - 1 + n) % n][1],
                points[index][0],
                points[index][1],
              ],
              [
                points[index][0],
                points[index][1],
                points[(index + 1) % n][0],
                points[(index + 1) % n][1],
              ],
            ]
          }
        }
      }
      farScreeningOpen.set(room, segments)
    }
    return segments.some(
      ([ax, az, bx, bz]) =>
        pointToEdges(x, z, [
          [ax, az],
          [bx, bz],
        ]) < 0.02,
    )
  }
  const gateWallOpen = (x, z, room) => {
    if (room?.open || exteriorWall(x, z)) return true
    if (opensFarSide(room, x, z)) return true
    const owned = Array.isArray(room?.scanners)
      ? room.scanners
      : room?.scannerZone
        ? [room.scannerZone]
        : room?.scanner
          ? [room.scanner]
          : []
    if (
      owned.some(
        (zone) => inside(zone, x, z) || pointToEdges(x, z, zone.p) < 0.07,
      )
    )
      return true
    return (
      inLanding(x, z) ||
      nearStore(x, z) ||
      nearLift(x, z) ||
      belts.some(({ center, axis, width, length }) => {
        const u = x - center.x,
          v = z - center.z
        return (
          Math.abs(u * axis.z - v * axis.x) < width / 2 + 0.06 &&
          Math.abs(u * axis.x + v * axis.z) < length / 2 + 0.17
        )
      })
    )
  }
  let lounge,
    rooms = [],
    bathrooms = []
  const sharedWalls = []
  const fixtures = []
  const columns = []
  if (level === 't1.l1') {
    // The ceiling of the arrivals hall carries both departure lanes.
    for (let x = -15.5; x <= 6.25; x += 2.65) {
      for (const dz of [0, 0.29, -0.29, 0.53, -0.53]) {
        const z = -70.58 + dz
        if (
          !support(x, z) ||
          !clear(x, z) ||
          reservedPath(x, z) ||
          points.some((q) => Math.hypot(x - q.x, z - q.z) < 0.37)
        )
          continue
        columns.push({ x, z })
        k.cyl(0xe1e6dd, x, 0.26, z, 0.165, 0.51)
        k.cyl(0xa9c3c6, x, 0.04, z, 0.186, 0.07)
        k.cyl(0x8aaab2, x, 0.448, z, 0.169, 0.039)
        k.cyl(white, x, 0.491, z, 0.282, 0.054)
        break
      }
    }
  }
  if (index < 3 && level.endsWith('.l2'))
    lounge = lounges(
      k,
      s.glass,
      signs,
      [...partitions, ...areas.filter((a) => a.kind === 'security')],
      inside,
      support,
      clear,
      reservedBase,
      fitRooms
        ? []
        : roomPlans[level]
            .filter((q) => q.glass)
            .map((q) => {
              const edge = roomEdges(q.p, (x, z) => inside(q, x, z))[q.edge]
              return { at: (t) => edge.at(q.u + t), yaw: edge.yaw }
            }),
      gatePanelCut,
      (ax, az, bx, bz, room) =>
        clipSegment(
          ax,
          az,
          bx,
          bz,
          gateOpeningsByRoom.get(room) ?? gateOpenings,
        ),
      thresholds.map(([x, z]) => [x, z]),
      roomPlans[level].filter((q) => q.p).map((q) => q.p),
      gateWallOpen,
    )
  if (lounge?.doors.length) {
    // Keep the passage from every bridge door to its screening entry open.
    for (const [gx, gz, ux, uz] of thresholds) {
      const nx = -uz,
        nz = ux,
        start = [gx + nx * 0.16, gz + nz * 0.16]
      let door = null,
        best = Infinity
      for (const d of lounge.doors) {
        if (!inside(d.room, start[0], start[1])) continue
        const distance = Math.hypot(d.x - gx, d.z - gz)
        if (distance < best) {
          best = distance
          door = d
        }
      }
      if (!door)
        for (const d of lounge.doors) {
          const distance = Math.hypot(d.x - gx, d.z - gz)
          if (distance < best) {
            best = distance
            door = d
          }
        }
      if (door) gatePaths.push([gx, gz, door.x, door.z])
    }
  }
  let selected = roomPlans[level]
  if (!fitRooms) {
    // Drop fitted rooms that overlap a gate lane. The floor label can fall
    // back to a smaller room clear of the doorway.
    selected = selected.filter((q) => {
      if (!q.p) return true
      return !gateHit({ p: q.p, ...bounds(q.p) })
    })
  }
  if (fitRooms) {
    const empty = crowdSpace(0.06, 0.31, [k, s.glass, boards, bed], true)
    const free = (x, z) =>
      support(x, z) &&
      !inLanding(x, z) &&
      !stores.some(({ door: d }) => {
        const a = x - d.x,
          b = z - d.z,
          c = cos(d.a),
          s = sin(d.a)
        return (
          Math.abs(a * c - b * s) < 0.1 && Math.abs(a * s + b * c - 0.13) < 0.17
        )
      }) &&
      !approach(x, z) &&
      !lounge?.blocked(x, z, 0.028) &&
      empty(x, z, 0.022) &&
      !lounge?.doors.some((q) => Math.hypot(q.x - x, q.z - z) < 0.33) &&
      (clear(x, z) || areas.some((a) => a.kind === 'wc' && inside(a, x, z)))
    selected = fitRooms(
      bounds,
      free,
      (x, z) => publicFloor(x, z) && free(x, z) && !reservedPath(x, z),
      (x, z) => empty(x, z, 0.043) && clear(x, z),
      lounge?.panels ?? [],
    )
  }
  bathrooms = fittedRooms(
    k,
    s,
    selected.filter((q) => q.p).map((q) => ({ ...q, ...bounds(q.p) })),
    points,
    inside,
  )
  const remaining = points.filter(
    (p) => !bathrooms.some((r) => r.pins.includes(p)),
  )
  const entrySpace = crowdSpace(0.06, 0.26, [k, s.glass, boards, bed], true)
  rooms = restrooms(
    k,
    remaining,
    (x, z) => publicFloor(x, z) && entrySpace(x, z, 0.05) && clear(x, z),
    (x, z) =>
      support(x, z) &&
      !approach(x, z) &&
      !bathrooms.some(
        (q) => q.contains(x, z) || Math.hypot(q.x - x, q.z - z) < 0.35,
      ) &&
      !reservedPath(x, z) &&
      !lounge?.blocked(x, z, 0.127) &&
      !lounge?.doors.some((q) => Math.hypot(x - q.x, z - q.z) < 0.36) &&
      (clear(x, z) || areas.some((a) => a.kind === 'wc' && inside(a, x, z))) &&
      !points.some(
        (p) =>
          ['gate', 'lift', 'security'].includes(p.kind) &&
          Math.hypot(x - p.x, z - p.z) < 0.394,
      ),
  )
  for (const { p, labels } of selected) {
    if (p) continue
    const group = remaining.filter((q) =>
      labels.some(([x, z]) => x === q.x && z === q.z),
    )
    const room = rooms.find((r) => r.pins.some((pin) => group.includes(pin)))
    if (!room) continue
    for (const pin of group) {
      if (rooms.some((r) => r.pins.includes(pin))) continue
      if (transit(level, pin.x, pin.z) === transit(level, room.x, room.z))
        room.pins.push(pin)
    }
  }
  const scanners = areas.filter((a) => a.kind === 'security')
  for (const area of gateRooms) {
    area.seatBlocked = (x, z) =>
      seatBlocked(x, z) ||
      scanners.some(
        (s) =>
          x > s.l - 0.3 && x < s.r + 0.3 && z > s.t - 0.17 && z < s.b + 0.17,
      ) ||
      lounge?.blocked(x, z, 0.285) ||
      lounge?.doors.some((q) => Math.hypot(q.x - x, q.z - z) < 0.55) ||
      bathrooms.some(
        (q) => q.contains(x, z) || Math.hypot(q.x - x, q.z - z) < 0.55,
      ) ||
      rooms.some((q) => Math.hypot(q.x - x, q.z - z) < 0.76)
    furnish(k, s, area, accent, anim, rows)
  }
  // The public glass wall is not an exit from passport control. Both
  // banks lead east, then turn in opposite directions toward reclaim.

  if (level === 't3.l1') {
    const arrow = (x, z, dx, dz) => {
      for (const side of [-1, 1])
        k.stroke(
          0x108473,
          V(
            x - 0.064 * dx + 0.06 * side * dz,
            0.034,
            z - 0.064 * dz - 0.06 * side * dx,
          ),
          V(x + 0.05 * dx, 0.034, z + 0.05 * dz),
          0.027,
        )
    }
    for (const direction of [1, -1]) {
      const readers = checkpoints
        .filter((q) => q.passport && q.z * direction < 0)
        .sort((a, b) => a.z - b.z)
      const { x, z: first } = readers[0],
        last = readers.at(-1).z
      arrivalsBanks.push({ x, first, last })
      for (let i = 1; i < readers.length; i++)
        arrow(x, (readers[i - 1].z + readers[i].z) / 2, 1, 0)
      const middle = (first + last) / 2
      for (const z of [first, last]) k.box(dark, x, 0.34, z, 0.04, 0.32, 0.04)
      k.box(dark, x, 0.5, middle, 0.067, 0.14, last - first + 0.09)
      signs.sign(
        'ARRIVAL IMMIGRATION',
        dark,
        x - 0.035,
        0.5,
        middle,
        -pi / 2,
        1.5,
      )
      const aisle = direction > 0 ? -19.5 : -20
      const reclaim = direction > 0 ? -17.4 : 7
      for (let z = middle; direction * (reclaim - z) > 0; z += direction * 0.58)
        if (clear(aisle, z)) arrow(aisle, z, 0, direction)
      signs.sign(
        direction > 0 ? '‹  BAGGAGE CLAIM' : 'BAGGAGE CLAIM  ›',
        dark,
        x + 0.035,
        0.5,
        middle,
        pi / 2,
        1.48,
      )
    }
  }
  signs.finish()
  if (level === 't3.l2') slopeParts(s.glass)
  const candidates = remaining.filter((p) => {
    if (rooms.some((r) => r.pins.includes(p))) return false
    if (['food', 'retail', 'lounge'].includes(p.kind))
      return !areas.some(
        (a) =>
          ['food', 'retail', 'lounge'].includes(a.kind) && inside(a, p.x, p.z),
      )
    if (p.kind === 'wc' || /Accessible|Baby care/i.test(p.title))
      return !rooms.some(
        (q) =>
          distance(q, p) < 0.55 &&
          transit(level, p.x, p.z) === transit(level, q.x, q.z),
      )
    return true
  })
  amenities(
    k,
    candidates,
    (x, z) =>
      !reservedPath(x, z) &&
      !approach(x, z) &&
      !bathrooms.some((q) => Math.hypot(q.x - x, q.z - z) < 0.35) &&
      !rooms.some((q) => Math.hypot(x - q.x, z - q.z) < 0.8 * q.scale) &&
      !storeGrid.at(x, z).some((a) => inside(a, x, z)) &&
      !lounge?.doors.some((q) => Math.hypot(q.x - x, q.z - z) < 0.36) &&
      clear(x, z),
    crowdSpace(0.4, 0.4, [k, s.glass, boards, bed]),
    fixtures,
    support,
    crowdSpace(0.06, 0.26, [k, s.glass, boards, bed], true),
    (x, z) => publicFloor(x, z) && clear(x, z),
  )
  // Check both faces after placement. Keep the full approach to each door.
  const entries = [...rooms, ...bathrooms, ...(lounge?.doors ?? [])]
  for (const [kind, p] of wallPlans[level] ?? []) {
    const obstructs = ([a, b], i) => {
      const [u, v] = p.at(i - 1)
      const steps = Math.ceil(Math.hypot(u - a, v - b) / 0.03)
      for (let j = 0; j < steps; j++) {
        const x = a + ((u - a) * j) / steps,
          z = b + ((v - b) * j) / steps
        if (
          reservedPath(x, z) ||
          boundary(x, z, 0.015) ||
          approach(x, z) ||
          entries.some((q) => Math.hypot(q.x - x, q.z - z) < 0.36) ||
          fixtures.some(
            (f) =>
              Math.abs(x - f.x) < f.rx + 0.04 &&
              Math.abs(z - f.z) < f.rz + 0.04,
          )
        )
          return true
      }
      return false
    }
    if (p.some(obstructs)) continue
    sharedWalls.push({ p, ...bounds(p) })
    if (kind === 'room') s.plate(p, 0.01, 0.335, 0xe1f3f1, 0x438997)
    else s.plate(p, 0.01, 0.34, 0xe1eaf3, 0x45647c)
  }
  const anchors = new Map(fixtures.map((f) => [f.p, f]))
  for (const room of [...rooms, ...bathrooms])
    for (const p of room.pins) anchors.set(p, room)
  // A nearby accessible toilet or baby care label can share a vestibule.
  const service = (p) =>
    p.kind === 'wc' || /Accessible|Baby care/i.test(p.title)
  const entrances = [...anchors]
    .filter(([p]) => service(p))
    .map(([, room]) => room)
  for (const p of points) {
    if (!service(p) || anchors.has(p)) continue
    let best = 0.55
    for (const room of entrances) {
      const d = distance(p, room)
      if (
        d < best &&
        transit(level, p.x, p.z) === transit(level, room.x, room.z)
      ) {
        best = d
        anchors.set(p, room)
      }
    }
  }
  const space = crowdSpace(0.12, 0.29, [k, s.glass, boards, bed])
  const garden = bed.parts.size ? bed.finish() : undefined
  if (garden) {
    garden.name = 'Butterfly Garden'
    garden.userData.dynamic = true
    k.group.add(garden)
  }
  lettering.finish()
  const overhead = boards.finish()
  overhead.userData.dynamic = true
  if (overhead.children.length) k.group.add(overhead)
  const guards = s.glass.finish(false)
  guards.name = 'Balustrades and glazing'
  if (guards.children.length) {
    const glass = new T.MeshStandardMaterial({
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      roughness: 0.34,
    })
    for (const part of guards.children) part.material = glass
    resources.push(glass)
  }
  k.group.add(guards)
  const crowd = new Kit()
  const people = crowds(
    crowd,
    points,
    (x, z) => !inLanding(x, z) && clear(x, z),
    anim,
    level,
    boundary,
    blocks,
    space,
  )
  if (level === 't3.l2') slopeParts(crowd)
  crowd.group.name = 'Travellers'
  crowd.group.userData.dynamic = true
  k.group.add(crowd.finish())
  // The open portion of a checkpoint must lie between adjacent readers.
  const passport = checkpoints.filter((p) => p.passport)
  function lane(x, z) {
    const alongX = index === 0
    let left = false,
      right = false
    for (const p of passport) {
      const offset = alongX ? x - p.x : z - p.z
      if (
        Math.abs(alongX ? z - p.z : x - p.x) > 0.05 ||
        Math.abs(offset) > 0.46
      )
        continue
      if (offset < 0) left = true
      if (offset > 0) right = true
    }
    return left && right
  }
  // Only a short walking substep may change areas. Arrivals cannot be
  // entered backwards from the public meeting hall.
  function canStep(x, z, u, v) {
    if (!clear(u, v)) return false
    for (const bank of arrivalsBanks)
      if (x >= bank.x && u < bank.x && z > bank.first && z < bank.last)
        return false
    const from = transit(level, x, z)
    if (from === transit(level, u, v)) return true
    if (level.endsWith('.l1')) return from && arrivalExit(level, u, v)
    return !from && level.endsWith('.l2') && lane(u, v)
  }
  function canReach(p) {
    return p.level === level && sameArea(level, world(), p, boundary, 0.027)
  }
  const mesh = s.finish(level, index, extent, resources)
  const decals = mesh.userData.decals ?? []
  if (waterfall) waterfall.userData.dynamic = true
  if (level === 't3.l2') slopeLink(mesh, k, decals)
  k.group.add(mesh, ...decals)
  const group = new T.Group(),
    player = new T.Object3D()
  const origin = V(extent.x, 0, extent.z)
  k.group.position.copy(origin).negate()
  // Larger bins keep a floor to a small set of instanced draw calls.
  const finished = k.finish(true, 1024)
  mergeInstances(finished)
  const detailMeshes = finished.userData.detailMeshes ?? []
  group.add(finished, player)
  illuminateHall(group)
  if (waterfall) lightValley(group, waterfall, resources, mesh)
  const local = ({ x, z }) => V(x - origin.x, 0, z - origin.z)
  const world = () => player.position.clone().add(origin)
  function clear(x, z) {
    if (sharedWalls.some((a) => inside(a, x, z))) return false
    // At T4 a sidewalk overlaps the edge of an express escalator well.
    if (boundary(x, z) || inShaft(x, z)) return false
    if (bathrooms.some((q) => q.contains(x, z) && !q.entry(x, z))) return false
    if (
      fixtures.some(
        (f) =>
          Math.abs(f.x - x) < f.rx + 0.035 &&
          Math.abs(f.z - z) < f.rz + 0.035 &&
          !f.entry?.(x, z),
      )
    )
      return false
    if (index < 3 && level.endsWith('.l2') && trainOpening(x, z)) return false
    if (extension(x, z) && x < -15.04) return supportedBy(jointGrid, x, z)
    return (
      !columns.some((q) => Math.hypot(q.x - x, q.z - z) < 0.118) &&
      !lounge?.blocked(x, z) &&
      !rooms.some(
        (q) =>
          Math.abs(q.x - x) < q.rx &&
          Math.abs(q.z - z) < q.rz &&
          !q.entry(x, z),
      ) &&
      !trees.some(
        (p) => Math.abs(x - p.x) < 0.135 && Math.abs(z - p.z) < 0.135,
      ) &&
      !pavement.blocked(x, z) &&
      !(street(x, z) && !pavement(x, z) && !crossing(x, z) && !support(x, z)) &&
      !checkpoints.some(
        (g) =>
          Math.abs(x - g.x) < g.rx + 0.065 && Math.abs(z - g.z) < g.rz + 0.065,
      ) &&
      !busLane(x, z) &&
      !access(x, z) &&
      !wells.some((test) => test(x, z)) &&
      !(
        level === 'jewel.l1' &&
        waterfall.userData.blocked(x - vortexRim.x, z - vortexRim.z)
      ) &&
      !(valley && z < -60.69) &&
      !(
        index === 4 &&
        /l[2345]$/.test(level) &&
        Math.hypot(x - vortexRim.x, z - vortexRim.z) < 2.91
      ) &&
      // Use the same slab as the rendered mesh, including infill and
      // holes cut for flights that pass through without stopping.
      (pavement(x, z) ||
        crossing(x, z) ||
        support(x, z) ||
        sharedFloor(x, z)) &&
      !blockGrid
        .at(x, z)
        .some(
          (b) =>
            inside(b, x, z) &&
            !drive(b) &&
            !gateApproach(x, z) &&
            !(
              b.kind === 'wc' &&
              (rooms.some((q) => q.entry(x, z)) ||
                bathrooms.some((q) => q.entry(x, z)))
            ) &&
            !b.walkable?.(x, z) &&
            !(
              b.kind === 'void' &&
              (approach(x, z) || pavement(x, z) || crossing(x, z))
            ) &&
            !(b.kind === 'wall' && pavement.door(x, z)) &&
            !(
              b.kind === 'void' &&
              (apron(x, z) || pads.some((fn) => fn(x, z)))
            ),
        ) &&
      !parked?.(x, z) &&
      !(level === 't2.l1' && outsideCar(x, z)) &&
      !(
        level === 't3.b3' &&
        (Math.hypot(x + 14.23, z + 18.66) < 0.61 ||
          (Math.abs(x + 15.25) < 0.7 && Math.abs(z + 16.83) < 0.14))
      ) &&
      !mechanisms.some((b) => b.occupied(x, z, 0, group.position.y)) &&
      !obstacles.some(
        (p) =>
          Math.hypot(p.x - x, p.z - z) <
          (orchisLift(p)
            ? 0.226
            : p.kind === 'gate' || p.kind === 'lift'
              ? 0.298
              : p.kind === 'fun'
                ? 1.1
                : 0.34),
      )
    )
  }
  function landing(x, z, r = 1.6, aisle = false) {
    const side = transit(level, x, z)
    for (let i = 0; i <= r * 10; i++)
      for (let j = 0; j <= i * 6; j++) {
        let a = j * 2.4,
          u = x + i * 0.1 * cos(a),
          v = z + i * 0.1 * sin(a)
        if (transit(level, u, v) !== side || !clear(u, v)) continue
        if (aisle) {
          if (storeGrid.at(u, v).some((a) => inside(a, u, v))) continue
          // Prefer an exit in the open hall, with enough space to walk away.
          const lanes = [
            [0.16, 0],
            [-0.16, 0],
            [0, 0.16],
            [0, -0.16],
          ]
          if (lanes.filter(([du, dv]) => clear(u + du, v + dv)).length < 2)
            continue
        }
        return local({ x: u, z: v })
      }
  }
  function exit(x, z, r) {
    if (
      level === 't1.b1' &&
      points.some((p) => orchisLift(p) && p.x === x && p.z === z)
    ) {
      const lobby = { x: orchisAisle, z }
      if (clear(lobby.x, z)) return local(lobby)
    }
    return landing(x, z, r, true) ?? landing(x, z, r)
  }
  let cabin,
    saved,
    step = 0
  function board(enter) {
    if (enter) {
      if (!cabin) {
        cabin = cabinModel()
        group.add(cabin)
      }
      saved = player.position.clone()
      cabin.scale.setScalar(0.18)
      cabin.position.copy(saved).add(V(0, 0.65, -1.44))
      player.position.copy(saved).add(V(0, 0.65, 0))
    } else player.position.copy(saved)
    cabin.visible = enter
  }
  function move(v, dt, run = false) {
    let p = player.position
    if (cabin?.visible) {
      p.z = T.MathUtils.clamp(p.z + v.z * dt * 0.9, saved.z - 3, saved.z + 0.18)
      p.x = T.MathUtils.clamp(
        p.x + v.x * dt * 0.9,
        saved.x - 0.144,
        saved.x + 0.144,
      )
      if (v.lengthSq()) player.rotation.y = Math.atan2(v.x, v.z)
      return 'Aircraft cabin'
    }
    const pos = world()
    const riding = belts.find(({ axis, center, width, length }) => {
      const u = pos.x - center.x,
        w = pos.z - center.z
      return (
        Math.abs(u * axis.z - w * axis.x) < width / 2 &&
        Math.abs(u * axis.x + w * axis.z) < length / 2
      )
    })
    if (riding) {
      const distance = 0.062 * dt
      const n = Math.ceil(distance / 0.032)
      for (let i = 0; i < n; i++) {
        const next = pos.clone().addScaledVector(riding.axis, distance / n)
        if (!canStep(pos.x, pos.z, next.x, next.z)) break
        p.addScaledVector(riding.axis, distance / n)
        pos.copy(next)
      }
    }
    if (v.lengthSq()) {
      player.rotation.y = Math.atan2(v.x, v.z)
      const length = dt * (run ? 2.85 : 1.14)
      // Substeps prevent tunnelling through thin partition walls at a run.
      // Slide along edges even when a diagonal passage is narrower than one stride.
      const count = Math.ceil(length / 0.032)
      for (let i = 0; i < count; i++) {
        const { x, z } = world(),
          d = length / count
        const dx = v.x * d,
          dz = v.z * d
        let moved = false
        for (const a of [0, 0.42, -0.42, 0.88, -0.88, 1.29, -1.29]) {
          const u = dx * cos(a) - dz * sin(a),
            w = dx * sin(a) + dz * cos(a)
          if (!canStep(x, z, x + u, z + w)) continue
          p.x += u
          p.z += w
          moved = true
          break
        }
        if (!moved) break
        step += d * 13
      }
      p.y = 0.027 + 0.012 * Math.abs(sin(step))
    }
    const { x, z } = world()
    if (riding) {
      p.y = 0.074
      return 'Moving walkway'
    }
    const store = stores.find((area) => inside(area, x, z))
    return store?.title || (run ? 'Running' : 'WASD · Shift to run')
  }
  return {
    group,
    level,
    extent,
    bases,
    local,
    points,
    boundary,
    people,
    fixtures,
    anchors,
    crowd: crowd.group,
    canReach,
    stores,
    boutiques,
    player,
    links,
    transfers,
    lifts,
    gates,
    belts,
    busLane,
    offset,
    waterfall,
    detailMeshes,
    mesh,
    decals,
    slabFaces: s.slabFaces,
    slides,
    mechanisms,
    checkpoints,
    trees,
    edges,
    lounge,
    rooms,
    bathrooms,
    sharedWalls,
    garden,
    overhead,
    checkIns: rows,
    gateRooms,
    ranks,
    columns,
    support,
    landing,
    exit,
    contains(x, z) {
      return extension(x, z) || baseGrid.at(x, z).some((b) => inside(b, x, z))
    },
    clear,
    board,
    move,
    name:
      levelName(level) +
      ' · ' +
      (level.includes('.l2') && index < 4
        ? 'Departures'
        : level.endsWith('l1') && index < 4
          ? 'Arrivals'
          : index === 4 && level.endsWith('l5')
            ? 'Canopy Park'
            : index === 4
              ? 'Jewel'
              : sites[index].toUpperCase()),
    feature: points.find((p) => p.title === attractions[index]),
    get aboard() {
      return !!cabin?.visible
    },
    get atGate() {
      return gates.some((g) => distance(g, world()) < 1.23)
    },
    get rides() {
      return cabin?.visible
        ? []
        : [...transfers, ...links, ...lifts]
            .filter(
              (a) =>
                distance(a.p, world()) < (a.title ? 1.35 : 1.34) &&
                canReach(a.p),
            )
            .sort((a, b) => distance(a.p, world()) - distance(b.p, world()))
            .filter(
              (a, i, all) =>
                all.findIndex(
                  (b) => a.q.level === b.q.level && a.lift === b.lift,
                ) === i,
            )
    },
    spawn(v, r = 0.85) {
      let p = landing(v.x + origin.x, v.z + origin.z, r)
      if (!p) return false

      player.position.copy(p)
      player.visible = true
      return true
    },
    update(t, m) {
      for (let f of anim) f(t, m)
    },
    dispose() {
      resources.forEach((r) => r.dispose())
      group.traverse((o) => o.userData.dispose?.())
      mesh.geometry.dispose()
      mesh.material.dispose()
    },
  }
}
