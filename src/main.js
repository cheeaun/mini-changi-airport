import { wallpaper, mapImage } from './share-image.js'
import { mapHash, readHash } from './map-hash.js'
import { frameSignature } from './frame-state.js'
import { exhibits } from './connector.js'
import { feedback } from './feedback.js'
import {
  lightMaterials,
  night,
  pageColor,
  sunlight,
  setSun,
  skyPalette,
} from './lighting.js'
import {
  lockPageGestures,
  mapLabels,
  panGlide,
  placeLabels,
  rotateGesture,
  tapZoom,
  touchPitch,
} from './map-input.js'
import { levelFade } from './transition.js'
import { vortexView } from './vortex.js'
import { feed, mapClock, singaporeMinutes } from './clock.js'
import { gateBoard } from './gates.js'
import { atStation } from './skytrain.js'
import { airspace } from './flights.js'
import { cutaway } from './xray.js'
import { renderQuality } from './quality.js'
import { T, V, pi, cos, sin } from './kit.js'
import {
  places,
  floorContext,
  landmark,
  bearing,
  linkBands,
} from './airport.js'
import { guide } from './guide.js'
import { prewarmFloorTextures } from './prewarm.js'
import { buildCampus } from './build-campus.js'
import { bakeDeferredLampMaps } from './roads.js'
import {
  setupExteriorDetail,
  setupStaticCulling,
  updateExteriorDetail,
  updateStaticCulling,
  viewCulling,
  staticViewGroup,
} from './culling.js'
import { cuts } from './campus.js'
import {
  levels,
  levelName,
  markerPosition,
  loadFloorData,
  loadDirectory,
} from './inside.js'
const $ = (id) => document.getElementById(id)
const icons = {
  share: 'M12 15V2m-5 5 5-5 5 5M6 10H4v11h16V10h-2',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16M15 5v16',
  home: 'M3 9V4h5 M16 4h5v5 M3 15v5h5 M16 20h5v-5 M9 12h6 M12 9v6',
  tag: 'M3 4h9l9 9-8 8L3 11z M8 8h.2',
  pause: 'M8 6v12M16 6v12',
  play: 'M7 5l11 7-11 7z',
  plane:
    'M10 9V4Q12 -1 14 4V9L22 14V16L14 14V19L17 21V22L12 21L7 22V21L10 19V14L2 16V14Z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16.5 16.5 21 21',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v6 M12 7.5h.01',
}
function icon(key) {
  return (
    '<svg viewBox="0 0 24 24" fill="' +
    (['plane', 'play'].includes(key) ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="' +
    (key === 'pause' ? 4 : 1.9) +
    '" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    icons[key] +
    '"/></svg>'
  )
}
document
  .querySelectorAll('i[data-icon]')
  .forEach((e) => (e.innerHTML = icon(e.dataset.icon)))
const quality = renderQuality({
  coarse: matchMedia('(pointer: coarse)').matches,
  devicePixelRatio,
})
const renderer = new T.WebGLRenderer({
  antialias: quality.antialias,
  alpha: true,
  stencil: true,
  reversedDepthBuffer: true,
})
renderer.setPixelRatio(quality.pixelRatio)
// Size the canvas before it enters the page. Otherwise its default width can
// expand the mobile layout viewport before the first resize.
renderer.setSize(innerWidth, innerHeight)
let canvas = renderer.domElement
canvas.id = 'map'
document.body.prepend(canvas)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFShadowMap
renderer.shadowMap.autoUpdate = false
// Skip shader log reads on the first use in the production build.
renderer.debug.checkShaderErrors = import.meta.env.DEV
let scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 900)
const sky = new T.HemisphereLight()
scene.add(sky)
let sun = new T.DirectionalLight(0xfff4dd, 2.15)
const sunOffset = V()
sun.shadow.camera.far = 800
scene.add(sun)
scene.children.forEach((o) => {
  if (o.isLight) {
    o.layers.enable(1)
    o.layers.enable(2)
  }
})
sun.castShadow = true
sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize)
sun.shadow.bias = -0.00018
sun.shadow.normalBias = 0.075
sun.shadow.radius = 3.5
// Only the shadow pass draws the full building copies on layer 3.
sun.shadow.camera.layers.enable(3)
let xray = true
const drawLower = cutaway(renderer, quality.coarse ? 1024 : 1800)
const prepared = new WeakSet()
const warmups = []
const initialLight = sunlight(Date.now(), bearing)
const themeColor = document.querySelector('meta[name="theme-color"]')
function applyPageColor(light) {
  if (document.documentElement.classList.contains('loading')) return
  const color =
    '#' +
    pageColor(light)
      .map((value) =>
        Math.min(255, Math.max(0, value)).toString(16).padStart(2, '0'),
      )
      .join('')
  // Set the color directly. Safari reads the root and body paint for its
  // chrome and may ignore style changes that arrive through custom properties.
  document.documentElement.style.backgroundColor = color
  document.body.style.backgroundColor = color
  if (themeColor) themeColor.setAttribute('content', color)
}
setSun(initialLight)
sun.shadow.autoUpdate = initialLight.direct > 0
// Start shader compilation once for each visible material.
// Leave the meshes in their original groups.
function prepareShaders(...groups) {
  const samples = new T.Group()
  for (const group of groups)
    group.traverseVisible((object) => {
      if (!object.material || !object.material.visible) return
      if (prepared.has(object.material)) return
      // Give the worker time to supply the real pavement normals.
      if (object.isMesh && !object.geometry.attributes.normal) return
      if (initialLight.night === 0 && object.material.uniforms?.night === night)
        return
      prepared.add(object.material)
      samples.children.push(object)
    })
  if (!samples.children.length) return
  try {
    if (renderer.compileAsync) {
      warmups.push(
        renderer.compileAsync(samples, camera, scene).catch(() => {}),
      )
    } else renderer.compile(samples, camera, scene)
  } catch {}
}
const building = buildCampus(prepareShaders, initialLight.night > 0)
const world = await building
world.setCacheLimit(quality.coarse ? 2 : Infinity)
scene.add(world.group, sun.target)
world.field.updateShadow()
const flags = new URLSearchParams(location.search)
const culling = flags.has('nocull')
  ? null
  : setupStaticCulling(world.field.group)
const exteriorDetail = flags.has('nocull')
  ? null
  : setupExteriorDetail(world.field.group)
const farDetail = flags.has('nocull')
  ? null
  : setupExteriorDetail(world.field.group, 'farDetail')
const viewCuller = flags.has('nocull') ? null : viewCulling()
let prunedRevision = -1
if (viewCuller) {
  scene.matrixAutoUpdate = false
  world.group.matrixAutoUpdate = false
}
function freezeStatic(object) {
  if (
    !object ||
    object.userData?.noViewCull ||
    object.userData?.dynamic ||
    object.userData?.viewDynamic
  )
    return
  if (
    object.isMesh ||
    object.isGroup ||
    object.isPoints ||
    object.isLine ||
    object.isSprite
  ) {
    if (object.matrixAutoUpdate) object.updateMatrix()
    object.matrixAutoUpdate = false
  }
  for (const child of object.children) freezeStatic(child)
}
function trackViewFixed(object) {
  if (!staticViewGroup(object)) return
  if (viewCuller.track(object, true)) freezeStatic(object)
}
function trackDeck(deck) {
  if (!viewCuller.track(deck.group)) return
  for (const child of deck.group.children) {
    if (child.userData.dynamic || child.userData.viewDynamic) continue
    if (child.isMesh || child.isPoints || child.isLine) trackViewFixed(child)
    else if (child.isGroup)
      for (const part of child.children) trackViewFixed(part)
  }
  freezeStatic(deck.group)
}
function syncViewCulling() {
  if (!viewCuller) return
  const field = world.field.group
  if (viewCuller.track(field)) {
    field.matrixAutoUpdate = false
    for (const child of field.children) {
      viewCuller.track(child)
      if (child === world.field.ground)
        for (const part of child.children) trackViewFixed(part)
    }
    freezeStatic(field)
  }
  if (prunedRevision !== world.revision) {
    prunedRevision = world.revision
    viewCuller.prune(world.group)
  }
  for (const deck of world.decks)
    if (deck) {
      trackDeck(deck)
      for (const bank of deck.mechanisms || [])
        if (viewCuller.track(bank.group)) freezeStatic(bank.group)
    }
  for (const { model } of world.lower) {
    if (viewCuller.track(model.group)) freezeStatic(model.group)
    for (const link of model.links)
      if (link.up) {
        const bank = world.bankFor(link)
        if (viewCuller.track(bank.group)) freezeStatic(bank.group)
      }
  }
  for (const bank of world.visibleBanks)
    if (viewCuller.track(bank.group)) freezeStatic(bank.group)
}
// Keep each field's own floor and show settings when daylight hides its glow.
for (const material of lightMaterials) material.visible = initialLight.night > 0
if (!world.group.userData.shadersPrepared) prepareShaders(world.group)
const target = V(),
  focus = V(),
  shadowAt = V()
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const simulation = mapClock(reduced, Date.now, feed.read)
let yaw,
  pitch,
  viewYaw,
  viewPitch,
  zoom = 1,
  span,
  walking = false,
  drop = false,
  aim = null,
  labels = true,
  lastView = '',
  shadowRadius = 0,
  shadowDirty = false,
  revision = -1
