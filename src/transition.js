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
      const transform = start?.transform
      if (transform) {
        const ratio = next.width / (canvas.clientWidth || canvas.width)
        const x = next.width / 2,
          y = next.height / 2
        ctx.translate(x + transform.x * ratio, y + transform.y * ratio)
        ctx.scale(transform.scale, transform.scale)
        ctx.translate(-x, -y)
      }
      ctx.drawImage(layer, 0, 0)
      if (transform) ctx.setTransform(1, 0, 0, 1, 0, 0)
    }
    finish()
    layer = next
    canvas.after(layer)
    start = { focus: focus.clone(), span, yaw, pitch, elapsed: 0 }
  }
  function step(dt, focus, target, dest, yaw, pitch) {
    const t = Math.min(1, start.elapsed / 0.35)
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
    if (
      Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 1e-6 &&
      Math.abs(pitch - start.pitch) < 1e-6
    ) {
      const height = canvas.clientHeight || canvas.height
      const dx = start.focus.x - focus.x,
        dy = start.focus.y - focus.y,
        dz = start.focus.z - focus.z
      const right = dx * Math.cos(next.yaw) - dz * Math.sin(next.yaw)
      const up =
        dy * Math.cos(next.pitch) -
        dx * Math.sin(next.yaw) * Math.sin(next.pitch) -
        dz * Math.cos(next.yaw) * Math.sin(next.pitch)
      const transform = {
        x: (right * height) / next.span,
        y: (-up * height) / next.span,
        scale: start.span / next.span,
      }
      start.transform = transform
      layer.style.transform =
        'translate(' +
        transform.x +
        'px,' +
        transform.y +
        'px) scale(' +
        transform.scale +
        ')'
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
