// Estimate the release speed from the last 80 ms of a drag.
export function panGlide(samples, time) {
  const first = samples[0]
  const last = samples.at(-1)
  if (!last || time - last.timeStamp >= 80) return [0, 0]
  const dx = last.clientX - first.clientX
  const dy = last.clientY - first.clientY
  const duration = Math.max(16, time - first.timeStamp)
  const speed = Math.hypot(dx, dy) / duration
  if (speed < 0.08) return [0, 0]
  // Match the camera decay rate. Limit the travel to 300 pixels.
  const scale = Math.min(1000 / 11, 300 / speed) / duration
  return [dx * scale, dy * scale]
}

// macOS can report a control-click as a secondary mouse button.
export const rotateGesture = (e) =>
  e.ctrlKey || e.shiftKey || e.button === 2 || e.buttons === 2
export function mapLabels(root, canvas, dragged, release) {
  const label = (e) => e.target.closest('.pin,.label,.callsign')
  const taps = new Set()
  root.addEventListener(
    'contextmenu',
    (e) => {
      if (label(e)) e.preventDefault()
    },
    true,
  )
  root.addEventListener(
    'wheel',
    (e) => {
      if (label(e)) canvas.onwheel(e)
    },
    { passive: false },
  )
  root.addEventListener(
    'pointerdown',
    (e) => {
      const button = label(e)
      if (!button) return
      if (rotateGesture(e)) {
        // Keep the drag alive even if the pin moves, disappears or is recycled.
        e.preventDefault()
        canvas.setPointerCapture(e.pointerId)
      } else {
        taps.add(e.pointerId)
        button.setPointerCapture(e.pointerId)
      }
      canvas.onpointerdown(e)
    },
    true,
  )
  root.addEventListener('pointermove', (e) => {
    if (taps.has(e.pointerId)) canvas.onpointermove(e)
  })
  for (const type of ['pointerup', 'pointercancel'])
    root.addEventListener(type, (e) => {
      if (taps.delete(e.pointerId)) release(e)
    })
  root.addEventListener(
    'click',
    (e) => {
      if (label(e) && (rotateGesture(e) || (dragged() && e.detail))) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    true,
  )
}

// Use the projected positions before pixel rounding. A pan then moves
// all labels by the same distance. Start to lift them before they touch.
export function placeLabels(items) {
  items.sort((a, b) => (Math.abs(b.y - a.y) < 1e-8 ? 0 : b.y - a.y))
  for (const [i, item] of items.entries()) {
    item.bottom = item.y
    for (let j = 0; j < i; j++) {
      const other = items[j]
      const gap = Math.abs(item.x - other.x) - item.half - other.half
      if (gap >= 20) continue
      const lift = item.y - other.bottom + other.h + 4
      const weight = Math.min(1, (20 - gap) / 16)
      item.bottom = Math.min(item.bottom, item.y - lift * weight)
    }
  }
  return items
}

// Keep pins that are already visible in their priority order. New pins fill
// only free slots.
export function stablePins(ordered, visible, selected) {
  const kept = [],
    added = []
  for (const p of ordered) {
    if (p === selected || visible.has(p)) kept.push(p)
    else added.push(p)
  }
  return [...kept, ...added]
}

// Wait for the second tap or click before selecting a map feature.
export function tapZoom(select, zoomAt) {
  let pending, timer, anchor, lastY
  function cancelPending() {
    clearTimeout(timer)
    pending = null
  }
  function commit() {
    const tap = pending
    cancelPending()
    if (tap) select(tap)
  }
  return {
    cancelPending,
    start(e, eligible) {
      anchor = null
      if (
        eligible &&
        pending &&
        pending.pointerType === e.pointerType &&
        e.timeStamp - pending.timeStamp <= 300 &&
        Math.hypot(e.clientX - pending.clientX, e.clientY - pending.clientY) <=
          30
      ) {
        cancelPending()
        anchor = e
        lastY = e.clientY
      } else commit()
    },
    move(e, moved) {
      if (!anchor) return false
      if (moved && anchor.pointerType === 'mouse') {
        anchor = null
        return false
      }
      if (moved) {
        zoomAt(2 ** ((e.clientY - lastY) / 150), anchor.clientX, anchor.clientY)
        lastY = e.clientY
      }
      return true
    },
    finish(e, moved) {
      if (!anchor) return false
      if (!moved && e.type === 'pointerup')
        zoomAt(2, anchor.clientX, anchor.clientY, true)
      anchor = null
      return true
    },
    defer(e) {
      pending = e
      timer = setTimeout(commit, 300)
    },
  }
}