let homeToggle = null,
  overviewToggle = null,
  viewSession = 0
const aspect = () => innerWidth / innerHeight
const fit = (size) => Math.max(size, (size * 0.92) / aspect())
// Far phone views skip lower-floor render passes. Do not build them until
// the camera is close enough to show them.
const FAR_VIEW = 80
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const outdoorSpan = () =>
  Math.max(374, (aspect() < 0.88 ? 513 : 590) / aspect())
const labelList = [
  ...places,
  ['Airfreight Centre', -12, 3, -226],
  ...exhibits.map(({ title, x, z }) => [title, x, 0, z]),
].map(([name, x, y, z], i) => {
  const b = document.createElement('button')
  b.className = 'label'
  b.innerText = name
  b.style.setProperty(
    '--landmark',
    [
      '#0769b5',
      '#c71b40',
      '#007867',
      '#892a95',
      '#00739f',
      '#7b5937',
      '#475d76',
      '#aa4535',
      '#21623b',
    ][i],
  )
  const stop = exhibits.find((p) => p.title === name)
  b.onclick = () => {
    if (i < places.length) return visit(i)
    if (stop) return visitConnector(stop)
    slice('Roof')
    target.set(-10, target.y, -226)
    zoom = outdoorSpan() / fit(102)
  }
  $('labels').append(b)
  return { b, p: V(x, y + 1, z), outdoor: !!stop }
})
const labelSizes = new Map()
const labelPoint = V()
function visitConnector(p) {
  slice('Roof')
  target.set(p.x, target.y, p.z)
  yaw = p.yaw
  zoom = outdoorSpan() / fit(p.span)
}
const indoor = guide(
  async (p) => {
    if (p.level === 'outdoors') return visitConnector(p)
    if (!(await slice(levelName(p.level)))) return
    const { x, z } = markerPosition(p, world.decks[p.index])
    target.set(x, target.y, z)
    zoom = outdoorSpan() / fit(p.kind === 'fun' ? 9 : 5.6)
    if (p.kind === 'road') {
      yaw = 0.13
      zoom = outdoorSpan() / fit(18)
    }
    if (p.kind === 'fun') {
      // Frame the face of each exhibit, clear of nearby walls and the tower.
      const views = [
        [/Kinetic Rain/i, 0.24, 5.8],
        [/Heritage Zone/, -0.08, 5.4],
        [/Petalclouds/, 1.34, 14],
        [/Wonderfall/, -1.29, 4.5],
        [/Butterfly|Cactus Garden/i, 0.18, 4.6],
        [/Dreamscape|Enchanted Garden|Crystal Garden/, 0.38, 5.2],
      ]
      const view = views.find(([re]) => re.test(p.title))
      if (view) {
        yaw = view[1]
        zoom = outdoorSpan() / fit(view[2])
        target.y += 0.46
        if (p.title === 'Heritage Zone') target.z = 168.31
        if (p.title === 'Petalclouds') target.z += 8.91
      }
    }
    if (/Vortex/.test(p.title)) {
      yaw = 0.92
      target.y = vortexView(p.level).target
      zoom = outdoorSpan() / fit(8.3)
    }
    showLabels(true)
  },
  (x, z) => {
    target.set(x, target.y, z)
  },
)
const fade = levelFade(canvas)
let detailMeshes = [],
  crowdModels = [],
  detailShown = null
function collectInteriorLods() {
  const meshes = [],
    models = [],
    seen = new Set()
  const roof = new Set(world.roofInterior)
  for (const model of [
    ...world.decks,
    ...world.lower.map(({ model }) => model),
    ...world.roofInterior,
  ]) {
    if (!model || seen.has(model)) continue
    seen.add(model)
    if (model.detailMeshes) meshes.push(...model.detailMeshes)
    if (model.crowd && !roof.has(model)) models.push(model)
  }
  detailMeshes = meshes
  crowdModels = models
  detailShown = null
}
function updateInteriorLod(span, focus) {
  const showDetail = span <= 75
  if (detailShown !== showDetail) {
    detailShown = showDetail
    for (const mesh of detailMeshes) mesh.visible = showDetail
  }
  for (const model of crowdModels) {
    const e = model.extent
    let show = span <= 72
    if (show && e) {
      const dx = Math.max(0, Math.abs(focus.x - e.x) - e.w / 2),
        dz = Math.max(0, Math.abs(focus.z - e.z) - e.d / 2)
      show = Math.hypot(dx, dz) <= span * 0.85
    }
    if (model.crowd.visible !== show) model.crowd.visible = show
  }
}
let roofInteriorShown = false,
  roofInteriorCut = null,
  roofInteriorTask = null
function nearLink(x, z) {
  for (const segments of linkBands)
    for (const seg of segments) {
      const dx = seg.bx - seg.ax,
        dz = seg.bz - seg.az,
        t = Math.min(
          1,
          Math.max(
            0,
            ((x - seg.ax) * dx + (z - seg.az) * dz) / (dx * dx + dz * dz || 1),
          ),
        )
      if (Math.hypot(x - seg.ax - dx * t, z - seg.az - dz * t) < 16) return true
    }
  return false
}
function syncRoofInterior(span, focus) {
  const close =
    world.cut === 'Roof' &&
    span <= 42 &&
    (Math.hypot(focus.x + 4.6, focus.z + 60.6) < 24 ||
      nearLink(focus.x, focus.z))
  if (close && !world.roofInteriorReady && !roofInteriorTask) {
    roofInteriorTask = preloadFloors()
      .then(() => world.loadRoofInterior(nextFrame))
      .then(() => {
        collectInteriorLods()
        renderer.shadowMap.needsUpdate = true
      })
      .catch(() => {})
      .finally(() => {
        roofInteriorTask = null
      })
  }
  const show = close && world.roofInteriorReady
  if (show !== roofInteriorShown || world.cut !== roofInteriorCut) {
    world.setRoofInterior(show)
    roofInteriorShown = show
    roofInteriorCut = world.cut
    collectInteriorLods()
    renderer.shadowMap.needsUpdate = true
  }
}
function refresh() {
  revision = world.revision
  collectInteriorLods()
  labelLevels()
  $('xray').hidden = !world.lower.length
  indoor.set(world.decks)
  renderer.shadowMap.needsUpdate = true
  lastView = ''
  for (const b of $('levels').children) {
    if (b.tagName !== 'BUTTON' || b.id === 'levelHelp') continue
    const current = b.textContent === world.cut
    b.classList.toggle('active', current)
    b.setAttribute('aria-pressed', String(current))
  }
}
let floorLoad
function preloadFloors() {
  if (!floorLoad)
    floorLoad = loadFloorData().catch((error) => {
      floorLoad = null
      throw error
    })
  return floorLoad
}
async function runSlice(label) {
  if (!$('airpanel').hidden) closeTracking()
  if (label !== 'Roof') {
    try {
      await preloadFloors()
    } catch {
      toast('Floor plans did not load')
      return false
    }
  }
  delete document.documentElement.dataset.floorReady
  const shown = await world.sliceChunks(
    label,
    nextFrame,
    () => {
      if (!reduced && !walking && span && world.cut !== label)
        fade.capture(
          () =>
            drawScene(
              singaporeMinutes(simulation.timestamp),
              true,
              0,
              simulation.speed,
            ),
          focus,
          span,
          viewYaw ?? yaw,
          viewPitch ?? pitch,
        )
    },
    {
      lower: !(quality.coarse && span > FAR_VIEW),
      commit: quality.coarse ? refresh : null,
      reveal: quality.coarse,
    },
  )
  if (shown) {
    refresh()
    document.documentElement.dataset.floorReady = label
  }
  return shown
}
let sliceTask = null,
  sliceTarget = ''
