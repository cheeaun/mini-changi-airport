// A single composite preserves translucent glass and the sky behind it.
// Never change model transforms during a view change.
export const smooth = (t) => t * t * t * (10 + t * (-15 + 6 * t))
export function levelFade(canvas) {
  let layer, start
  function finish() {
    layer?.remove()
    layer = start = null
  }
  function capture(draw, focus, span, yaw, pitch) {
    draw()
    const next = document.createElement('canvas')
    next.width = canvas.width
    next.height = canvas.height
    next.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;pointer-events:none'
    const ctx = next.getContext('2d')
    ctx.drawImage(canvas, 0, 0)
    if (layer) {
      ctx.globalAlpha = Number(layer.style.opacity)
      ctx.drawImage(layer, 0, 0)
    }
    finish()
    layer = next
    canvas.after(layer)
    start = { focus: focus.clone(), span, yaw, pitch, elapsed: 0 }
  }
  function step(dt, focus, target, dest, yaw, pitch) {
    const t = Math.min(1, start.elapsed / 0.58)
    const f = smooth(t)
    focus.lerpVectors(start.focus, target, f)
    layer.style.opacity = String(1 - smooth(Math.min(1, t * 1.25)))
    start.elapsed += Math.min(0.05, dt)
    const turn = yaw - start.yaw
    const next = {
      span: start.span + (dest - start.span) * f,
      yaw:
        t === 1
          ? yaw
          : start.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * f,
      pitch: start.pitch + (pitch - start.pitch) * f,
    }
    if (t === 1) finish()
    return next
  }
  return {
    capture,
    finish,
    step,
    get active() {
      return !!layer
    },
  }
}

// Render only the outgoing floor into the transparent snapshot. The next
// live frame supplies terrain, roads, sky, aircraft and other moving traffic.
export function drawOutgoingLevel(scene, world, renderer, camera) {
  const { field } = world
  const keep = new Set([
    world.group,
    field.group,
    ...world.decks.map((m) => m?.group),
    ...Array.from(world.visibleBanks, (bank) => bank.group),
  ])
  if (world.cut === 'Roof') for (const shell of field.shells) keep.add(shell)
  const hidden = []
  const mask = camera.layers.mask
  try {
    for (const group of [scene, world.group, field.group])
      for (const child of group.children)
        if (child.visible && !child.isLight && !keep.has(child)) {
          hidden.push(child)
          child.visible = false
        }
    camera.layers.enable(2)
    renderer.render(scene, camera)
  } finally {
    camera.layers.mask = mask
    for (const child of hidden) child.visible = true
  }
}
