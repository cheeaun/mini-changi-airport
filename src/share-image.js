// Extend the shorter axis to keep the entire view in the image.
export function wallpaper(renderer, camera, pitch, size, draw, copy) {
  const [width, height] = size.split('x').map(Number)
  const { right, top, far } = camera
  const position = camera.position.clone()
  const ratio = renderer.getPixelRatio()
  const aspect = width / height
  try {
    camera.right = Math.max(right, top * aspect)
    camera.left = -camera.right
    camera.top = Math.max(top, right / aspect)
    camera.bottom = -camera.top
    // Allow for the extra depth of the ground at low camera angles.
    const depth = (camera.top - top) / Math.sin(pitch)
    camera.translateZ(depth)
    camera.far += 2 * depth
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(width, height, 1)
    draw()
    copy()
  } finally {
    renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio)
    camera.position.copy(position)
    camera.far = far
    camera.left = -(camera.right = right)
    camera.bottom = -(camera.top = top)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}

export function mapImage(canvas, preview) {
  const output = document.createElement('canvas')
  const w = (output.width = canvas.width)
  const h = (output.height = canvas.height)
  const ctx = output.getContext('2d')
  const sky = getComputedStyle(preview)
  ctx.save()
  ctx.scale(w, h)
  const gradient = ctx.createRadialGradient(
    0.48,
    0.4,
    0,
    0.48,
    0.4,
    Math.hypot(0.52, 0.6),
  )
  gradient.addColorStop(0, sky.backgroundColor)
  gradient.addColorStop(1, sky.color)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1, 1)
  ctx.restore()
  ctx.drawImage(canvas, 0, 0)

  const credits = [
    'Changi Airport Group · Jewel Changi Airport',
    '© OpenStreetMap contributors · adsb.lol (ODbL)',
    'LTA · data.gov.sg/open-data-licence',
  ]
  const font = Math.min(w / 24, Math.max(10, Math.min(w, h) / 64))
  ctx.font = `400 ${font}px Lato, sans-serif`
  const lines = []
  for (const credit of credits) {
    const combined = lines.at(-1) + ' · ' + credit
    if (lines.length && ctx.measureText(combined).width < w - 2 * font)
      lines[lines.length - 1] = combined
    else lines.push(credit)
  }
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255,255,255,0.88)'
  ctx.shadowColor = 'rgba(0,0,0,0.85)'
  ctx.shadowBlur = font * 0.18
  ctx.shadowOffsetY = font * 0.06
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'
  ctx.lineWidth = font * 0.12
  ctx.lineJoin = 'round'
  lines.forEach((line, i) => {
    const y = h - font * (0.85 + (lines.length - 1 - i) * 1.3)
    ctx.strokeText(line, w - font, y)
    ctx.fillText(line, w - font, y)
  })
  return output
}