function slice(label) {
  if (sliceTask && sliceTarget === label) return sliceTask
  sliceTarget = label
  const task = runSlice(label).finally(() => {
    if (sliceTask === task) {
      sliceTask = null
      sliceTarget = ''
    }
  })
  sliceTask = task
  return task
}
let lowerTask = null
function buildLower() {
  if (!quality.coarse || world.cut === 'Roof' || world.lowerComplete)
    return null
  if (lowerTask) return lowerTask
  const cut = world.cut
  const task = world
    .fillLower(
      nextFrame,
      () => (zooming && zoomDirection < 0) || span <= FAR_VIEW,
    )
    .then(() => {
      if (world.cut === cut && world.lower.length) refresh()
    })
    .finally(() => {
      if (lowerTask === task) lowerTask = null
    })
  lowerTask = task
  return task
}
async function visit(i) {
  if (drop) return
  if (!world.decks[i]) {
    if (!(await slice(i === 4 ? 'L1' : i === 5 ? 'L3' : 'L2'))) return
  } else indoor.clear()
  const [, x, , z] = places[i]
  const m = world.decks[i]
  if (!m) return
  const center = m.contains(x, z) || i === 5 ? { x, z } : m.extent
  target.set(center.x, target.y, center.z)
  zoom = outdoorSpan() / fit(i === 5 ? 10 : i === 4 ? 19 : 34)
}
function showLabels(visible) {
  labels = visible
  $('tags').setAttribute('aria-pressed', String(visible))
  $('tags').style.color = labels ? '' : '#aabac6'
}
function reset() {
  if (walking || drop) stop()
  slice('Roof')
  yaw = pi / 4
  pitch = Math.asin(1 / Math.sqrt(3))
  zoom = 1
  target.set(0, 2, -6)
  showLabels(true)
}
function captureView() {
  return {
    target: target.clone(),
    yaw,
    pitch,
    zoom,
    cut: world.cut,
    labels,
  }
}
function sameView(a, b) {
  return (
    a.cut === b.cut &&
    a.labels === b.labels &&
    Math.abs(a.yaw - b.yaw) < 1e-9 &&
    Math.abs(a.pitch - b.pitch) < 1e-9 &&
    Math.abs(a.zoom - b.zoom) < 1e-9 &&
    a.target.distanceToSquared(b.target) < 1e-12
  )
}
function toggleMatches(toggle) {
  return (
    !!toggle &&
    !walking &&
    !drop &&
    !mode &&
    sameView(captureView(), toggle.view)
  )
}
async function applySavedView(view, session) {
  if (world.cut !== view.cut && !(await slice(view.cut))) return false
  if (session !== viewSession) return false
  target.copy(view.target)
  yaw = view.yaw
  pitch = view.pitch
  zoom = view.zoom
  showLabels(view.labels)
  lastView = ''
  return true
}
function levelSites(level) {
  return levels
    .flat()
    .filter((f) => levelName(f) === level)
    .map((f) => f.split('.')[0].toUpperCase())
}
const levelButtons = []
for (const l of cuts) {
  const b = document.createElement('button')
  b.textContent = l
  b.onclick = async () => {
    if (walking) {
      if (l === world.cut) return
      const r = world.rides().find((r) => levelName(r.q.level) === l)
      if (r) {
        world.travel(r)
        return
      }
      if (l !== 'Roof') return
      stop()
    }
    if (l === 'Roof' && drop) stop()
    if (!(await slice(l))) return
    toast(l === 'Roof' ? 'Roofs shown' : 'Viewing ' + l)
    const sites = levelSites(l)
    if (l !== 'Roof' && span > 200) {
      // Keep the current heading. Frame the relevant hall for one-site levels.
      const m = world.decks.find((m) => m && levelName(m.level) === l)
      if (sites.length === 1 && m) {
        target.set(m.extent.x, target.y, m.extent.z)
        zoom = outdoorSpan() / fit(Math.max(m.extent.w, m.extent.d) * 1.12)
      } else {
        target.set(-4, target.y, -42)
        zoom = outdoorSpan() / fit(116)
      }
    }
  }
  $('levels').append(b)
  levelButtons.push([b, l])
}
function labelLevels() {
  for (const [b, l] of levelButtons) {
    const sites = levelSites(l)
    const text =
      l === 'Roof'
        ? 'Show roofs'
        : sites.length
          ? l + ' · ' + sites.join(', ')
          : l
    b.dataset.tip = text
    if (b.dataset.feedback !== '1') b.title = text
  }
}
labelLevels()
// Keep the level help button after the level buttons in the DOM. The
// vertical panel and the phone bar both show it at the end of the list.
const levelPanel = $('levels'),
  levelHelp = $('levelHelp'),
  levelTip = $('levelTip')
levelPanel.append(levelHelp)
function closeLevelTip() {
  if (levelTip.hidden) return
  levelTip.hidden = true
  levelHelp.setAttribute('aria-expanded', 'false')
}
function placeLevelTip() {
  const r = levelHelp.getBoundingClientRect(),
    w = levelTip.offsetWidth,
    h = levelTip.offsetHeight
  let x, y
  if (matchMedia('(max-width: 720px)').matches) {
    const panel = levelPanel.getBoundingClientRect()
    x = panel.left + (panel.width - w) / 2
    y = r.bottom + 9
  } else {
    x = Math.max(r.right + 12, levelPanel.getBoundingClientRect().right + 12)
    y = r.top + (r.height - h) / 2
  }
  levelTip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'
  levelTip.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px'
}
levelHelp.addEventListener('click', (e) => {
  e.stopPropagation()
  if (levelTip.hidden) {
    levelTip.hidden = false
    levelHelp.setAttribute('aria-expanded', 'true')
    placeLevelTip()
  } else closeLevelTip()
})
document.addEventListener('pointerdown', (e) => {
  if (levelTip.hidden) return
  if (levelTip.contains(e.target) || levelHelp.contains(e.target)) return
  closeLevelTip()
})
window.addEventListener('resize', closeLevelTip)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeLevelTip()
})
const toast = feedback()
reset()
focus.copy(target)
span = outdoorSpan()
$('north').onclick = () => {
  yaw = bearing
  pitch = 1.53
}
$('overview').onclick = async () => {
  const active = toggleMatches(overviewToggle)
  closeTracking()
  if (walking || drop) stop()
  const session = ++viewSession
  if (active) {
    const previous = overviewToggle.previous
    overviewToggle = null
    if (!(await applySavedView(previous, session))) return
    toast('Previous view')
    return
  }
  const previous = captureView()
  yaw = aspect() < 1 ? 0 : pi / 2
  pitch = 1.53
  target.set(0, world.y, 45)
  zoom =
    outdoorSpan() /
    (aspect() < 1
      ? Math.max(470, 166 / aspect())
      : Math.max(208, 422 / aspect()))
  showLabels(true)
  homeToggle = null
  overviewToggle = { previous, view: captureView() }
  toast('Airport overview')
}
$('xray').onclick = () => {
  xray = !xray
  toast(xray ? 'Lower-floor X-ray on' : 'Lower-floor X-ray off')
  $('xray').setAttribute('aria-pressed', String(xray))
  lastView = ''
}
$('tags').onclick = () => {
  showLabels(!labels)
  toast(labels ? 'Place labels shown' : 'Place labels hidden')
}
$('help').onclick = () => document.querySelector('dialog').showModal()
$('close').onclick = () => document.querySelector('dialog').close()
let viewInput = false,
  zooming = false,
  zoomDirection = 0
function scale(f) {
  viewInput = true
  zoom = T.MathUtils.clamp(
    zoom * f,
    walking ? outdoorSpan() / 130 : 0.78,
    outdoorSpan() / 2.5,
  )
}
$('plus').onclick = () => scale(1.4)
$('minus').onclick = () => scale(1 / 1.4)
function play() {
  $('play').setAttribute(
    'aria-label',
    simulation.paused ? 'Resume simulation' : 'Pause simulation',
  )
  $('play').innerHTML = icon(simulation.paused ? 'play' : 'pause')
  $('speed').innerText = simulation.speed + '×'
  $('time').classList.toggle('offset', !simulation.live)
  lastView = ''
  if (showLive === simulation.live) return
  showLive = simulation.live
  $('airPlayback').hidden = showLive
  $('airStatus').hidden = !showLive
  if (!showLive && mode) closeTracking()
  live.set(showLive)
  board.setLive(showLive)
}
$('speed').onclick = () => {
  const speed = simulation.speed
  simulation.setRate(speed === 1 ? 5 : speed === 5 ? 20 : 1)
  toast('Simulation speed ' + simulation.speed + '×')
  play()
}
$('play').onclick = () => {
  simulation.setRate(simulation.speed, !simulation.paused)
  toast(simulation.paused ? 'Simulation paused' : 'Simulation resumed')
  play()
}
const hours = $('hours')
function markHour() {
  const active = Math.floor(simulation.minutes / 60)
  for (const b of $('hourGrid').children)
    b.setAttribute('aria-pressed', String(+b.value === active))
}
hours.ontoggle = markHour
for (let h = 0; h < 24; h++) {
  const b = document.createElement('button')
  b.value = h
  b.textContent = (h % 12 || 12) + (h < 12 ? 'am' : 'pm')
  b.onclick = () => {
    simulation.setHour(h)
    lastShadowMinute = -1
    toast(b.textContent + ' SGT')
    hours.hidePopover()
    play()
  }
  $('hourGrid').append(b)
}
$('now').onclick = $('airNow').onclick = () => {
  hours.hidePopover()
  simulation.reset()
  toast('Live Singapore time · 1×')
  play()
}
let gatePlane,
  followedFlight,
  reportEnded = ''
let mode = '',
  selected = null
