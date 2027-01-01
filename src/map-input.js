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

// MapLibre's touch pitch handler. A gesture starts as a pitch only when both
// fingers move in the same near-vertical direction. Otherwise it pans, zooms
// and rotates together.
export function touchPitch() {
  let active,
    valid,
    firstMove,
    last = [null, null]
  function reset() {
    active = valid = firstMove = undefined
    last = [null, null]
  }
  function beganVertically(a, b, timeStamp) {
    if (valid !== undefined) return valid
    const threshold = 2
    const movedA = Math.hypot(a.x, a.y) >= threshold
    const movedB = Math.hypot(b.x, b.y) >= threshold
    if (!movedA && !movedB) return undefined
    if (!movedA || !movedB) {
      if (firstMove === undefined) firstMove = timeStamp
      return timeStamp - firstMove < 100 ? undefined : false
    }
    const vertical = (v) => Math.abs(v.y) > Math.abs(v.x)
    return vertical(a) && vertical(b) && a.y > 0 === b.y > 0
  }
  return {
    reset,
    start(points) {
      active = valid = firstMove = undefined
      last = points.map((p) => ({ x: p.clientX, y: p.clientY }))
      if (
        Math.abs(points[0].clientY - points[1].clientY) >
        Math.abs(points[0].clientX - points[1].clientX)
      )
        valid = false
    },
    move(points, timeStamp) {
      if (!last[0] || !last[1]) return 0
      const a = {
        x: points[0].clientX - last[0].x,
        y: points[0].clientY - last[0].y,
      }
      const b = {
        x: points[1].clientX - last[1].x,
        y: points[1].clientY - last[1].y,
      }
      valid = beganVertically(a, b, timeStamp)
      if (!valid) return 0
      last = points.map((p) => ({ x: p.clientX, y: p.clientY }))
      active = true
      return (a.y + b.y) / 2
    },
    get active() {
      return !!active
    },
    get pending() {
      return !!last[0] && valid === undefined
    },
  }
}

// Safari can start a page pinch when one finger touches a control. Block the
// page gesture and ignore taps made during a multi-touch gesture.
export function lockPageGestures(root) {
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    root.addEventListener(type, (e) => e.preventDefault(), { passive: false })
  const preventMove = (e) => {
    if (e.touches?.length > 1) e.preventDefault()
  }
  let moveLocked = false
  const lockMove = () => {
    if (moveLocked) return
    moveLocked = true
    root.addEventListener('touchmove', preventMove, { passive: false })
  }
  const unlockMove = () => {
    if (!moveLocked) return
    moveLocked = false
    root.removeEventListener('touchmove', preventMove)
  }
  const touches = new Set()
  let blockTap = false,
    timer = 0
  const resetTap = () => {
    blockTap = false
    clearTimeout(timer)
    timer = 0
  }
  const releaseAll = () => {
    touches.clear()
    unlockMove()
    if (blockTap && !timer) timer = setTimeout(resetTap, 400)
  }
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch') {
        resetTap()
        return
      }
      touches.add(e.pointerId)
      if (touches.size === 1) {
        resetTap()
        return
      }
      lockMove()
      blockTap = true
      clearTimeout(timer)
      timer = 0
      e.preventDefault()
    },
    true,
  )
  for (const type of ['pointerup', 'pointercancel'])
    root.addEventListener(
      type,
      (e) => {
        if (touches.delete(e.pointerId) && !touches.size) releaseAll()
      },
      true,
    )
  root.addEventListener(
    'touchstart',
    (e) => {
      const count = e.touches?.length
      if (count === undefined) return
      if (count <= 1) {
        resetTap()
        return
      }
      lockMove()
      blockTap = true
      clearTimeout(timer)
      timer = 0
    },
    { capture: true, passive: true },
  )
  for (const type of ['touchend', 'touchcancel'])
    root.addEventListener(
      type,
      (e) => {
        const count = e.touches?.length
        if (count === undefined || count) return
        touches.clear()
        unlockMove()
        if (blockTap && !timer) timer = setTimeout(resetTap, 400)
      },
      { capture: true, passive: true },
    )
  root.addEventListener('keydown', resetTap, true)
  root.defaultView?.addEventListener('blur', () => {
    touches.clear()
    unlockMove()
    resetTap()
  })
  root.addEventListener(
    'click',
    (e) => {
      if (!blockTap) return
      e.preventDefault()
      e.stopPropagation()
    },
    true,
  )
}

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
