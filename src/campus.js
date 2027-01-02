import { shadeLower } from './lighting.js'
import { stackPlan } from './headroom.js'
import { transit, sameArea } from './access.js'
import { passengerTrain, travelFraction, railRise } from './skytrain.js'
import { slidePoint, shortSlide } from './t3.js'
import {
  illuminateHall,
  illuminateTraffic,
  lit,
  T,
  V,
  Kit,
  pi,
  sin,
  cos,
  route,
  white,
  dark,
} from './kit.js'
import { escalator } from './escalator.js'
import { ways } from './roads.js'
import { airport, linkBands } from './airport.js'
import {
  levels,
  directory,
  interior,
  orchisLift,
  levelName,
  stairPairs,
  stairPlan,
} from './inside.js'
import { traveller } from './hotel.js'

import { heights, levelHeight } from './grade.js'
export const cuts = ['Roof', ...Object.keys(heights).reverse()]
export const height = (l) => levelHeight(l)
const ease = (u) => u * u * (3 - 2 * u)
const clamp = (u) => Math.min(1, Math.max(0, u))
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const hotelDoor = { x: -17.86, z: -30.67, index: 5, level: 'hotel.l2' }
const lobbyLift = { ...hotelDoor, x: -17.1, z: -33.94 }
const terraceLift = { ...lobbyLift, level: 'hotel.l3' }
function extraLinks(index, level) {
  const links = []
  const lobby = directory.find((p) => p.title === 'Crowne Plaza')
  const busStops = directory.filter((p) => p.title.startsWith('Bus to T'))
  const busBay = busStops.find((p) => p.index === 3)
  if (!lobby || !busBay) return links
  if (level === hotelDoor.level)
    links.push(
      { p: hotelDoor, q: lobby, title: 'Walk to T3' },
      { p: lobbyLift, q: terraceLift, title: 'Pool · L3' },
    )
  if (level === terraceLift.level)
    links.push({ p: terraceLift, q: lobbyLift, title: 'Lobby · L2' })
  if (level === lobby.level)
    links.push({ p: lobby, q: hotelDoor, title: 'Walk to hotel' })
  // Public shuttle stops. Do not connect airside stops to the public arrivals road.
  const stops = [
    busStops.find((p) => p.index === 0 && p.x > -1),
    busStops.find((p) => p.index === 1 && p.x < 5),
  ]
  for (let stop of stops) {
    if (stop.level === level)
      links.push({ p: stop, q: busBay, title: 'Bus to T4' })
    if (level === busBay.level)
      links.push({ p: busBay, q: stop, title: 'Bus to T' + (stop.index + 1) })
  }
  return links
}
// Find a short undirected route along the same road polylines as the cars.
// This is a miniature shuttle animation, without lane or turn restrictions.
const shuttleRoutes = new Map()
export function shuttlePath(p, q) {
  const key = p.index + '-' + q.index
  if (shuttleRoutes.has(key)) return shuttleRoutes.get(key)
  const nodes = new Map()
  function junction([x, z]) {
    let id = x + ',' + z
    if (!nodes.has(id)) nodes.set(id, { x, z, links: [], cost: Infinity })
    return nodes.get(id)
  }
  // Connect along the actual rounded centreline and grade, including
  // long ramps whose endpoints alone do not describe their elevation.
  for (const { path, l } of ways) {
    if (l < 0) continue
    const points = path.getSpacedPoints(Math.ceil(path.getLength() / 0.27))
    let prev
    for (const p of points) {
      const v = junction([+p.x.toFixed(5), +p.z.toFixed(5)])
      v.y = p.y + 0.015
      if (prev) {
        const d = distance(v, prev)
        v.links.push({ to: prev, d })
        prev.links.push({ to: v, d })
      }
      prev = v
    }
  }
  const nearest = (stop) =>
    [...nodes.values()]
      .filter((v) => Math.abs(v.y - height(stop.level)) < 0.04)
      .reduce((a, b) => (distance(a, stop) < distance(b, stop) ? a : b))
  const start = nearest(p),
    end = nearest(q)
  start.cost = 0
  const queue = new Set([start])
  while (queue.size) {
    const current = [...queue].reduce((a, b) => (a.cost < b.cost ? a : b))
    queue.delete(current)
    if (current === end) break
    for (const { to, d } of current.links) {
      if (current.cost + d >= to.cost) continue
      to.cost = current.cost + d
      to.parent = current
      queue.add(to)
    }
  }
  const points = []
  for (let a = end; a; a = a.parent) points.push([a.x, a.y, a.z])
  const path = route(points.reverse())
  path.arcLengthDivisions = Math.max(1200, points.length * 24)
  shuttleRoutes.set(key, path)
  return path
}
function shuttle() {
  const k = new Kit()
  k.box(white, 0, 0.22, 0, 0.44, 0.4, 1.34)
  k.box(lit(dark, 0xffd28c), 0, 0.29, 0, 0.46, 0.19, 1.36)
  k.box(0x16a895, 0, 0.13, 0, 0.47, 0.09, 1.37)
  for (let x of [-0.22, 0.22])
    for (let z of [-0.45, 0.45])
      k.cyl(dark, x, 0.09, z, 0.18, 0.06, 0.18, 0, pi / 2)
  const bus = k.finish(false)
  illuminateTraffic(bus)
  return bus
}
export function campus(fixtures, prepareRoads, prepareShaders) {
  const field = airport(fixtures, prepareRoads, prepareShaders),
    group = new T.Group(),
    cache = new Map()
  const bus = shuttle()
  const lower = []
  const banks = new Map(),
    visibleBanks = new Set()
  // Key the mechanism by its two mapped stops. Revisiting the same pair
  // from either end always refers to the exact same group and tread buffer.

  function bankFor(link) {
    const lower = link.up ? link.p : link.q,
      upper = link.up ? link.q : link.p
    if (!banks.has(lower)) banks.set(lower, new Map())
    const pairs = banks.get(lower)
    if (!pairs.has(upper)) {
      const [x, z, yaw, run, width] = stairPlan(link)
      const bank = escalator({
        origin: V(x, height(lower.level) + 0.039, z),
        yaw,
        run,
        width,
        rise: height(upper.level) - height(lower.level),
      })
      bank.group.name = 'Escalator ' + lower.level + ' to ' + upper.level
      bank.group.traverse((o) => o.layers.set(2))
      group.add(bank.group)
      pairs.set(upper, bank)
    }
    return pairs.get(upper)
  }
  // A cutaway car on the traveller layer keeps the interior visible even
  // where Jewel’s elevated tracks cross the shaft in the camera view.
  const car = new Kit()
  car.box(dark, 0, -0.024, 0, 0.49, 0.05, 0.48)
  car.box(0xb4dbe6, 0, 0, 0, 0.431, 0.013, 0.455)
  car.box(0x7399b6, 0, 0.207, -0.224, 0.49, 0.422, 0.035)
  car.box(white, 0, 0.405, -0.214, 0.49, 0.04, 0.056)
  for (const s of [-1, 1]) {
    car.box(white, s * 0.23, 0.205, -0.03, 0.027, 0.4, 0.395)
    car.box(dark, s * 0.217, 0.151, -0.03, 0.026, 0.036, 0.36)
  }
  car.box(0x79f7d8, 0.14, 0.26, -0.195, 0.088, 0.14, 0.025)
  const cabin = car.finish(false)
  cabin.traverse((o) => o.layers.set(1))
  cabin.visible = false
  group.add(cabin)
  const avatar = traveller(0xfc503e, true),
    circle = new Kit()
  circle.cyl(0xfc5c34, 0, 0.045, 0, 1.82, 0.09)
  circle.cyl(white, 0, 0.11, 0, 1.46, 0.06)
  const marker = circle.finish(false)
  avatar.add(marker)
  illuminateHall(avatar)
  illuminateHall(cabin)
  avatar.scale.setScalar(0.138)
  avatar.traverse((o) => o.layers.set(1))
  bus.visible = avatar.visible = false
  group.add(field.group, avatar, bus)
  let cut,
    decks = [],
    roofModels = [],
    roofTask = null,
    roofReady = false,
    active,
    ride,
    lift,
    revision = 0,
    lastDoor,
    chosenEntrance
  const lastUsed = new Map()
  let useTick = 0
  function load(i, level) {
    lastUsed.set(level, ++useTick)
    if (!cache.has(level)) {
      const m = interior(i, level)
      m.index = i
      m.level = level
      m.extra = extraLinks(i, level)
      if (level === hotelDoor.level) {
        m.group.position.set(m.extent.x, height(level), m.extent.z)
      } else if (i === 5) {
        m.group.position.set(-16.5, height(level), -37.5)
        m.group.scale.setScalar(0.18)
        m.group.rotation.y = pi / 2
        m.local = ({ x, z }) => V((-37.5 - z) / 0.18, 0, (x + 16.5) / 0.18)
        m.contains = (x, z) =>
          Math.abs(x + 16.5) < 2.96 && Math.abs(z + 37.5) < 4.4
      } else m.group.position.set(m.extent.x, height(level), m.extent.z)
      m.group.visible = false
      group.add(m.group)
      cache.set(level, m)
    }
    return cache.get(level)
  }
  let sliceVersion = 0,
    cacheKeep = Infinity,
    lowerJob = null,
    lowerComplete = true
  function setCacheLimit(keep) {
    cacheKeep = keep
  }
  // Floors carry local level names, not one global elevation. Pick the named
  // floor when it exists. Otherwise pick the highest floor below that label.
  function floorFor(list, label) {
    const rank = cuts.indexOf(label),
      found = list
        .map((level) => [level, cuts.indexOf(levelName(level))])
        .filter(([, r]) => r >= rank)
        .sort((a, b) => a[1] - b[1])
    return found[0]?.[0] ?? null
  }
  function deckPlan(label) {
    if (label === 'Roof') return []
    const plan = levels.map((list) => floorFor(list, label))
    const rank = cuts.indexOf(label)
    if (rank <= cuts.indexOf('L2'))
      plan.push(
        rank <= cuts.indexOf('L3') ? terraceLift.level : hotelDoor.level,
      )
    return plan
  }
  function applyShadowTo(model, buried) {
    if (!model) return
    model.group.traverse((o) => {
      if (!o.isMesh) return
      o.userData.shadow ??= o.castShadow
      o.castShadow = !buried && o.userData.shadow
    })
  }
  // Reuse the real Jewel levels inside the exterior shell in Roof view, plus
  // the real interior floors of the two walking links. Load them lazily when
  // the view zooms close to Jewel or either link.
  const roofLevels = [
    'jewel.l1',
    'jewel.l2',
    'jewel.l3',
    'jewel.l4',
    'jewel.l5',
  ]
  const roofLinkLevels = [
    { index: 1, level: 't2.l3', link: 0 },
    { index: 2, level: 't3.l2', link: 1 },
  ]
  // Clipped material copies hide interior geometry outside the Jewel shell
  // and outside the link corridors while Roof view is active. Floor cuts keep
  // the original materials.
  const roofSwaps = new Map()
  let roofClipId = 0,
    roofClipsActive = false
  function clipRoofMaterial(source, clip) {
    const clipped = source.clone(),
      base = source.onBeforeCompile,
      id = ++roofClipId
    if (source.glowStrength !== undefined)
      clipped.glowStrength = source.glowStrength
    const ellipse =
      'length((roofClipWorld.xz-vec2(-4.6,-60.6))/vec2(10.35,7.84))'
    let test
    if (clip === 'jewel') test = `if(${ellipse}>1.0)discard;`
    else {
      let corridor = 'bool inLink=false;\n'
      for (const seg of linkBands[clip.link]) {
        const s = (n) => n.toFixed(4)
        corridor += `{vec2 a=vec2(${s(seg.ax)},${s(seg.az)});vec2 b=vec2(${s(seg.bx)},${s(seg.bz)});vec2 pa=roofClipWorld.xz-a;vec2 ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);if(length(pa-ba*h)<mix(${s(seg.ra)},${s(seg.rb)},h)+0.06)inLink=true;}\n`
      }
      test = `${corridor}if(!(${ellipse}>=1.0&&inLink))discard;`
    }
    clipped.onBeforeCompile = (shader) => {
      if (base) base.call(clipped, shader)
      if (
        !shader.vertexShader.includes('#include <begin_vertex>') ||
        !shader.fragmentShader.includes('#include <clipping_planes_fragment>')
      )
        return
      shader.vertexShader =
        'varying vec3 roofClipWorld;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            roofClipWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
          #else
            roofClipWorld=(modelMatrix*vec4(transformed,1.)).xyz;
          #endif`,
        )
      shader.fragmentShader =
        'varying vec3 roofClipWorld;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          ${test}`,
        )
    }
    clipped.customProgramCacheKey = () => 'roofClip/' + id
    return clipped
  }
  function prepareRoofClips(model, clip = 'jewel') {
    const bySource = new Map(),
      list = []
    model.group.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return
      const source = o.material
      let clipped = bySource.get(source)
      if (!clipped)
        bySource.set(source, (clipped = clipRoofMaterial(source, clip)))
      list.push([o, source, clipped])
    })
    roofSwaps.set(model, list)
  }
  const restoreRoofClips = () => {
    if (!roofClipsActive) return
    for (const list of roofSwaps.values())
      for (const [mesh, source] of list) mesh.material = source
    roofClipsActive = false
  }
  function loadRoofInterior(wait) {
    if (roofReady) return Promise.resolve(true)
    if (roofTask) return roofTask
    roofTask = (async () => {
      for (const level of roofLevels) {
        const fresh = !cache.has(level)
        const model = load(4, level)
        if (!roofModels.includes(model)) {
          roofModels.push(model)
          if (model.recessed) shadeLower(model, false)
          prepareRoofClips(model, 'jewel')
        }
        if (fresh && wait) await wait()
      }
      for (const { index, level, link } of roofLinkLevels) {
        const fresh = !cache.has(level)
        const model = load(index, level)
        if (!roofModels.includes(model)) {
          roofModels.push(model)
          if (model.recessed) shadeLower(model, false)
          prepareRoofClips(model, { link })
        }
        if (fresh && wait) await wait()
      }
      roofReady = true
      return true
    })().finally(() => {
      roofTask = null
    })
    return roofTask
  }
  function setRoofInterior(shown) {
    // On a floor cut, applyDecks owns every floor group. Restore the original
    // materials if they are still clipped, but do not hide the shown deck.
    if (cut !== 'Roof') {
      restoreRoofClips()
      return false
    }
    const on = !!shown && roofReady
    if (!on) restoreRoofClips()
    for (const model of roofModels) {
      model.group.visible = on
      if (on) {
        stackPlan(model, [])
        shadeLower(model, false)
        if (model.overhead) model.overhead.visible = true
      }
      if (model.waterfall) model.waterfall.visible = false
      if (model.crowd) model.crowd.visible = false
    }
    if (on && !roofClipsActive) {
      for (const list of roofSwaps.values())
        for (const [mesh, , clipped] of list) mesh.material = clipped
      roofClipsActive = true
    }
    for (const model of roofModels) {
      // Roof view has no active cut slab. Keep the floor from touching the
      // stencil bit that the control tower uses for its occlusion dots.
      if (model.mesh) model.mesh.material.stencilRef = on ? 0 : 2
    }
    if (on) revision++
    return on
  }
  function applyDecks(label, plan) {
    restoreRoofClips()
    cut = label
    for (const m of decks) if (m) m.group.visible = false
    for (const m of roofModels) m.group.visible = false
    decks = plan.map((level, i) => (level ? load(i, level) : null))
    for (const m of decks)
      if (m) {
        m.group.visible = true
        if (m.crowd) m.crowd.visible = true
        stackPlan(m, [])
        shadeLower(m, false)
        if (m.waterfall) m.waterfall.visible = true
        if (m.overhead) m.overhead.visible = true
        if (m.garden) m.garden.visible = true
        if (m.mesh) m.mesh.material.stencilRef = 2
      }
    if (cache.has(hotelDoor.level))
      cache.get(hotelDoor.level).group.visible =
        label !== 'Roof' && cuts.indexOf(label) <= cuts.indexOf('L2')
    lower.length = 0
    lowerJob = label === 'Roof' ? null : lowerSteps(label)
    lowerComplete = label === 'Roof'
    const buried = heights[label] < 0
    for (const m of decks) applyShadowTo(m, buried)
    for (const b of visibleBanks) b.group.visible = false
    visibleBanks.clear()
    if (label !== 'Roof' && !banks.size) {
      // Resolve shared landings in a stable order, independent of the first
      // search or cut the visitor chooses.
      for (const links of stairPairs.values())
        for (const link of links)
          if (link.up) bankFor(link).group.visible = false
    }
    for (const m of decks) {
      if (!m?.links) continue
      if (!m.mechanisms.length) m.mechanisms.push(...m.links.map(bankFor))
      for (const bank of m.mechanisms) {
        bank.cutHeight.value = m.group.position.y
        visibleBanks.add(bank)
        bank.group.visible = true
      }
    }
    field.slice(decks, label, heights[label] ?? 2)
    revision++
  }
  // Yield once after each lower floor. The active floor stays visible while
  // X-ray plans and open-atrium views fill in over later frames.
  function* lowerSteps(label) {
    const buried = heights[label] < 0
    for (const top of decks) {
      if (!top || top.index === 5) continue
      const list = levels[top.index]
      const above = [top]
      let gardenShown = !!top.garden
      let opacity = 0.5,
        fresh = false,
        any = false
      for (let j = list.indexOf(top.level) - 1; j >= 0; j--) {
        // Exposed lower plans render at full height. Tall overhead signs
        // belong only to their own cut, including through the X-ray pass.
        if (!cache.has(list[j])) fresh = true
        const model = load(top.index, list[j])
        any = true
        if (model.overhead) model.overhead.visible = false
        if (model.garden) {
          model.garden.visible = !gardenShown
          gardenShown = true
        }
        if (model.waterfall) model.waterfall.visible = false
        if (model.crowd) model.crowd.visible = true
        stackPlan(model, above)
        shadeLower(model, true)
        above.unshift(model)
        lower.push({
          model,
          opacity,
          top: top.group.position.y,
          clearance: height(list[j + 1]) - height(list[j]),
        })
        opacity *= 0.52
        applyShadowTo(model, buried)
        // Keep through flights on the selected cut even at wide zoom, where
        // the renderer culls basement decks. They have no stop on this deck.
        const y = decks[model.index].group.position.y
        for (const link of model.links) {
          if (!link.up || height(link.q.level) <= y) continue
          const bank = bankFor(link)
          bank.cutHeight.value = y
          visibleBanks.add(bank)
          bank.group.visible = true
        }
        if (!model.mechanisms.length)
          model.mechanisms.push(...model.links.map(bankFor))
      }
      if (any) yield fresh
    }
  }
  function slice(label) {
    if (label === cut) return
    sliceVersion++
    const plan = deckPlan(label)
    for (const [i, level] of plan.entries()) if (level) load(i, level)
    applyDecks(label, plan)
    if (lowerJob) for (const _ of lowerJob);
    lowerJob = null
    lowerComplete = true
    revision++
    trimCache()
  }
  // Build lower floors one chunk at a time. Stop when the caller says the
  // view no longer needs them. A later call resumes the same generator.
  async function drainLower(token, wait, keep) {
    if (lowerComplete) return true
    let dirty = false
    while (token === sliceVersion && lowerJob && (!keep || keep())) {
      const step = lowerJob.next()
      if (step.done) {
        lowerJob = null
        lowerComplete = true
        break
      }
      if (step.value) {
        revision++
        dirty = false
        await wait()
      } else dirty = true
    }
    if (dirty) revision++
    if (token === sliceVersion) trimCache()
    return token === sliceVersion
  }
  async function sliceChunks(
    label,
    wait,
    beforeCommit,
    { lower = true, commit, reveal = false } = {},
  ) {
    if (label === cut) return true
    const token = ++sliceVersion
    const plan = deckPlan(label)
    let freshActive = false,
      shown = false
    const show = (upto) => {
      if (!shown) beforeCommit?.()
      applyDecks(
        label,
        plan.map((level, i) => (i <= upto ? level : null)),
      )
      if (!shown) commit?.()
      shown = true
    }
    for (const [i, level] of plan.entries()) {
      if (!level) continue
      const fresh = !cache.has(level)
      load(i, level)
      if (fresh) {
        freshActive = true
        // Reveal each finished terminal instead of waiting for all of them.
        if (reveal) show(i)
        await wait()
        if (token !== sliceVersion) return false
      }
    }
    if (token !== sliceVersion) return false
    if (!shown) show(plan.length - 1)
    else applyDecks(label, plan)
    if (freshActive) {
      await wait()
      if (token !== sliceVersion) return false
    }
    if (lower) return drainLower(token, wait)
    trimCache()
    return token === sliceVersion
  }
  async function fillLower(wait, keep) {
    if (cut === 'Roof' || lowerComplete) return true
    if (!lowerJob) lowerJob = lowerSteps(cut)
    return drainLower(sliceVersion, wait, keep)
  }
  slice('Roof')
  function onFloor(deck, local) {
    const p = deck.group.localToWorld(local.clone())
    if (deck.offset) p.y += deck.offset(p.x, p.z)
    return p
  }
  function pose() {
    avatar.position.copy(onFloor(active, active.player.position))
    avatar.rotation.y = active.player.rotation.y + active.group.rotation.y
  }
  function stop() {
    marker.visible = true
    if (active?.aboard) active.board(false)
    if (active) active.player.visible = false
    active = ride = lift = lastDoor = chosenEntrance = null
    cabin.visible = bus.visible = avatar.visible = false
  }
  function place(p, r = 0.85, index) {
    if (active) stop()
    let options = index != null ? [decks[index]] : [...decks].reverse()
    for (let m of options) {
      if (!m || (index == null && !m.contains(p.x, p.z))) continue
      let local = m.local(m.anchors?.get(p) ?? p)
      const door = m.stores?.find(
        (a) =>
          a.title === p.title &&
          p.x >= a.l &&
          p.x <= a.r &&
          p.z >= a.t &&
          p.z <= a.b,
      )?.door
      if (door) {
        const x = door.x + 0.22 * sin(door.a),
          z = door.z + 0.22 * cos(door.a)
        if (m.clear(x, z)) local = m.local({ x, z })
      }
      if (!m.spawn(local, r)) continue
      m.player.visible = false
      active = m
      // A lower plan can be visible when this hall lacks the selected floor.
      slice(levelName(m.level))
      avatar.stride(0)
      avatar.visible = true
      pose()
      return true
    }
    return false
  }
  function faceEntrance(p) {
    const options = active?.links?.filter(
      (r) => r.p === p || (r.p.x === p.x && r.p.z === p.z),
    )
    const link = options?.find((r) => r.up) ?? options?.[0]
    if (!link || !permitted(link)) return
    const bank = bankFor(link)
    const entry = bank.point(link.up, 0)
    const start = bank.point(link.up, -0.22)
    const local = active.landing(start.x, start.z, 1.28)
    if (
      local &&
      sameArea(
        active.level,
        avatar.position,
        onFloor(active, local),
        active.boundary,
      )
    ) {
      active.player.position.copy(local)
      pose()
    }
    chosenEntrance = link
    const v = entry.sub(avatar.position)
    active.player.rotation.y = avatar.rotation.y = Math.atan2(v.x, v.z)
    return avatar.rotation.y - pi + 0.59
  }
  function permitted({ p, q }) {
    if (
      p.level !== active.level ||
      transit(p.level, p.x, p.z) !== transit(q.level, q.x, q.z)
    )
      return false
    if (!active.canReach) return true
    if (!active.canReach(p)) return false
    if (p.kind === 'train') {
      const rail = passengerTrain(p, q)
      return sameArea(
        active.level,
        avatar.position,
        rail.point(+rail.reverse),
        active.boundary,
      )
    }
    if (p.kind === 'stairs') {
      const link = active.links.find((l) => l.p === p && l.q === q)
      if (!link) return false
      return sameArea(
        active.level,
        avatar.position,
        bankFor(link).point(link.up, 0),
        active.boundary,
      )
    }
    return true
  }
  function rides() {
    if (!active || ride || lift || active.aboard) return []
    const extra = active.extra.filter(
      (r) => distance(avatar.position, r.p) < 1.55,
    )
    return [...extra, ...(active.rides || [])].filter(permitted)
  }
  function enterLift(p) {
    if (!active || ride || lift || active.aboard) return false
    const options = active.lifts?.filter((r) => r.p === p && permitted(r))
    if (!options?.length || distance(avatar.position, p) > 1.36) return false
    lift = { p, options }
    cabin.visible = true
    cabin.position.set(p.x, active.group.position.y + 0.044, p.z)
    avatar.position.set(p.x, active.group.position.y + 0.052, p.z)
    avatar.stride(0)
    revision++
    return true
  }
  function exitLift(link) {
    if (!lift) return false
    let p = lift.p
    if (link) {
      if (!lift.options.includes(link)) return false
      const q = link.q,
        next = load(q.index, q.level)
      const end = next.exit(q.x, q.z, 1.35)
      if (!end || !next.spawn(end)) return false
      active = next
      active.player.visible = false
      p = q
      slice(levelName(q.level))
    }
    pose()
    avatar.rotation.y = Math.atan2(
      avatar.position.x - p.x,
      avatar.position.z - p.z,
    )
    active.player.rotation.y = avatar.rotation.y
    lift = null
    cabin.visible = false
    lastDoor = p
    revision++
    return true
  }
  function travel(link) {
    if (!active || ride || lift || !permitted(link)) return false
    if (link.lift) return enterLift(link.p)
    chosenEntrance = null
    const { p, q, title } = link,
      next = load(q.index, q.level)
    let end = next.index === 5 ? next.local(q) : next.exit(q.x, q.z, 3)
    if (title?.startsWith('Walk') && next.index !== 5) {
      // A pair of bridge POIs can share coordinates. Land on the far side of
      // the threshold, inside the destination concourse.
      const into =
        next.index === 4
          ? V(-4.93 - q.x, 0, -59.57 - q.z)
          : V(next.extent.x - q.x, 0, next.extent.z - q.z)
      into.normalize()
      if (link.west) into.set(0, 0, next.index === 2 ? 1 : -1)
      const landing = next.landing(
        q.x + into.x * 0.92,
        q.z + into.z * 0.92,
        0.85,
      )
      if (landing) end = landing
    }
    if (!end) return false
    avatar.stride(0)
    const from = avatar.position.clone(),
      to = onFloor(next, end)
    const rail = title?.startsWith('Skytrain'),
      road = title?.startsWith('Bus')
    const path = rail ? passengerTrain(p, q) : {}
    ride = {
      ...path,
      from,
      to,
      next,
      end,
      link,
      elapsed: 0,
      duration: rail
        ? path.seconds + 3
        : road
          ? 10
          : title
            ? Math.max(1.05, distance(from, to) * 0.55)
            : 2.25,
    }
    if (link.slide) {
      ride.end = next.exit(-14.87, -19.36, 0.5) ?? ride.end
      ride.to = next.group.localToWorld(ride.end.clone())
      ride.duration = p.level === 't3.l1' ? 3.55 : 1.85
      ride.slidePoint = p.level === 't3.l1' ? slidePoint : shortSlide
    }
    if (!title) {
      const bank = bankFor(link)
      const entry = bank.point(link.up, 0)
      const ticket = bank.ticket(
        link.up,
        Math.max(0.18, distance(entry, from) / 1.47),
      )
      const outward = ticket.exit.clone().sub(ticket.entry).setY(0).normalize()
      const exit = next.exit(
        ticket.exit.x + outward.x * 0.205,
        ticket.exit.z + outward.z * 0.205,
        0.68,
      )
      if (
        exit &&
        transit(q.level, q.x, q.z) ===
          transit(q.level, exit.x + next.extent.x, exit.z + next.extent.z)
      ) {
        ride.end = exit
        ride.to = next.group.localToWorld(exit.clone())
      }
      ride.bank = bank
      ride.ticket = ticket
      ride.initial = bank.belt
      ride.duration =
        ticket.duration + Math.max(0.2, distance(ride.to, ticket.exit) / 1.5)
    }
    if (road) {
      ride.road = shuttlePath(p, q)
    }
    return true
  }
  function advance(dt) {
    const r = ride,
      {
        from,
        to,
        link: { p, q, title },
      } = r
    r.elapsed += dt
    const u = clamp(r.elapsed / r.duration)
    const pos = avatar.position,
      prev = pos.clone()
    if (r.path || r.road) {
      const approach = r.path ? 1.5 / r.duration : 0.14
      const phase = clamp((u - approach) / (1 - 2 * approach))
      let progress = r.path ? travelFraction(phase) : ease(phase)
      r.progress = r.reverse ? 1 - progress : progress
      if (r.path) {
        // Stay in the assigned carriage, including the setback at both stations.
        pos.copy(r.point(r.progress))
        pos.y = field.trackHeight + railRise(r.rail, pos.z) + 0.33
      } else {
        pos.copy(r.road.getPointAt(progress))
        pos.y += field.group.position.y
        bus.position.copy(pos)
        const v = r.road.getTangentAt(progress)
        bus.rotation.y = Math.atan2(v.x, v.z)
        bus.visible = u > 0.04 && u < 0.96
        pos.y += 0.44
      }
      if (u < approach) pos.lerp(from, 1 - ease(u / approach))
      if (u > 1 - approach) pos.lerp(to, ease((u - 1 + approach) / approach))
    } else if (r.link.slide) {
      const f = clamp((u - 0.18) / 0.68)
      marker.visible = u < 0.1 || u > 0.94
      avatar.sit(Math.min(1, u / 0.18, (1 - u) / 0.14))
      pos.copy(r.slidePoint(f ** 1.35))
      if (u < 0.18) pos.lerp(from, 1 - ease(u / 0.18))
      if (u > 0.86) pos.lerp(to, ease((u - 0.86) / 0.14))
    } else if (r.bank) {
      const { bank, ticket } = r
      bank.update(r.initial + bank.speed * r.elapsed)
      const travel = bank.belt - ticket.start
      if (travel < 0) {
        pos
          .copy(from)
          .lerp(
            ticket.entry,
            ease(clamp((r.elapsed * bank.speed) / (ticket.start - r.initial))),
          )
      } else if (travel <= bank.run) {
        // The passenger's feet share a particular tread centre, including
        // its flat entry and exit. Opposite travel uses the neighbouring lane.
        pos.copy(bank.point(ticket.up, travel))
      } else
        pos
          .copy(ticket.exit)
          .lerp(
            to,
            ease(
              clamp(
                (r.elapsed - ticket.duration) / (r.duration - ticket.duration),
              ),
            ),
          )
      marker.visible = travel < 0 || travel > bank.run
      avatar.stride(marker.visible ? distance(pos, prev) : 0)
    } else pos.copy(from).lerp(to, ease(u))
    const d = pos.clone().sub(prev)
    if (d.lengthSq() > 1e-8) avatar.rotation.y = Math.atan2(d.x, d.z)
    if (
      r.bank
        ? r.bank.belt - r.ticket.start >=
          r.bank.run * (r.ticket.up ? 0.96 : 0.04)
        : u >= (r.link.slide ? 0.18 : 0.5)
    )
      slice(levelName(q.level))
    if (u === 1) {
      marker.visible = true
      lastDoor = q
      active = r.next
      active.spawn(r.end)
      active.player.visible = false
      active.player.rotation.y = avatar.rotation.y - active.group.rotation.y
      bus.visible = false
      ride = null
      pose()
    }
    return title || 'Riding to ' + levelName(q.level)
  }
  function move(v, dt, run = false) {
    if (ride) return advance(dt)
    if (lift) return 'Inside lift'
    if (!active) return ''
    // Cross the seam when walking into a marked connector. Arrival faces away
    // from the seam so holding a direction won't immediately send you back.
    if (
      lastDoor &&
      (distance(lastDoor, avatar.position) > 1.06 ||
        (!v.lengthSq() && ['lift', 'stairs'].includes(lastDoor.kind)))
    )
      lastDoor = null
    if (!lastDoor && v.lengthSq() && !active.aboard) {
      const pos = avatar.position
      // A search can lead to a shared symbol beside another lift or bank.
      // The first forward step commits to that entrance. Turning away
      // releases the selection and restores ordinary proximity boarding.
      if (chosenEntrance) {
        const r = chosenEntrance
        chosenEntrance = null
        const entry = bankFor(r).point(r.up, 0)
        if (entry.sub(pos).setY(0).normalize().dot(v) > 0.78 && travel(r))
          return 'Riding to ' + levelName(r.q.level)
      }
      for (const r of active.links || []) {
        const plate = bankFor(r).plate(pos, v, r.up)
        if (plate < 0) return 'Enter on the green arrow'
        if (plate > 0 && travel(r)) return 'Riding to ' + levelName(r.q.level)
      }
      for (const { p } of active.lifts || []) {
        const toward = V(p.x - pos.x, 0, p.z - pos.z)
        if (
          toward.length() < (orchisLift(p) ? 0.275 : 0.418) &&
          toward.normalize().dot(v) > 0.6 &&
          enterLift(p)
        )
          return 'Inside lift'
      }
    }
    for (const link of rides()) {
      if (!link.title?.startsWith('Walk') || lastDoor) continue
      const toward = V(
        link.p.x - avatar.position.x,
        0,
        link.p.z - avatar.position.z,
      )
      if (link.west) {
        const sign = link.p.index === 4 ? 1 : -1
        if (
          v.z * sign < 0.7 ||
          toward.z * sign < 0 ||
          toward.z * sign > 0.34 ||
          Math.abs(toward.x) > 0.3
        )
          continue
        if (travel(link)) return link.title
        continue
      }
      if (
        toward.length() < 0.78 &&
        toward.normalize().dot(v) > 0.72 &&
        travel(link)
      )
        return link.title
    }
    const before = avatar.position.clone()
    const hint = active.move(
      v.clone().applyAxisAngle(V(0, 1, 0), -active.group.rotation.y),
      dt,
      run,
    )
    pose()
    avatar.stride(active.riding ? 0 : distance(before, avatar.position))
    return hint
  }
  function trimCache(keep = cacheKeep) {
    if (keep === Infinity) return
    const active = new Set()
    for (const m of decks) if (m) active.add(m.level)
    for (const { model } of lower) active.add(model.level)
    for (const model of roofModels) active.add(model.level)
    const spare = [...cache.keys()]
      .filter((level) => !active.has(level))
      .sort((a, b) => (lastUsed.get(a) ?? 0) - (lastUsed.get(b) ?? 0))
    while (spare.length > keep) {
      const level = spare.shift(),
        model = cache.get(level)
      if (!model) continue
      cache.delete(level)
      lastUsed.delete(level)
      model.group.visible = false
      model.group.removeFromParent()
      model.group.traverse((object) => {
        if (object.isInstancedMesh) object.dispose()
      })
      model.dispose?.()
    }
  }
  function cacheLevels() {
    return [...cache.keys()]
  }
  return {
    group,
    setCacheLimit,
    trimCache,
    cacheLevels,
    faceEntrance,
    field,
    bankFor,
    visibleBanks,
    lower,
    avatar,
    cabin,
    slice,
    sliceChunks,
    fillLower,
    loadRoofInterior,
    setRoofInterior,
    place,
    move,
    rides,
    travel,
    enterLift,
    exitLift,
    get lift() {
      return lift
    },
    stop,
    get cut() {
      return cut
    },
    get lowerComplete() {
      return lowerComplete
    },
    get decks() {
      return decks
    },
    get roofInterior() {
      return roofModels
    },
    get roofInteriorReady() {
      return roofReady
    },
    get revision() {
      return revision
    },
    get active() {
      return active
    },
    get ride() {
      return ride
    },
    get y() {
      return heights[cut] ?? 2
    },
    board(enter) {
      active.board(enter)
      pose()
      revision++
    },
    update(t, m, dt = 0, focus = null, span = 0, speed = 1, seconds = t) {
      for (const b of visibleBanks) {
        b.riding.value = b === ride?.bank
        if (b === ride?.bank || span > 85 || !dt) continue
        if (b.group.userData.viewVisible === false) continue
        if (focus && distance(focus, b.group.position) > span * 2 + b.run)
          continue
        b.update(b.belt + b.speed * dt * speed)
      }
      if (field.group.userData.viewVisible !== false)
        field.update(t, m, ride, seconds)
      for (const d of decks)
        if (d && d.group.userData.viewVisible !== false) d.update(t, m, dt)
    },
  }
}