const traffic = world.field.traffic
const live = airspace(scene, $('airlabels'), (id) => {
  watch('live', id)
})
let showLive
const board = gateBoard(traffic, live, () => {
  lastView = ''
  renderer.shadowMap.needsUpdate = true
  world.field.syncFleet()
})
play()
let gateIndex = 0
const gateLabels = []
const gatePoint = V()
const gateUsed = []
function labelGates() {
  let count = 0
  if (
    labels &&
    !mode &&
    !walking &&
    !drop &&
    world.cut === 'Roof' &&
    span < 90
  ) {
    gateUsed.length = 0
    for (const plane of board.available) {
      const record = plane.userData.record
      if (!record) continue
      gatePoint.copy(plane.position)
      gatePoint.y += plane.scale.x * 2
      gatePoint.project(camera)
      const x = ((1 + gatePoint.x) * innerWidth) / 2,
        y = ((1 - gatePoint.y) * innerHeight) / 2 - 25
      let overlap = false
      if (
        Math.abs(gatePoint.z) > 1 ||
        x < 103 ||
        x > innerWidth - 103 ||
        y < (innerWidth <= 720 ? 176 : 110) ||
        y > innerHeight - 97
      )
        continue
      for (let i = 0; i < gateUsed.length; i += 2)
        if (
          Math.abs(gateUsed[i] - x) < 113 &&
          Math.abs(gateUsed[i + 1] - y) < 32
        ) {
          overlap = true
          break
        }
      if (overlap) continue
      gateUsed.push(x, y)
      if (!gateLabels[count]) {
        const label = document.createElement('button')
        label.className = 'callsign gate-estimate'
        document.body.append(label)
        gateLabels.push(label)
      }
      const b = gateLabels[count++]
      b.hidden = false
      if (b.record !== record) {
        b.textContent = record.flight + ' · ' + record.gate
        b.title = record.status + ' · Estimated stand position'
        b.record = record
        b.onclick = () => watch('gateFlight', null, plane)
      }
      b.style.transform =
        'translate(-50%,-50%) translate(' +
        Math.round(x) +
        'px,' +
        Math.round(y) +
        'px)'
    }
  }
  for (let i = count; i < gateLabels.length; i++) gateLabels[i].hidden = true
}
$('flight').innerHTML = icon('plane') + '<span>Traffic</span>'
$('flight').onclick = () => {
  if (!$('airpanel').hidden) closeTracking()
  else $('airpanel').hidden = false
}
$('gateFlight').onclick = () => watch('gateFlight')
$('exitFlight').onclick = () => closeTracking()
$('live').onclick = () => watch('live', live.nearest())
function closeTracking() {
  for (const b of document.querySelectorAll('.aircontrols button')) {
    b.classList.remove('active')
    b.removeAttribute('aria-pressed')
  }
  reportEnded = ''
  mode = ''
  selected = null
  $('airpanel').hidden = $('radar').hidden = true
  $('flight').setAttribute('aria-expanded', 'false')
  lastView = ''
}
function watch(next, id, plane) {
  if (walking || drop || (next === 'live' && !id)) return
  reportEnded = ''
  mode = next
  selected = id || null
  $('airpanel').hidden = false
  for (const name of ['live', 'gateFlight']) {
    $(name).classList.toggle('active', mode === name)
    $(name).setAttribute('aria-pressed', name === mode)
  }
  if (mode === 'live') {
    zoom = outdoorSpan() / fit(21)
    pitch = 0.72
    yaw = 0.62
  } else {
    const available = board.available
    gatePlane = plane ?? available[gateIndex++ % available.length]
    if (!gatePlane) return closeTracking()
    followedFlight = gatePlane.userData.record?.flight
    zoom = outdoorSpan() / fit(13)
    yaw = gatePlane.rotation.y + 1.07
    pitch = 0.65
  }
  span = outdoorSpan() / zoom
  lastView = ''
}
$('home').onclick = async () => {
  const active = toggleMatches(homeToggle)
  closeTracking()
  if (walking || drop) stop()
  const session = ++viewSession
  if (active) {
    const previous = homeToggle.previous
    homeToggle = null
    if (!(await applySavedView(previous, session))) return
    toast('Previous view')
    return
  }
  const previous = captureView()
  reset()
  overviewToggle = null
  homeToggle = { previous, view: captureView() }
  toast('View reset')
}
let boardAt = -Infinity,
  radarAt = -Infinity,
  radarSelection
function airView(e, now) {
  if (now - boardAt >= 250) {
    board.update()
    boardAt = now
    world.field.syncFleet()
  }
  const available = board.available
  const atGate = available.length
  // A refresh may reuse the same mesh for a different departure.
  if (mode === 'gateFlight' && followedFlight) {
    const match = available.find(
      (p) => p.userData.record?.flight === followedFlight,
    )
    if (match) gatePlane = match
    else {
      closeTracking()
      reportEnded = followedFlight + ' · Gate update ended'
      $('airpanel').hidden = false
    }
  }
  const gateDisabled = !atGate
  if ($('gateFlight').disabled !== gateDisabled)
    $('gateFlight').disabled = gateDisabled
  if (radarSelection !== selected) {
    live.radar($('radar'), selected)
    radarSelection = selected
    radarAt = now
  } else if (selected && now - radarAt >= 100) {
    live.radar($('radar'), selected)
    radarAt = now
  }
  const n = live.count
  const label = n ? n + ' nearby' : atGate ? atGate + ' gates' : 'Traffic'
  if ($('flight').lastChild.textContent !== label)
    $('flight').lastChild.textContent = label
  if ($('airpanel').hidden) return
  if ($('flight').getAttribute('aria-expanded') !== 'true')
    $('flight').setAttribute('aria-expanded', 'true')
  const liveDisabled = !n
  if ($('live').disabled !== liveDisabled) $('live').disabled = liveDisabled
  let status = reportEnded
    ? reportEnded + ' · Choose another aircraft'
    : board.status + ' · ' + live.status
  if (mode === 'live') {
    if (e) {
      target.copy(e.model.position)
      target.y += world.field.group.position.y
      const p = e.model.position,
        c = cos(bearing),
        s = sin(bearing)
      const azimuth = Math.round(
        ((Math.atan2(p.x * c - p.z * s, -p.x * s - p.z * c) * 180) / pi + 360) %
          360,
      )
      const location =
        (Math.hypot(p.x, p.z) / 185.2).toFixed(1) +
        ' NM ' +
        ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][
          Math.round(azimuth / 45) % 8
        ] +
        ' of SIN · Track ' +
        Math.round(e.data.track ?? 0) +
        '°'
      if ($('airlocation').textContent !== location)
        $('airlocation').textContent = location

      status =
        e.name +
        ' · ' +
        (e.data.t || 'Aircraft') +
        ' · ' +
        (e.data.alt_baro === 'ground'
          ? 'Ground'
          : e.data.alt_baro.toLocaleString('en-US') + ' ft') +
        ' · ' +
        Math.round(e.data.gs ?? 0) +
        ' kt'
    } else if (selected) {
      closeTracking()
      reportEnded = 'Track ended'
      $('airpanel').hidden = false
      status = 'Track ended · Choose another aircraft'
    } else status = live.status
  } else if (mode === 'gateFlight') {
    target.copy(gatePlane.position)
    target.y += world.field.group.position.y + 0.45
    const record = gatePlane.userData.record
    const location =
      'Changi departures · ' + board.time + ' SGT · Position estimated'
    if ($('airlocation').textContent !== location)
      $('airlocation').textContent = location
    status =
      record.flight +
      ' → ' +
      record.to +
      ' · ' +
      record.gate +
      ' · ' +
      record.status +
      (record.type ? ' · ' + record.type : '')
    if (!gatePlane.visible) closeTracking()
  }
  $('airlocation').hidden =
    !selected && !(mode === 'gateFlight' && gatePlane?.userData.record)
  if ($('airStatus').textContent !== status) $('airStatus').textContent = status
}
const ray = new T.Raycaster()
function floor(e, y = 0) {
  ray.setFromCamera(
    {
      x: (e.clientX / innerWidth) * 2 - 1,
      y: 1 - (e.clientY / innerHeight) * 2,
    },
    camera,
  )
  return ray.ray.intersectPlane(new T.Plane(V(0, 1, 0), -y), V())
}
const pts = new Map(),
  dist = () => {
    let [a, b] = pts.values()
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }
const pitchTouch = touchPitch()
let pitchStart = null
function syncPitch() {
  const pair = pts.size === 2 ? [...pts.values()] : null
  if (pair?.every((p) => p.pointerType === 'touch')) {
    pitchTouch.start(pair)
    pitchStart = pair.map((p) => ({
      clientX: p.clientX,
      clientY: p.clientY,
    }))
  } else {
    pitchTouch.reset()
    pitchStart = null
  }
}
let origin, moved
const dragSamples = []
// Keep Safari from starting text selection during a long touch.
canvas.addEventListener('touchstart', (e) => e.preventDefault(), {
  passive: false,
})
lockPageGestures(document)
canvas.oncontextmenu = (e) => e.preventDefault()
function pan(dx, dy, immediate = true) {
  target.x -= dx * cos(yaw) + (dy * sin(yaw)) / sin(pitch)
  target.z -= -dx * sin(yaw) + (dy * cos(yaw)) / sin(pitch)
  if (immediate) focus.copy(target)
}

// Use the current span for each event. The camera can still show the
// previous frame when several wheel or touch events arrive together.
function zoomAt(factor, x, y, animate = false) {
  if (walking || mode) return scale(factor)
  fade.finish()
  target.copy(focus)
  zoom = outdoorSpan() / span
  scale(factor)
  const next = outdoorSpan() / zoom
  const delta = (next - span) / innerHeight
  pan((x - innerWidth / 2) * delta, (y - innerHeight / 2) * delta, !animate)
  if (!animate) span = next
}
canvas.onwheel = (e) => {
  taps.cancelPending()
  e.preventDefault()
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1
  zoomAt(Math.exp(-e.deltaY * unit * 0.002), e.clientX, e.clientY)
}

