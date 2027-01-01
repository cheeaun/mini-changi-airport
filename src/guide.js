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
const find = $('find'),
  search = $('search'),
  query = $('query'),
  results = $('results'),
  compact = matchMedia('(max-width: 720px)'),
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
    previous = null,
    previousLabels,
    previousWalking,
    previousDrop,
    decks,
    deckByLevel = new Map(),
    deckByIndex = new Map(),
    pinMeta = new Map(),
    stairs,
    transform,
    miniAt = -Infinity,
    miniDeck,
    miniDirty = true,
    projectPoint = V(),
    used = [],
    activeResult = -1
  function hideResults() {
    results.hidden = true
    query.setAttribute('aria-expanded', 'false')
    query.removeAttribute('aria-activedescendant')
    activeResult = -1
  }
  function showResults() {
    results.hidden = false
    query.setAttribute('aria-expanded', 'true')
    results.setAttribute(
      'role',
      results.querySelector('button') ? 'listbox' : 'status',
    )
  }
  function setActive(index) {
    const options = [...results.querySelectorAll('button')]
    if (!options.length) return
    activeResult = (index + options.length) % options.length
    for (let i = 0; i < options.length; i++) {
      options[i].setAttribute('aria-selected', String(i === activeResult))
    }
    const active = options[activeResult]
    query.setAttribute('aria-activedescendant', active.id)
    active.scrollIntoView({ block: 'nearest' })
  }
  function collapseSearch(restoreFocus = false) {
    if (!find.classList.contains('open')) return
    find.classList.remove('open')
    search.setAttribute('aria-expanded', 'false')
    hideResults()
    if (restoreFocus) search.focus()
    else query.blur()
  }
  function choose(p) {
    query.value = ''
    hideResults()
    collapseSearch(true)
    query.blur()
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
          if (results.hidden) return
          results.textContent = 'Search unavailable'
          showResults()
        })
      results.replaceChildren()
      results.textContent = 'Loading places…'
      showResults()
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
    let index = 0
    for (let p of matches.slice(0, 100)) {
      let b = document.createElement('button'),
        s = document.createElement('span')
      b.type = 'button'
      b.id = 'search-result-' + index
      b.setAttribute('role', 'option')
      b.setAttribute('aria-selected', 'false')
      b.tabIndex = -1
      b.textContent = p.title
      s.textContent =
        p.level.replace('.', ' · ').toUpperCase() +
        (p.area ? ' · ' + p.area : '')
      b.append(s)
      b.onclick = () => choose(p)
      b.onpointerenter = () => setActive(index)
      results.append(b)
      index++
    }
    query.removeAttribute('aria-activedescendant')
    activeResult = -1
    if (!matches.length) results.textContent = 'No matches'
    showResults()
  }
  function openSearch() {
    find.classList.add('open')
    search.setAttribute('aria-expanded', 'true')
    query.focus()
  }
  search.tabIndex = compact.matches ? 0 : -1
  search.onclick = () => {
    if (compact.matches && !find.classList.contains('open')) openSearch()
    else query.focus()
  }
  compact.addEventListener('change', () => {
    search.tabIndex = compact.matches ? 0 : -1
    if (compact.matches) {
      hideResults()
      return
    }
    find.classList.remove('open')
    search.setAttribute('aria-expanded', 'false')
    hideResults()
  })
  query.onfocus = query.oninput = suggestions
  query.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      hideResults()
      if (find.classList.contains('open')) collapseSearch(true)
      else query.focus()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (results.hidden) {
        suggestions()
        setActive(0)
      } else setActive(activeResult + 1)
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (results.hidden) suggestions()
      else {
        const count = results.querySelectorAll('button').length
        setActive(activeResult <= 0 ? count - 1 : activeResult - 1)
      }
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const pick = () => {
        const options = [...results.querySelectorAll('button')]
        ;(options[activeResult] ?? options[0])?.click()
      }
      if (!directory.length)
        loadDirectory()
          .then(() => {
            suggestions()
            pick()
          })
          .catch(() => {})
      else {
        if (results.hidden) suggestions()
        pick()
      }
    }
  }
  document.addEventListener('pointerdown', (e) => {
    if (!find.contains(e.target)) {
      hideResults()
      collapseSearch()
    }
  })
  find.onfocusout = (e) => {
    if (!find.contains(e.relatedTarget)) {
      hideResults()
      collapseSearch()
    }
  }
  const areaLabels = []
  function set(next) {
    for (const { label } of areaLabels) label.remove()
    areaLabels.length = 0
    decks = next.filter((m) => m?.bases)
    deckByLevel = new Map(decks.map((m) => [m.level, m]))
    deckByIndex = new Map(decks.map((m) => [m.index, m]))
    model = decks.map((m) => m.level)
    previous = null
    selected = null
    visiblePins.clear()
    markers = decks.flatMap((m) => m.points).sort((a, b) => rank(a) - rank(b))
    pinMeta = new Map()
    for (const p of markers) {
      const room = markerPosition(p, deckByLevel.get(p.level))
      const anchor = room.pins?.length > 1 ? p : room
      const y = /Rain Vortex/i.test(p.title)
        ? vortexView(p.level).label
        : deckByIndex.get(p.index).group.position.y +
          (p.kind === 'fun' ? 1.34 : 0.5) +
          (p.title === 'The Wonderfall' ? 0.27 : 0)
      pinMeta.set(p, {
        x: anchor.x,
        z: anchor.z + (p.title === 'Petalclouds' ? 8.91 : 0),
        y,
        title: p.title.replace(/^Gate /, '').replace('Check-in Row ', 'Row '),
        icon:
          p.kind === 'stairs'
            ? escalatorDirection(p)
            : p.kind === 'lift'
              ? 'lift'
              : undefined,
      })
    }
    miniDirty = true
    for (const p of markers) {
      if (p.kind !== 'immigration' || !p.level.endsWith('.l2')) continue
      const deck = deckByLevel.get(p.level)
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
    hideResults()
    query.value = ''
  }
  function drawMini(yaw, pitch, focus, span, now, force = false) {
    if (!mini.offsetWidth || !decks.length) return
    const deck = decks.reduce((a, b) => {
      const dist = (m) =>
        Math.hypot(
          Math.max(0, Math.abs(focus.x - m.extent.x) - m.extent.w / 2),
          Math.max(0, Math.abs(focus.z - m.extent.z) - m.extent.d / 2),
        )
      return dist(a) < dist(b) ? a : b
    })
    if (!force && deck.level === miniDeck && now - miniAt < 100) return
    miniDeck = deck.level
    miniAt = now
    let c = mini.getContext('2d')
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
    if (
      previous === view &&
      previousLabels === labels &&
      previousWalking === walking &&
      previousDrop === drop
    )
      return
    previous = view
    previousLabels = labels
    previousWalking = walking
    previousDrop = drop
    const miniHidden = walking || span > 55 || !decks.length
    if ($('mini').hidden !== miniHidden) {
      $('mini').hidden = miniHidden
      if (!miniHidden) miniDirty = true
    }
    $('pins').hidden = drop || !labels || !decks.length || span > 72
    const findHidden = walking || drop
    if (find.hidden !== findHidden) {
      find.hidden = findHidden
      if (findHidden) collapseSearch()
    }

    drawMini(yaw, pitch, focus, span, performance.now(), miniDirty)
    miniDirty = false
    if ($('pins').hidden) return
    const nextPins = new Set()
    used.length = 0
    let n = 0,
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
      const meta = pinMeta.get(p)
      const v = projectPoint.set(meta.x, meta.y, meta.z).project(camera)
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
      let title = meta.title
      if (!chosen && p.kind === 'lift' && !liftStops.has(p)) continue
      if (chosen && p.area) title += ' · ' + p.area
      const icon = chosen ? undefined : meta.icon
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
      if (b.hidden) b.hidden = false
      const className = 'pin' + (chosen ? ' chosen' : '')
      if (b.className !== className) b.className = className
      if (b.dataset.kind !== p.kind) b.dataset.kind = p.kind
      const titleText = icon ? descriptions[icon] : p.title
      if (b.title !== titleText) b.title = titleText
      if (icon) {
        if (b.dataset.icon !== icon) {
          b.dataset.icon = icon
          b.setAttribute('aria-label', descriptions[icon])
          b.firstChild.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[icon]}"/></svg>`
        }
      } else {
        if (b.dataset.icon) delete b.dataset.icon
        if (b.hasAttribute('aria-label')) b.removeAttribute('aria-label')
        if (b.firstChild.textContent !== title) b.firstChild.textContent = title
      }
      b.style.transform =
        'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px)'
      const pointer = walking ? 'none' : 'auto'
      if (b.style.pointerEvents !== pointer) b.style.pointerEvents = pointer
      if (b._pin !== p) {
        b._pin = p
        b.onclick = () => choose(p)
      }
      if (n === (innerWidth < 721 ? 6 : selected ? 8 : 14)) break
    }
    visiblePins = nextPins
    for (let j = n; j < pool.length; j++) pool[j].hidden = true
    for (const { label, deck, x, z } of areaLabels) {
      const v = projectPoint
        .set(x, deck.group.position.y + 0.08, z)
        .project(camera)
      const u = ((v.x + 1) * innerWidth) / 2
      const y = ((1 - v.y) * innerHeight) / 2
      const hidden =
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
      if (hidden) {
        if (!label._hidden) {
          label.hidden = true
          label._hidden = true
        }
        continue
      }
      if (label._hidden) {
        label.hidden = false
        label._hidden = false
      }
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
      previous = null
    },
  }
}
