import { exhibits, dinosaurViews } from './connector.js'
import { zones, traceZone } from './carpet.js'
import { address } from './access.js'
import { drives } from './basement.js'
import { vortexView } from './vortex.js'
import { V, sin, cos } from './kit.js'
import { stablePins } from './map-input.js'
import { directory, liftStops, markerPosition } from './inside.js'
import { escalatorDirection, loadDirectory } from './directory.js'

const paths = {
  up: 'M5 19 19 5M6 5h13v13',
  down: 'M5 5l14 14M6 19h13V6',
  both: 'M3 14 14 3M5 3h9v9M21 10 10 21M19 21h-9v-9',
  lift: 'M7 20V4M2 9l5-5 5 5M17 4v16M12 15l5 5 5-5',
}
const descriptions = {
  up: 'Escalator up',
  down: 'Escalator down',
  both: 'Escalators up and down',
  lift: 'Lift',
}
const $ = (id) => document.getElementById(id)
const query = $('query'),
  results = $('results'),
  mini = $('mini').querySelector('canvas')
// Search the cutaway without adding a vehicle lane to pedestrian POIs.
const service = drives.find((d) => d.service)
const searchExtras = [
  ...[...exhibits, ...dinosaurViews].map((p) => ({
    ...p,
    level: 'outdoors',
    kind: 'fun',
  })),
  {
    title: 'T3 car park tunnel',
    area: 'Arrival Drive',
    kind: 'road',
    level: 't3.b1',
    index: 2,
    x: service.trace[0].x,
    z: service.trace[0].z,
  },
]
const priority = [
  'fun',
  'gate',
  'train',
  'stairs',
  'row',
  'food',
  'retail',
  'lounge',
  'baggage',
  'wc',
  'lift',
  'poi',
  'security',
]
const rank = (p) =>
  priority.indexOf(p.kind) < 0 ? 20 : priority.indexOf(p.kind)