// Apply the two-finger pan, zoom and rotation together. Both touch points
// stay under the fingers.
function twoFinger(before, after) {
  const sp = sin(pitch)
  const cx = innerWidth / 2,
    cy = innerHeight / 2
  const plane = (p) => ({ x: p.clientX - cx, y: (p.clientY - cy) / sp })
  const a0 = plane(before[0]),
    b0 = plane(before[1]),
    a1 = plane(after[0]),
    b1 = plane(after[1])
  const v0x = b0.x - a0.x,
    v0y = b0.y - a0.y,
    v1x = b1.x - a1.x,
    v1y = b1.y - a1.y
  const l0 = Math.hypot(v0x, v0y),
    l1 = Math.hypot(v1x, v1y)
  if (l0 < 0.5 || l1 < 0.5) return
  const turn = Math.atan2(v0x * v1y - v0y * v1x, v0x * v1x + v0y * v1y)
  if (walking) {
    scale(l1 / l0)
    yaw += turn
    return
  }
  const current = outdoorSpan() / span
  const next = T.MathUtils.clamp(current * (l1 / l0), 0.78, outdoorSpan() / 2.5)
  const k = next / current
  const nextSpan = outdoorSpan() / next
  const c = cos(turn),
    s = sin(turn)
  fade.finish()
  span = nextSpan
  zoom = next
  yaw += turn
  target.copy(focus)
  pan(
    ((a1.x - k * (a0.x * c - a0.y * s)) * nextSpan) / innerHeight,
    ((a1.y - k * (a0.x * s + a0.y * c)) * sp * nextSpan) / innerHeight,
  )
}
mapLabels(document, canvas, () => moved, releasePointer)
const taps = tapZoom(selectMap, zoomAt)
// Do not apply a delayed tap after a control changes the view.
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.target !== canvas) taps.cancelPending()
  },
  true,
)
document.addEventListener('keydown', taps.cancelPending, true)
function canTapZoom(e) {
  return (
    (e.pointerType === 'touch' || e.pointerType === 'mouse') &&
    e.button === 0 &&
    !rotateGesture(e) &&
    e.target === canvas &&
    !mode &&
    !walking &&
    !drop
  )
}
canvas.onpointerdown = (e) => {
  taps.start(e, !pts.size && canTapZoom(e))
  if (e.target === canvas) canvas.setPointerCapture(e.pointerId)
  pts.set(e.pointerId, e)
  syncPitch()
  dragSamples.length = 0
  origin = e
  moved = pts.size > 1 || rotateGesture(e)
  if (walking && !world.lift && e.button === 0 && !e.shiftKey && !e.ctrlKey)
    aim = floor(e, world.avatar.position.y)
}
canvas.onpointermove = (e) => {
  let prev = pts.get(e.pointerId)
  if (!prev) return
  viewInput = true
  let dx = e.clientX - prev.clientX,
    dy = e.clientY - prev.clientY,
    multi = pts.size > 1,
    old = multi ? dist() : 0,
    before =
      pts.size === 2
        ? [...pts.values()].map((p) => ({
            clientX: p.clientX,
            clientY: p.clientY,
          }))
        : null
  pts.set(e.pointerId, e)
  const pair = pts.size === 2 ? [...pts.values()] : null
  const touches = !!pair?.every((p) => p.pointerType === 'touch')
  const pitchOn = touches && !walking && !mode
  const waiting = pitchOn && pitchTouch.pending
  const pitchMove = pitchOn ? pitchTouch.move(pair, e.timeStamp) : 0
  const rejected = waiting && !pitchTouch.pending && !pitchTouch.active
  if (Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) > 4)
    moved = true
  if (taps.move(e, moved)) return
  if (!multi && (rotateGesture(e) || rotateGesture(origin))) {
    fade.finish()
    moved = true
    dragSamples.length = 0
    yaw -= dx * 0.007
    pitch = T.MathUtils.clamp(pitch + dy * 0.006, 0.21, 1.52)
    aim = null
  } else if (multi || !walking) {
    if (multi && before && pair && !mode) {
      if (pitchTouch.active) {
        fade.finish()
        moved = true
        pitch = T.MathUtils.clamp(
          pitch + (pitchMove * 0.5 * pi) / 180,
          0.21,
          1.52,
        )
        aim = null
        return
      }
      if (pitchOn && pitchTouch.pending) {
        moved = true
        aim = null
        return
      }
      twoFinger(rejected && pitchStart ? pitchStart : before, pair)
      moved = true
      aim = null
      return
    }
    const distance = multi && dist()
    if (old && distance) {
      const [a, b] = pts.values()
      zoomAt(
        distance / old,
        (a.clientX + b.clientX - dx) / 2,
        (a.clientY + b.clientY - dy) / 2,
      )
    }
    const f = span / innerHeight / (multi ? 2 : 1)
    if (mode && multi) return
    if (mode && moved) return closeTracking()
    fade.finish()
    if (!walking) {
      if (!multi && !dragSamples.length) target.copy(focus)
      pan(dx * f, dy * f)
    }
    if (!walking && !multi && !reduced) {
      if (!dragSamples.length) dragSamples.push(prev)
      dragSamples.push(e)
      while (dragSamples[0].timeStamp < e.timeStamp - 80) dragSamples.shift()
    }
    aim = null
  } else if (walking) aim = floor(e, world.avatar.position.y)
}
function releasePointer(e) {
  if (!pts.delete(e.pointerId)) return
  syncPitch()
  aim = null
  if (moved && !mode && !walking && !reduced && e.type === 'pointerup') {
    const [dx, dy] = panGlide(dragSamples, e.timeStamp)
    pan((dx * span) / innerHeight, (dy * span) / innerHeight, false)
  }
  dragSamples.length = 0
}
canvas.onpointercancel = canvas.onpointerup = (e) => {
  releasePointer(e)
  if (taps.finish(e, moved) || mode) return
  if (moved || e.button !== 0 || e.type === 'pointercancel' || walking) return
  if (canTapZoom(e) && e.timeStamp - origin.timeStamp <= 300) taps.defer(e)
  else selectMap(e)
}
function selectMap(e) {
  if (mode || walking) return
  if (!drop && live.pick(e.clientX, e.clientY)) return
  if (!drop && span < 640) {
    const pixel = Math.min(30, Math.max(8, (innerHeight / span) * 1.8))
    let nearest = pixel,
      hit
    for (const plane of board.available) {
      if (!plane.visible || plane.scale.x < 0.08) continue
      const point = plane.position.clone()
      point.y += world.field.group.position.y + plane.scale.x * 1.15
      point.project(camera)
      const d = Math.hypot(
        ((point.x + 1) * innerWidth) / 2 - e.clientX,
        ((1 - point.y) * innerHeight) / 2 - e.clientY,
      )
      if (d < nearest) {
        nearest = d
        hit = plane
      }
    }
    if (hit) {
      watch('gateFlight', null, hit)
      return
    }
  }
  if (drop) {
    for (let m of [...world.decks].reverse()) {
      if (!m) continue
      let p = floor(e, m.group.position.y)
      if (m.contains(p.x, p.z) && placePlayer(p, 0.92, m.index)) return
    }
    $('hint').innerText = 'Choose an open floor tile'
  } else {
    let i = landmark((h) => floor(e, world.cut === 'Roof' ? h : world.y))
    if (i >= 0 && world.cut === 'Roof') visit(i)
    else if (span > 54 && world.cut !== 'Roof') {
      const p = floor(e, world.y)
      target.copy(p)
      zoom = outdoorSpan() / fit(27)
    } else indoor.clear()
  }
}
function placePlayer(p, r, index) {
  if (!world.place(p, r, index)) return false
  const shop = world.active.stores?.find(
    (s) =>
      s.title === p.title &&
      p.x >= s.l &&
      p.x <= s.r &&
      p.z >= s.t &&
      p.z <= s.b,
  )
  if (p.kind === 'stairs') yaw = world.faceEntrance(p) ?? yaw
  if (shop) {
    yaw = shop.door.a
    world.active.player.rotation.y = world.avatar.rotation.y = yaw + pi
  }
  walking = true
  drop = false
  aim = null
  indoor.clear()
  pitch = p.kind === 'stairs' ? 0.93 : 0.81
  zoom = outdoorSpan() / fit(p.kind === 'stairs' ? 3.64 : 4.75)
  target.copy(world.avatar.position)
  canvas.style.cursor = ''
  return true
}
function stop() {
  for (const b of $('levels').children) b.disabled = false
  if (world.active) target.y = world.active.group.position.y
  world.stop()
  walking = drop = false
  aim = null
  $('rides').replaceChildren()
  $('hint').innerText = ''
  canvas.style.cursor = ''
  target.y = world.y
  renderer.shadowMap.needsUpdate = true
}
$('levels').addEventListener('pointerenter', () => loadFloors(), {
  once: true,
})
$('person').onclick = async () => {
  closeTracking()
  if (walking || drop) {
    stop()
    return
  }
  if (
    indoor.selection &&
    placePlayer(indoor.selection, 6, indoor.selection.index)
  )
    return
  if (world.cut === 'Roof') {
    if (!(await slice('L2'))) return
    if (span > 160) {
      target.set(-4, world.y, -49)
      zoom = outdoorSpan() / fit(95)
    }
  }
  drop = true
  $('hint').innerText = 'Tap an open floor'
  canvas.style.cursor = 'crosshair'
}
$('board').onclick = () => world.board(!world.active.aboard)
const keys = new Set()
let openLift
function showLift() {
  if (world.lift) {
    world.cabin.rotation.y = yaw
    world.avatar.rotation.y = yaw
  }
  if (openLift === world.lift || (!openLift && !world.lift)) return
  openLift = world.lift
  keys.clear()
  aim = null
  if (!openLift) {
    $('liftPanel').close()
    return
  }
  $('liftName').textContent = places[world.active.index][0] + ' · ' + world.cut
  $('liftStops').replaceChildren()
  const choices = openLift.options
    .slice()
    .sort(
      (a, b) =>
        cuts.indexOf(levelName(a.q.level)) - cuts.indexOf(levelName(b.q.level)),
    )
  for (const link of choices) {
    const b = document.createElement('button')
    b.textContent =
      (link.q.index === world.active.index
        ? ''
        : places[link.q.index][0] + ' ') + levelName(link.q.level)
    b.onclick = () => world.exitLift(link)
    $('liftStops').append(b)
  }
  $('liftPanel').showModal()
}
$('liftPanel').oncancel = $('leaveLift').onclick = (e) => {
  e.preventDefault()
  world.exitLift()
}
window.onkeydown = (e) => {
  if (
    links.matches(':popover-open') ||
    hours.matches(':popover-open') ||
    document.querySelector('dialog').open ||
    world.lift
  )
    return
  if (walking && e.key.startsWith('Arrow')) e.preventDefault()
  keys.add(e.key.toLowerCase())
  if (e.key === 'Escape') {
    if (!$('airpanel').hidden) closeTracking()
    else if (walking || drop) $('person').click()
    else slice('Roof')
  }
}
window.onkeyup = (e) => keys.delete(e.key.toLowerCase())
window.onblur = () => keys.clear()
function fitRenderer() {
  renderer.setSize(innerWidth, innerHeight)
}
let resizing = 0
window.onresize = () => {
  fade.finish()
  if (resizing) return
  resizing = requestAnimationFrame(() => {
    resizing = 0
    fitRenderer()
    labelSizes.clear()
  })
}

