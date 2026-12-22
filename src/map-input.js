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
      if (taps.delete(e.pointerId)) release(e.pointerId)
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
