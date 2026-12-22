import { drives } from './basement.js'
import { vortexView } from './vortex.js'
import { V, sin, cos } from './kit.js'
import { directory, liftStops, markerPosition } from './inside.js'
const $ = (id) => document.getElementById(id)
const query = $('query'),
  results = $('results'),
  mini = $('mini').querySelector('canvas')
// Search the cutaway without adding a vehicle lane to pedestrian POIs.
const service = drives.find((d) => d.service)
const searchPlaces = [
  ...directory,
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
    previous = '',
    decks,
    stairs,
    transform
  function choose(p) {
    query.value = ''
    query.blur()
    results.hidden = true
    locate(p)
    selected = p
    previous = ''
  }
  function suggestions() {
    let term = query.value.toLowerCase().trim()
    let matches = searchPlaces.filter((p) =>
      term
        ? term
            .split(/\s+/)
            .every((s) =>
              (p.title + ' ' + p.level.replace('.', ' ') + ' ' + p.area)
                .toLowerCase()
                .includes(s),
            )
        : (!model.length || model.includes(p.level)) &&
          ['fun', 'gate', 'stairs', 'food', 'train', 'retail'].includes(p.kind),
    )
    const score = (p) =>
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
      results.querySelector('button')?.click()
    }
  }
  document.addEventListener('pointerdown', (e) => {
    if (!$('find').contains(e.target)) results.hidden = true
  })
  $('find').onfocusout = (e) => {
    if (!$('find').contains(e.relatedTarget)) results.hidden = true
  }
  function set(next) {
    decks = next.filter((m) => m?.bases)
    model = decks.map((m) => m.level)
    previous = ''
    selected = null
    markers = decks.flatMap((m) => m.points).sort((a, b) => rank(a) - rank(b))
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
    for (let { p } of deck.bases) {
      c.beginPath()
      for (let [x, z] of p) c.lineTo(x, z)
      c.closePath()
      c.fillStyle = '#a4c4d4'
      c.fill()
    }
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
    let used = [],
      n = 0,
      px = innerHeight / span
    let candidates = selected
      ? [selected, ...markers.filter((p) => p !== selected)]
      : markers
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
      const anchor = markerPosition(p)
      let v = V(anchor.x, 0, anchor.z + (p.title === 'Petalclouds' ? 8.91 : 0))
      v.y = /Rain Vortex/i.test(p.title)
        ? vortexView(p.level).label
        : decks.find((m) => m.index === p.index).group.position.y +
          (p.kind === 'fun' ? 1.34 : 0.5)
      if (p.title === 'The Wonderfall') v.y += 0.27
      v.project(camera)
      let x = Math.round(((v.x + 1) * innerWidth) / 2),
        y = Math.round(((1 - v.y) * innerHeight) / 2) - 22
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
      if (!chosen && p.kind === 'stairs') title = '↗'
      if (!chosen && p.kind === 'lift') title = '↕'
      if (
        !chosen &&
        walking &&
        Math.hypot(x - innerWidth / 2, y - innerHeight / 2) < 76
      )
        continue

      let r = Math.min(87, title.length * 3.45 + 14)
      if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) continue
      if (
        !chosen &&
        (x < r ||
          x > innerWidth - r ||
          y < (innerWidth < 721 && !walking ? 216 : 78) ||
          y > innerHeight - 78 ||
          used.some(
            ([u, v, w]) => Math.abs(x - u) < r + w + 6 && Math.abs(y - v) < 36,
          ))
      )
        continue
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
      b.title = p.title
      b.firstChild.textContent = title
      b.style.transform =
        'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px)'
      b.style.pointerEvents = walking ? 'none' : 'auto'
      b.onclick = () => choose(p)
      if (n === (innerWidth < 721 ? 6 : selected ? 8 : 14)) break
    }
    for (let j = n; j < pool.length; j++) pool[j].hidden = true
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