let before = performance.now(),
  time = 0,
  lastMinute = -1
function drawScene(clock, paused, dt, speed, settled = true) {
  // Real sightlines through atria and around setbacks work with X-ray
  // switched off too. Only the active floor writes the X-ray stencil.
  // At far mobile views drop lower-floor overlays and cut mechanisms.
  const far = quality.coarse && span > FAR_VIEW
  // Skip view culling when the shadow map rebuilds, so offscreen casters
  // still contribute shadows to the visible frame.
  const cull = viewCuller && !renderer.shadowMap.needsUpdate
  if (cull) {
    syncViewCulling()
    viewCuller.update(camera, world.revision)
  }
  const exposed = []
  for (const { model } of world.lower) {
    if (far) break
    const { l, r, t, b } = model.extent
    const reach = (camera.right + camera.top / Math.sin(viewPitch)) * 1.06 + 5
    if (model.group.position.y < 0 && world.y > 0 && span > 48) continue
    if (
      focus.x < l - reach ||
      focus.x > r + reach ||
      focus.z < t - reach ||
      focus.z > b + reach
    )
      continue
    if (cull && model.group.userData.viewVisible === false) continue
    // An exposed lower floor should keep its travellers, luggage and
    // moving walks in sync even if it has never been selected.
    model.update(time, clock, paused ? 0 : dt)
    model.group.visible = true
    // A mezzanine may only cover a narrow band. Retain the actual
    // storey height outside that band, including glazing and signs.
    model.mesh.material.stencilRef = 0
    exposed.push(model)
  }
  if (renderer.shadowMap.needsUpdate) world.field.updateShadow()
  let restoreCull, previousAuto
  if (cull) {
    restoreCull = viewCuller.apply()
    scene.updateMatrixWorld()
    previousAuto = scene.matrixWorldAutoUpdate
    scene.matrixWorldAutoUpdate = false
  }
  try {
    renderer.render(scene, camera)
    for (const model of exposed) {
      model.group.visible = false
      model.mesh.material.stencilRef = 2
    }
    if (xray && world.lower.length && settled) drawLower(camera, world)
    // Draw the exposed mechanism on both cut faces. The group, material
    // and tread positions stay identical when crossing the floor plane.
    // Lower flights seen through a real atrium are full colour. Leave
    // the depth buffer intact so floors and kerbs still occlude them.
    const lowerFlights = new Set()
    for (const model of exposed)
      for (const link of model.links) {
        if (!link.up) continue
        const bank = world.bankFor(link)
        if (world.visibleBanks.has(bank) || lowerFlights.has(bank)) continue
        if (cull && bank.group.userData.viewVisible === false) continue
        lowerFlights.add(bank)
        if (
          settled &&
          !paused &&
          span < 85 &&
          bank.group.position.distanceTo(focus) < span * 2 + bank.run
        )
          bank.update(bank.belt + bank.speed * dt * speed)
        bank.cutHeight.value = -100
        bank.group.visible = true
      }
    // Keep escalators visible on coarse pointers during a gesture. Freeze
    // the tread update instead of dropping the whole layer pass.
    if (!far && (world.visibleBanks.size || lowerFlights.size)) {
      renderer.autoClear = false
      camera.layers.set(2)
      renderer.render(scene, camera)
      camera.layers.set(0)
      renderer.autoClear = true
    }
    for (const bank of lowerFlights) bank.group.visible = false
    if (
      settled &&
      !far &&
      (!cull || world.field.ground.userData.viewVisible !== false)
    )
      world.field.land.drawGhost(renderer, camera)
    // Keep the traveller legible behind railings and shop walls at low angles.
    if (walking) {
      renderer.autoClear = false
      renderer.clearDepth()
      camera.layers.set(1)
      renderer.render(scene, camera)
      camera.layers.set(0)
      renderer.autoClear = true
    }
  } finally {
    if (cull) {
      scene.matrixWorldAutoUpdate = previousAuto
      restoreCull()
    }
    for (const model of exposed) {
      model.group.visible = false
      model.mesh.material.stencilRef = 2
    }
  }
}
let lastBuilding,
  lastCut,
  pausedAt,
  pausedRevision,
  lastShadowMinute = -1