export function guide(locate, pan) {
  let model,
    selected,
    markers = [],
    pool = [],
    visiblePins = new Set(),
    previous = '',
    decks,
    stairs,
    transform
  function choose(p) {
    query.value = ''
    query.blur()
    results.hidden = true
    locate(p)
    selected = p.level === 'outdoors' ? null : p
    previous = ''
  }
  function suggestions() {
    if (!directory.length) {
      loadDirectory()
        .then(() => {
          if (!results.hidden) suggestions()
        })
        .catch(() => {
          results.textContent = 'Search unavailable'
          results.hidden = false
        })
      results.textContent = 'Loading places…'
      results.hidden = false
      return
    }
    const searchPlaces = [...directory, ...searchExtras]
    let term = query.value.toLowerCase().trim()
    let matches = searchPlaces.filter((p) =>
      term
        ? term
            .split(/\s+/)
            .every((s) =>
              [p.title, p.keywords, p.level.replace('.', ' '), p.area]
                .join(' ')
                .toLowerCase()
                .includes(s),
            )
        : (!model.length || model.includes(p.level)) &&
          ['fun', 'gate', 'stairs', 'food', 'train', 'retail'].includes(p.kind),
    )
    const score = (p) =>
      (p.alias === term ? -100 : 0) +
      (p.kind === 'stairs' && !stairs.has(p) ? 10 : 0) +
      (p.kind === 'lift' && !liftStops.has(p) ? 200 : 0) +
      (model.includes(p.level) ? 0 : 15) -
      ((p.title.toLowerCase() + ' ' + p.level.replace('.', ' ')).startsWith(
        term,
      )
        ? 60
        : 0) +
      rank(p) -
      (p.title.toLowerCase() === term ? 100 : 0) -
      (term && p.title.toLowerCase().startsWith(term) ? 30 : 0)
    matches.sort((a, b) => score(a) - score(b))
    results.replaceChildren()
    for (let p of matches.slice(0, 100)) {
      let b = document.createElement('button'),
        s = document.createElement('span')
      b.textContent = p.title
      s.textContent =
        p.level.replace('.', ' · ').toUpperCase() +
        (p.area ? ' · ' + p.area : '')
      b.append(s)
      b.onclick = () => choose(p)
      results.append(b)
    }
    if (!matches.length) results.textContent = 'No matches'
    results.hidden = false
  }
  query.onfocus = query.oninput = suggestions
  query.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      query.blur()
      results.hidden = true
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const first = () => results.querySelector('button')?.click()
      if (!directory.length)
        loadDirectory()
          .then(() => {
            suggestions()
            first()
          })
          .catch(() => {})
      else first()
    }
  }
  document.addEventListener('pointerdown', (e) => {
    if (!$('find').contains(e.target)) results.hidden = true
  })
  $('find').onfocusout = (e) => {
    if (!$('find').contains(e.relatedTarget)) results.hidden = true
  }
  const areaLabels = []
  function set(next) {
    for (const { label } of areaLabels) label.remove()
    areaLabels.length = 0
    decks = next.filter((m) => m?.bases)
    model = decks.map((m) => m.level)
    previous = ''
    selected = null
    visiblePins.clear()
    markers = decks.flatMap((m) => m.points).sort((a, b) => rank(a) - rank(b))
    for (const p of markers) {
      if (p.kind !== 'immigration' || !p.level.endsWith('.l2')) continue
      const deck = decks.find((m) => m.level === p.level)
      for (const offset of [-2.1, 2.1]) {
        // Keep the T1 public label clear of the lift.
        const x = p.x + (p.index ? offset : offset > 0 ? 0.6 : 0)
        const z = p.z + (p.index ? 0 : offset)
        const label = document.createElement('span')
        label.textContent = address(p.level, x, z)
        label.className = 'areaLabel ' + label.textContent.toLowerCase()
        $('pins').append(label)
        areaLabels.push({ label, deck, x, z })
      }
    }
    stairs = new Set(decks.flatMap((m) => m.links.map((a) => a.p)))
    results.hidden = true
    query.value = ''
  }
  function drawMini(yaw, pitch, focus, span) {
    if (!mini.offsetWidth || !decks.length) return
    let c = mini.getContext('2d')
    const deck = decks.reduce((a, b) => {
      const dist = (m) =>
        Math.hypot(
          Math.max(0, Math.abs(focus.x - m.extent.x) - m.extent.w / 2),
          Math.max(0, Math.abs(focus.z - m.extent.z) - m.extent.d / 2),
        )
      return dist(a) < dist(b) ? a : b
    })
    const { w, d, x, z } = deck.extent
    let ratio = Math.min(
      334 / (w * Math.abs(cos(yaw)) + d * Math.abs(sin(yaw))),
      190 / (d * Math.abs(cos(yaw)) + w * Math.abs(sin(yaw))),
    )
    c.resetTransform()
    c.clearRect(0, 0, 360, 218)
    c.translate(180, 109)
    c.scale(ratio, ratio)
    c.rotate(yaw)
    c.translate(-x, -z)
    const areas = zones(deck.level)
    c.save()
    c.beginPath()
    for (let { p } of deck.bases) {
      c.moveTo(...p[0])
      for (let [x, z] of p) c.lineTo(x, z)
      c.closePath()
    }
    c.fillStyle = areas.length ? '#edc39a' : '#a4c4d4'
    c.fill()
    c.clip()
    c.fillStyle = '#a79ace'
    for (const rings of areas) traceZone(c, rings)
    c.restore()
    let p = c.getTransform().transformPoint({ x: focus.x, y: focus.z })
    transform = c.getTransform().inverse()
    c.resetTransform()
    let a = (span * ratio * innerWidth) / innerHeight,
      b = (span * ratio) / sin(pitch)
    c.strokeStyle = '#1476e4'
    c.lineWidth = 3
    c.fillStyle = '#1684ff27'
    c.fillRect(p.x - a / 2, p.y - b / 2, a, b)
    c.strokeRect(p.x - a / 2, p.y - b / 2, a, b)
    c.beginPath()
    c.arc(p.x, p.y, 6, 0, Math.PI * 2)
    c.fillStyle = '#1476e4'
    c.fill()
  }
  mini.onclick = (e) => {
    if (!transform) return
    let pt = transform.transformPoint({
      x: (e.offsetX * 360) / mini.offsetWidth,
      y: (e.offsetY * 218) / mini.offsetHeight,
    })
    pan(pt.x, pt.y)
  }
  function draw(camera, view, yaw, pitch, focus, span, labels, walking, drop) {
    let state = [view, labels, walking, drop].join('|')
    if (previous === state) return
    previous = state
    $('mini').hidden = walking || span > 55 || !decks.length
    $('pins').hidden = drop || !labels || !decks.length || span > 72
    $('find').hidden = walking || drop

    drawMini(yaw, pitch, focus, span)
    if ($('pins').hidden) return
    const nextPins = new Set()
    let used = [],
      n = 0,
      px = innerHeight / span
    const ordered = selected
      ? [selected, ...markers.filter((p) => p !== selected)]
      : markers
    const candidates = stablePins(ordered, visiblePins, selected)
    for (let p of candidates) {
      let chosen = p === selected
      if (
        !chosen &&
        selected &&
        Math.hypot(p.x - selected.x, p.z - selected.z) <
          (/Vortex/.test(selected.title) ? 3.8 : 1.05)
      )
        continue
      if (!chosen && p.kind === 'lift' && !liftStops.has(p)) continue
      if (!chosen && p.kind === 'stairs' && !stairs.has(p)) continue
      if (
        !chosen &&
        ((walking &&
          !['gate', 'fun', 'stairs', 'train', 'lift'].includes(p.kind)) ||
          (px < 14 && rank(p) > 2) ||
          (px < 31 && rank(p) > 4) ||
          (px < 56 && rank(p) > 7))
      )
        continue
      // The passenger map places each facility label. Keep that position
      // when several labels share one fitted room.
      const room = markerPosition(
        p,
        decks.find((m) => m.level === p.level),
      )
      const anchor = room.pins?.length > 1 ? p : room
      let v = V(anchor.x, 0, anchor.z + (p.title === 'Petalclouds' ? 8.91 : 0))
      v.y = /Rain Vortex/i.test(p.title)
        ? vortexView(p.level).label
        : decks.find((m) => m.index === p.index).group.position.y +
          (p.kind === 'fun' ? 1.34 : 0.5)
      if (p.title === 'The Wonderfall') v.y += 0.27
      v.project(camera)
      // Keep fractional positions so a pan cannot change the gap between pins.
      const x = ((v.x + 1) * innerWidth) / 2,
        y = ((1 - v.y) * innerHeight) / 2 - 22
      if (
        !chosen &&
        innerWidth > 720 &&
        (x < 85 || x > innerWidth - 85 || (x < 370 && y < 154))
      )
        continue
      // The lift and toilets are behind the display. Avoid projecting their
      // pins across the screen when viewed from the departure hall.
      if (
        !chosen &&
        p.level === 't2.l2' &&
        camera.position.x < 8.54 &&
        p.x > 8.54 &&
        Math.hypot(p.x - 8.54, p.z + 5.37) < 1.27
      )
        continue
      let title = p.title.replace(/^Gate /, '').replace('Check-in Row ', 'Row ')
      if (!chosen && p.kind === 'lift' && !liftStops.has(p)) continue
      if (chosen && p.area) title += ' · ' + p.area
      let icon
      if (!chosen && p.kind === 'stairs') icon = escalatorDirection(p)
      if (!chosen && p.kind === 'lift') icon = 'lift'
      if (
        !chosen &&
        walking &&
        Math.hypot(x - innerWidth / 2, y - innerHeight / 2) < 76
      )
        continue

      const margin = visiblePins.has(p) ? 0 : 3
      const r = icon ? 14 : Math.min(87, title.length * 3.45 + 14)
      if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) continue
      if (
        !chosen &&
        (x < r ||
          x > innerWidth - r ||
          y < (innerWidth < 721 && !walking ? 216 : 78) ||
          y > innerHeight - 78 ||
          used.some(
            ([u, v, w]) =>
              Math.abs(x - u) < r + w + 6 + margin &&
              Math.abs(y - v) < 36 + margin,
          ))
      )
        continue
      nextPins.add(p)
      used.push([x, y, r])
      if (!pool[n]) {
        let b = document.createElement('button')
        b.append(document.createElement('span'))
        $('pins').append(b)
        pool.push(b)
      }
      let b = pool[n++]
      b.hidden = false
      b.className = 'pin' + (chosen ? ' chosen' : '')
      b.dataset.kind = p.kind
      b.title = icon ? descriptions[icon] : p.title
      if (icon) {
        if (b.dataset.icon !== icon) {
          b.dataset.icon = icon
          b.setAttribute('aria-label', descriptions[icon])
          b.firstChild.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[icon]}"/></svg>`
        }
      } else {
        delete b.dataset.icon
        b.removeAttribute('aria-label')
        if (b.firstChild.textContent !== title) b.firstChild.textContent = title
      }
      b.style.transform =
        'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px)'
      b.style.pointerEvents = walking ? 'none' : 'auto'
      b.onclick = () => choose(p)
      if (n === (innerWidth < 721 ? 6 : selected ? 8 : 14)) break
    }
    visiblePins = nextPins
    for (let j = n; j < pool.length; j++) pool[j].hidden = true
    for (const { label, deck, x, z } of areaLabels) {
      const v = V(x, deck.group.position.y + 0.08, z).project(camera)
      const u = ((v.x + 1) * innerWidth) / 2
      const y = ((1 - v.y) * innerHeight) / 2
      label.hidden =
        walking ||
        px < 14 ||
        u < 36 ||
        u > innerWidth - 34 ||
        (u > innerWidth - 74 && y > innerHeight - 350) ||
        y < (innerWidth < 721 ? 175 : 80) ||
        y > innerHeight - 85 ||
        used.some(
          ([a, b, r]) => Math.abs(u - a) < r + 32 && Math.abs(y - b) < 26,
        )
      if (label.hidden) continue
      used.push([u, y, 30])
      label.style.transform = `translate(-50%,-50%) translate(${u}px,${y}px)`
    }
  }
  return {
    set,
    draw,
    get selection() {
      return selected
    },
    clear() {
      selected = null
      previous = ''
    },
  }
}
