// These IDs are permanent. Never reuse an ID or derive it from the UI order.
const levels = {
  '': 'Roof',
  l1: 'L1',
  l2: 'L2',
  l3: 'L3',
  l4: 'L4',
  l5: 'L5',
  l1m: 'L1M',
  l2m: 'L2M',
  l3m: 'L3M',
  b1: 'B1',
  b2: 'B2',
  b3: 'B3',
}
const levelIds = new Map(
  Object.entries(levels).map(([id, level]) => [level, id]),
)

// Use the same local coordinates as the aircraft feed. One unit is 10 m.
const degrees = 180 / Math.PI
const wrap = (angle) => (((angle % 360) + 540) % 360) - 180

// Store 20 bytes of camera data in 31 lowercase base 36 digits.
// Keep the vertical span in model units across different window sizes.
export function mapHash(
  { x, y, z },
  span,
  yaw,
  pitch,
  level,
  previous = '',
  timestamp,
) {
  const bytes = new Uint8Array(20)
  const view = new DataView(bytes.buffer)
  view.setFloat32(0, x)
  view.setFloat32(4, z)
  view.setFloat32(8, span)
  view.setFloat32(12, y)
  view.setInt16(16, Math.round(wrap(yaw * degrees) * 100))
  view.setUint16(18, Math.round(pitch * degrees * 100))
  let value = 0n
  for (const byte of bytes) value = (value << 8n) | BigInt(byte)
  const code = value.toString(36).padStart(31, '0')
  const id = levelIds.get(level)
  if (id === undefined) throw new Error('Unknown map level')
  const params = new URLSearchParams({ view: code })
  if (id) params.set('level', id)
  const extra = parameters(previous)
  if (extra.has('view'))
    for (const [name, value] of extra) {
      if (name !== 'view' && name !== 'level' && name !== 't')
        params.append(name, value)
    }
  if (timestamp !== undefined) {
    if (!Number.isSafeInteger(timestamp) || Math.abs(timestamp) > 8.64e15)
      throw new RangeError('Timestamp')
    params.set('t', String(timestamp))
  }
  return '#' + params
}

function parameters(hash) {
  const params = new URLSearchParams()
  for (const [name, value] of new URLSearchParams(hash.slice(1))) {
    if (/^[a-z][a-z0-9_-]*$/i.test(name))
      params.append(name.toLowerCase(), value)
  }
  return params
}

export function readHash(hash) {
  const params = parameters(hash)
  const code = params.get('view')
  const id = params.get('level')?.toLowerCase() ?? ''
  const time = params.get('t') ?? ''
  const timestamp = /^\d+$/.test(time) ? Number(time) : undefined
  if (!/^[a-z0-9]{31}$/i.test(code) || !Object.hasOwn(levels, id)) return
  const level = levels[id]
  const bytes = new Uint8Array(20)
  let value = 0n
  for (const digit of code) value = value * 36n + BigInt(parseInt(digit, 36))
  for (let i = bytes.length - 1; i >= 0; i--) {
    bytes[i] = Number(value & 255n)
    value >>= 8n
  }
  if (value !== 0n) return
  const view = new DataView(bytes.buffer)
  const x = view.getFloat32(0)
  const z = view.getFloat32(4)
  const span = view.getFloat32(8)
  const y = view.getFloat32(12)
  const yaw = view.getInt16(16) / 100
  const pitch = view.getUint16(18) / 100
  if (!(
    Math.abs(x) <= 4000000 &&
    Math.abs(z) <= 4000000 &&
    Math.abs(y) <= 4000000 &&
    span >= 2.5 &&
    span <= 5000 &&
    Math.abs(yaw) <= 180 &&
    pitch <= 90
  ))
    return
  const result = {
    x,
    y,
    z,
    span,
    level,
    yaw: yaw / degrees,
    pitch: Math.max(0.21, pitch / degrees),
  }
  if (
    timestamp !== undefined &&
    Number.isSafeInteger(timestamp) &&
    timestamp <= 8.64e15
  )
    result.timestamp = timestamp
  return result
}