function render(now) {
  const idle =
    quality.coarse && !mode && $('airpanel').hidden && !walking && !drop
  if (
    lastMinute !== -1 &&
    now - before < 1000 / (idle ? 30 : 45) &&
    !walking &&
    !fade.active &&
    !viewInput &&
    !zooming
  ) {
    requestAnimationFrame(render)
    return
  }
  const input = viewInput
  let dt = T.MathUtils.clamp((now - before) * 0.001, 0, 0.1)
  viewInput = false
  before = now
  const { paused, speed, timestamp } = simulation
  const liveCount = live.count
  const clock = singaporeMinutes(timestamp)
  if (!paused) time += dt * speed
  let minute = Math.floor(timestamp / 60000)
  const newMinute = minute !== lastMinute
  if (newMinute) {
    lastMinute = minute
    const light = sunlight(timestamp, bearing)
    setSun(light)
    if (light.night > 0) bakeDeferredLampMaps(world.group)
    world.field.updateShadow()
    // With no direct sunlight, the shadow map has no effect on the scene.
    sun.shadow.autoUpdate = light.direct > 0
    for (const material of lightMaterials) material.visible = light.night > 0
    const palette = skyPalette(light)
    sky.color.copy(palette.sky)
    sky.groundColor.copy(palette.ground)
    sky.intensity = palette.ambient
    sun.color.copy(palette.sun)
    sun.intensity = palette.intensity
    sun.shadow.intensity = palette.shadow
    document.body.classList.toggle('dark', light.daylight < 0.5)
    document.documentElement.style.setProperty('--golden', light.warmth)
    sunOffset.copy(light.direction).multiplyScalar(390)
    // A 20x clock crosses a simulated minute every 3 seconds. Rebuild
    // the 2048px shadow map less often so time-lapse does not cost 20
    // shadow passes per real minute.
    const stride = speed > 5 ? Math.max(1, Math.round(speed / 5)) : 1
    if (minute < lastShadowMinute || minute - lastShadowMinute >= stride) {
      renderer.shadowMap.needsUpdate = true
      lastShadowMinute = minute
    }
    document.documentElement.style.setProperty('--night', 1 - light.daylight)
    const splash = document.getElementById('loading')
    const wasLoading = document.documentElement.classList.contains('loading')
    document.documentElement.classList.remove('loading')
    if (wasLoading && splash) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches)
        splash.hidden = true
      else setTimeout(() => (splash.hidden = true), 500)
    }
    applyPageColor(light)
    if (hours.matches(':popover-open')) markHour()
    $('time').innerHTML =
      String(Math.floor(clock / 60)).padStart(2, '0') +
      ':' +
      String(Math.floor(clock) % 60).padStart(2, '0') +
      ' <b>SGT</b>'
  }
  // A paused, static view needs no more work. Keep only a cheap RAF check
  // so a later input, floor change or live report can wake the scene.
  if (
    paused &&
    !newMinute &&
    !walking &&
    !drop &&
    !fade.active &&
    !viewInput &&
    !zooming &&
    !mode &&
    !selected &&
    $('airpanel').hidden &&
    liveCount === 0 &&
    !capture &&
    !renderer.shadowMap.needsUpdate &&
    revision === pausedRevision &&
    focus.equals(target) &&
    lastView ===
      frameSignature({
        revision,
        liveCount,
        fadeActive: fade.active,
        span,
        walking,
        drop,
        avatarYaw: world.avatar.rotation.y,
        yaw,
        pitch,
        viewYaw,
        viewPitch,
        zoom,
        width: innerWidth,
        height: innerHeight,
        labels,
        focus,
      })
  ) {
    requestAnimationFrame(render)
    return
  }
  const here = !walking && span < 72 ? floorContext(focus) : -1
  if (here !== lastBuilding || world.cut !== lastCut) {
    lastBuilding = here
    lastCut = world.cut
    for (const b of $('levels').children) {
      const label = b.textContent
      const relevant =
        here === 5
          ? label === 'L2' || label === 'L3'
          : levels[here]?.some((l) => levelName(l) === label)
      b.classList.toggle(
        'other',
        here >= 0 && label !== 'Roof' && label !== world.cut && !relevant,
      )
    }
  }
  if (walking) {
    let held = (a, b) => Number(keys.has(a) || keys.has(b)),
      x = held('d', 'arrowright') - held('a', 'arrowleft'),
      z = held('s', 'arrowdown') - held('w', 'arrowup')
    let v = V(x * cos(yaw) + z * sin(yaw), 0, z * cos(yaw) - x * sin(yaw))
    if (aim && pts.size === 1) {
      let e = pts.values().next().value
      aim = floor(e, world.avatar.position.y)
      v.copy(aim).sub(world.avatar.position)
      v.y = 0
      if (v.length() < 0.25) v.setScalar(0)
    }
    let hint = world.move(v.normalize(), dt, keys.has('shift'))
    if ($('hint').textContent !== hint) $('hint').textContent = hint
    target.copy(world.avatar.position)
    target.y += 0.18
    const nearby = world.rides()
    for (const b of $('levels').children) {
      const label = b.textContent
      const disabled =
        label !== world.cut &&
        label !== 'Roof' &&
        !nearby.some((r) => levelName(r.q.level) === label)
      if (b.disabled !== disabled) b.disabled = disabled
    }
    const rides = nearby.filter(
      (r) => !r.lift || r === nearby.find((a) => a.lift),
    )
    const key = rides.map((r) => r.q.level + r.p.x + r.p.z).join(',')
    if (
      $('rides').dataset.key !== key ||
      $('rides').children.length !== rides.length
    ) {
      $('rides').dataset.key = key
      $('rides').replaceChildren()
      for (const r of rides) {
        let b = document.createElement('button')
        b.textContent = r.lift
          ? 'Enter lift'
          : r.title || (r.up ? '↑ ' : '↓ ') + levelName(r.q.level)
        b.onclick = () => world.travel(r)
        $('rides').append(b)
      }
    }
  }
  showLift()
  if (revision !== world.revision) refresh()
  const person = $('person')
  const caption = walking
    ? 'Stop walking'
    : drop
      ? 'Cancel'
      : indoor.selection
        ? 'Start here'
        : 'Drop a traveller'
  if (person.getAttribute('aria-label') !== caption)
    person.setAttribute('aria-label', caption)
  const pressed = String(walking || drop)
  if (person.getAttribute('aria-pressed') !== pressed)
    person.setAttribute('aria-pressed', pressed)
  $('board').hidden = !(
    walking &&
    !world.ride &&
    (world.active.atGate || world.active.aboard)
  )
  let boardLabel = world.active?.aboard ? 'Exit plane' : 'Board'
  if ($('board').textContent !== boardLabel) $('board').textContent = boardLabel
  $('hint').hidden =
    $('rides').children.length > 0 || (!$('board').hidden && innerWidth < 680)
  $('walk').hidden = !!world.lift || (!walking && !drop)
  document.querySelector('footer').hidden = walking || drop
  document
    .querySelector('header')
    .classList.toggle('overview', world.cut === 'Roof' && span > 240 && !mode)
  $('levels').inert = !!world.ride
  const subtitle = walking
    ? places[world.active.index][0] +
      ' · ' +
      (world.ride ? world.cut : levelName(world.active.level))
    : mode === 'live'
      ? selected
        ? 'Live · ADS-B'
        : live.status
      : mode === 'gateFlight'
        ? 'Stand ' + gatePlane.name
        : 'Singapore  ·  SIN'
  const small = document.querySelector('header small')
  if (small.textContent !== subtitle) small.textContent = subtitle
  world.field.railCutaway(
    walking &&
      world.active.index !== 4 &&
      !world.ride?.path &&
      span < 11 &&
      !atStation(focus.x, focus.z),
  )
  const e = live.update(
    span,
    selected,
    showLive && !walking && !drop,
    world.field.group.position.y,
  )
  // Keep live reports and camera controls active when the clock stops.
  // Update the model again when the time, floor or traveller changes.
  if (
    !paused ||
    walking ||
    fade.active ||
    timestamp !== pausedAt ||
    revision !== pausedRevision
  ) {
    // Pause tread motion while a coarse-pointer gesture moves the view.
    const hold =
      quality.coarse &&
      (input || fade.active || zooming || walking || !focus.equals(target))
    world.update(
      time,
      clock,
      paused || hold ? 0 : dt,
      focus,
      span,
      speed,
      timestamp / 1000,
    )
    pausedAt = paused && !walking ? timestamp : undefined
    pausedRevision = revision
  }
  let aspect = innerWidth / innerHeight
  airView(e, now)
  let dest = outdoorSpan() / zoom
  if (world.ride?.path || world.ride?.road)
    dest = fit(world.ride.path ? 14 : 42)
  const ease = reduced ? 1 : 1 - Math.exp(-dt * 11)
  if (walking || mode) fade.finish()
  if (fade.active) {
    const frame = fade.step(dt, focus, target, dest, yaw, pitch)
    span = frame.span
    viewYaw = frame.yaw
    viewPitch = frame.pitch
  } else {
    viewYaw = yaw
    viewPitch = pitch
    const zoomEase =
      reduced || !focus.equals(target) ? ease : 1 - Math.exp(-dt * 23)
    span += (dest - span) * zoomEase
    if (Math.abs(span - dest) < 0.001) span = dest
    focus.lerp(target, mode ? 1 : ease)
    if (focus.distanceTo(target) < 0.0005) focus.copy(target)
  }
  zooming = span !== dest
  zoomDirection = dest < span ? -1 : dest > span ? 1 : 0
  if (!walking && !mode) syncHash(now)
  $('labels').hidden =
    span > 850 ||
    !!mode ||
    !labels ||
    walking ||
    drop ||
    (world.cut !== 'Roof' && span < 73)
  const r = Math.max(
    11,
    Math.min(345, 2 ** Math.ceil(Math.log2(span * Math.max(1, aspect) * 0.8))),
  )
  const moving = input || fade.active || zooming || !focus.equals(target)
  // Start lower-floor work when a zoom starts, so the cost overlaps the
  // gesture. Do not build them for an untouched far view.
  if (
    quality.coarse &&
    !walking &&
    ((!fade.active && zooming && dest < span && dest <= FAR_VIEW) ||
      (!moving && span <= FAR_VIEW))
  )
    buildLower()
  const busy = !walking && moving
  const settled = !quality.coarse || !(moving || walking)
  const stale = shadowRadius !== r || shadowAt.distanceTo(focus) > r * 0.25
  // Keep the shadow map still during a gesture. Rebuild it when the view
  // settles, or when a floor or light change asks for a new shadow pass.
  if (busy) {
    if (stale) shadowDirty = true
  } else if (stale || shadowDirty || renderer.shadowMap.needsUpdate) {
    shadowDirty = false
    shadowRadius = r
    shadowAt.copy(focus)
    sun.target.position.copy(focus)
    sun.position.copy(sunOffset).add(focus)
    Object.assign(sun.shadow.camera, {
      left: -r,
      right: r,
      top: r,
      bottom: -r,
    })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.radius = T.MathUtils.clamp(2 + 54 / r, 2.2, 5)
    sun.shadow.normalBias = Math.min(0.075, r * 0.00056)
    sun.shadow.bias = -Math.min(0.00018, r * 0.000001)
    renderer.shadowMap.needsUpdate = true
  }
  camera.left = -(camera.right = (span * aspect) / 2)
  camera.bottom = -(camera.top = span / 2)
  const distance = Math.max(400, span * 1.5)
  // Keep depth precision for the thin floor finishes at walking zoom.
  const extent = Math.max(80, span * 4)
  camera.near = Math.max(0.1, distance - extent)
  camera.far = distance + Math.max(130, extent)
  camera.updateProjectionMatrix()

  camera.position
    .set(
      sin(viewYaw) * cos(viewPitch),
      sin(viewPitch),
      cos(viewYaw) * cos(viewPitch),
    )
    .multiplyScalar(distance)
    .add(focus)
  camera.lookAt(focus)
  let view = frameSignature({
    revision,
    liveCount,
    fadeActive: fade.active,
    span,
    walking,
    drop,
    avatarYaw: world.avatar.rotation.y,
    yaw,
    pitch,
    viewYaw,
    viewPitch,
    zoom,
    width: innerWidth,
    height: innerHeight,
    labels,
    focus,
  })
  let changed = lastView !== view
  lastView = view
  updateStaticCulling(culling, span, innerHeight)
  syncRoofInterior(span, focus)
  updateInteriorLod(span, focus)
  updateExteriorDetail(
    exteriorDetail,
    world.cut !== 'Roof' && span < 220 && (quality.coarse || walking),
  )
  updateExteriorDetail(
    farDetail,
    world.cut !== 'Roof' && quality.coarse && span > FAR_VIEW,
  )
  if (
    fade.active ||
    !paused ||
    (liveCount && !walking) ||
    changed ||
    renderer.shadowMap.needsUpdate ||
    capture
  ) {
    if (capture && imageSize.value) {
      wallpaper(
        renderer,
        camera,
        viewPitch,
        imageSize.value === 'screen' ? screenSize : imageSize.value,
        () => drawScene(clock, true, 0, speed),
        capture,
      )
    }
    drawScene(clock, paused, dt, speed, settled)
    if (capture) capture()
  }
  live.project(camera, selected, labels && span >= 24)
  labelGates()
  $('north').firstChild.style.transform =
    'rotate(' + (bearing - viewYaw) + 'rad)'
  indoor.draw(
    camera,
    view,
    viewYaw,
    viewPitch,
    focus,
    span,
    labels && !mode && !world.active?.aboard && !world.ride,
    walking,
    drop,
  )
  if (!$('labels').hidden && changed) {
    const projected = labelList
      .filter(({ b, outdoor }) => {
        b.hidden = outdoor && span < 32
        return !b.hidden
      })
      .map(({ b, p }) => {
        const v = labelPoint.copy(p).project(camera)
        let size = labelSizes.get(b)
        if (!size) {
          size = { half: b.offsetWidth / 2, h: b.offsetHeight }
          labelSizes.set(b, size)
        }
        return {
          b,
          x: ((v.x + 1) * innerWidth) / 2,
          y: ((1 - v.y) * innerHeight) / 2 - 6,
          half: size.half,
          h: size.h,
        }
      })
    for (const { b, x, y, bottom } of placeLabels(projected)) {
      b.style.setProperty('--stem', y - bottom + 'px')
      b.style.transform =
        'translate(-50%,-100%) translate(' + x + 'px,' + bottom + 'px)'
    }
  }
  requestAnimationFrame(render)
}

