// Use the same local coordinates as the aircraft feed. One unit is 10 m.
const degrees = 180 / Math.PI
const worldWidth = (lat) => (40075016.686 * Math.cos(lat / degrees)) / 10
const wrap = (angle) => (((angle % 360) + 540) % 360) - 180

export function mapHash({ x, z }, span, yaw, pitch, north, height) {
  const c = Math.cos(north),
    s = Math.sin(north)
  const lat = 1.355 - (s * x + c * z) / 11057.5
  const lng = 103.988 + (c * x - s * z) / 11128
  const zoom = Math.log2((worldWidth(lat) * height) / (512 * span))
  return (
    '#' +
    [
      zoom.toFixed(4),
      lat.toFixed(7),
      lng.toFixed(7),
      wrap((north - yaw) * degrees).toFixed(2),
      (90 - pitch * degrees).toFixed(2),
    ].join('/')
  )
}

export function readHash(hash, north, height) {
  const parts = hash.slice(1).split('/')
  if (
    parts.length < 3 ||
    parts.length > 5 ||
    parts.some((v) => !/^-?\d+(\.\d+)?$/.test(v) || !Number.isFinite(+v))
  )
    return
  const [zoom, lat, lng, bearing = 0, tilt = 0] = parts.map(Number)
  if (Math.abs(lat) > 85 || Math.abs(lng) > 180 || tilt < 0 || tilt > 90) return
  const east = (lng - 103.988) * 11128,
    south = (1.355 - lat) * 11057.5
  const c = Math.cos(north),
    s = Math.sin(north)
  return {
    x: c * east + s * south,
    z: -s * east + c * south,
    yaw: north - wrap(bearing) / degrees,
    pitch: Math.max(0.21, (90 - tilt) / degrees),
    span: Math.max(
      2.5,
      Math.min(5000, (worldWidth(lat) * height) / (512 * 2 ** zoom)),
    ),
  }
}