async function restoreView() {
  homeToggle = overviewToggle = null
  viewSession++
  const view = readHash(location.hash)
  if (!view && location.hash) return
  closeTracking()
  if (!view) reset()
  else {
    if (walking || drop) stop()
    if (world.cut !== view.level && !(await slice(view.level))) return
    if (view.timestamp !== undefined) {
      simulation.setTimestamp(view.timestamp)
      play()
      const params = new URLSearchParams(location.hash.slice(1))
      for (const name of [...params.keys()])
        if (name.toLowerCase() === 't') params.delete(name)
      history.replaceState(history.state, '', '#' + params)
    }
    target.set(view.x, view.y, view.z)
    yaw = view.yaw
    pitch = view.pitch
    zoom = outdoorSpan() / view.span
  }
  fade.finish()
  focus.copy(target)
  span = outdoorSpan() / zoom
}

const links = $('links')
const preview = $('preview')
const imageButton = $('shareImage')
let capture,
  shareSession = 0,
  previewURL = ''
for (const [button, field] of [
  [$('shareSite'), $('siteURL')],
  [$('shareView'), $('viewURL')],
]) {
  field.onclick = () => field.select()
  button.onclick = () => copyLink(field.value)
}

async function copyLink(url) {
  links.hidePopover()
  try {
    await navigator.clipboard.writeText(url)
    toast('Link copied')
    return
  } catch {
    // The browser can block clipboard access.
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: document.title, url })
      return
    } catch (error) {
      if (error.name === 'AbortError') return
    }
  }
  window.prompt('Copy link', url)
}
const imageSize = $('imageSize')
const includeTime = $('shareTime')
let screenSize
imageSize.onchange = () => prepareShare(true, true)
includeTime.onchange = () => {
  if (links.matches(':popover-open')) prepareShare(true, true)
}
links.onbeforetoggle = ({ newState }) => {
  if (newState === 'open') includeTime.checked = false
  prepareShare(newState === 'open')
}
function clearPreview() {
  if (previewURL) URL.revokeObjectURL(previewURL)
  previewURL = ''
  preview.hidden = true
  preview.removeAttribute('src')
}
function prepareShare(open, keep = false) {
  const session = ++shareSession
  capture = null
  imageButton.onclick = null
  $('shareView').disabled = true
  imageButton.disabled = true
  imageButton.textContent = 'Preparing image…'
  if (!keep) clearPreview()
  if (!open) return

  imageSize.options[0].textContent = `Current view · ${canvas.width} × ${canvas.height}`
  const width = Math.round(screen.width * devicePixelRatio)
  const height = Math.round(screen.height * devicePixelRatio)
  screenSize = `${width}x${height}`
  $('screenSize').textContent = `Current screen · ${width} × ${height}`
  const link = new URL(location.href)
  link.hash = ''
  $('siteURL').value = link.href
  // Copy the frame before WebGL clears its drawing buffer.
  capture = () => {
    link.hash = currentHash(
      includeTime.checked ? simulation.timestamp : undefined,
    )
    $('viewURL').value = link.href
    $('shareView').disabled = false
    capture = null
    const output = mapImage(canvas, preview)
    output.toBlob(async (blob) => {
      if (session !== shareSession) return
      if (!blob) {
        clearPreview()
        imageButton.textContent = 'Image unavailable'
        return
      }
      const url = URL.createObjectURL(blob)
      const image = new Image()
      image.src = url
      try {
        await image.decode()
      } catch {
        // Show the image even when the browser cannot decode it early.
      }
      if (session !== shareSession) {
        URL.revokeObjectURL(url)
        return
      }
      const old = previewURL
      previewURL = url
      preview.src = url
      preview.hidden = false
      if (old) URL.revokeObjectURL(old)
      const download = document.createElement('a')
      const name = 'mini-changi-airport.png'
      if ('download' in download) {
        download.href = preview.src
        download.download = name
        imageButton.textContent = 'Download image'
        imageButton.onclick = () => download.click()
      } else {
        const data = { files: [new File([blob], name, { type: blob.type })] }
        if (!navigator.share || !navigator.canShare?.(data)) {
          imageButton.textContent = 'Download unavailable'
          return
        }
        imageButton.textContent = 'Share image'
        imageButton.onclick = async () => {
          try {
            await navigator.share(data)
          } catch (error) {
            if (error.name !== 'AbortError') toast('Cannot share image')
          }
        }
      }
      imageButton.disabled = false
    })
  }
}

function currentHash(timestamp) {
  return mapHash(
    focus,
    span,
    viewYaw,
    viewPitch,
    world.cut,
    location.hash,
    timestamp,
  )
}

let hashX = NaN,
  hashY = NaN,
  hashZ = NaN,
  hashSpan = NaN,
  hashYaw = NaN,
  hashPitch = NaN,
  hashCut
let hashDue = Infinity
function syncHash(now) {
  if (
    hashX !== focus.x ||
    hashY !== focus.y ||
    hashZ !== focus.z ||
    hashSpan !== span ||
    hashYaw !== viewYaw ||
    hashPitch !== viewPitch ||
    hashCut !== world.cut
  ) {
    hashX = focus.x
    hashY = focus.y
    hashZ = focus.z
    hashSpan = span
    hashYaw = viewYaw
    hashPitch = viewPitch
    hashCut = world.cut
    hashDue = now + 250
  }
  if (now < hashDue) return
  hashDue = Infinity
  const hash = currentHash()
  if (location.hash !== hash) history.replaceState(history.state, '', hash)
}
// Wait for the links started during model assembly. Do not hold the page
// forever when a driver never reports a program as ready.
await Promise.race([
  Promise.all(warmups),
  new Promise((resolve) => setTimeout(resolve, quality.coarse ? 1200 : 3000)),
])
if (location.hash) await restoreView()
window.addEventListener('hashchange', restoreView)
requestAnimationFrame(render)
// Load floor plans after the first frame, or sooner when the user asks for
// them. Do not compete with start-up on a slow connection.
function loadFloors() {
  preloadFloors()
    .then(() => {
      labelLevels()
      lastBuilding = undefined
    })
    .catch(() => {})
}
$('query').addEventListener(
  'focus',
  () => {
    loadDirectory()
      .then(() => {
        labelLevels()
        lastBuilding = undefined
      })
      .catch(() => {})
  },
  { once: true },
)
$('levels').addEventListener('pointerdown', loadFloors, { once: true })
if (window.requestIdleCallback)
  requestIdleCallback(loadFloors, { timeout: 4000 })
else setTimeout(loadFloors, 2500)
if (quality.coarse)
  if (window.requestIdleCallback)
    requestIdleCallback(prewarmFloorTextures, { timeout: 5000 })
  else setTimeout(prewarmFloorTextures, 3000)
document.fonts?.ready.then(() => labelSizes.clear())
