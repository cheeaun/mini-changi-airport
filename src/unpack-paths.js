// Each character holds five data bits. Bit 5 indicates another character.
export const digits =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const codes = new Uint8Array(128)
for (let i = 0; i < digits.length; i++) codes[digits.charCodeAt(i)] = i

export function readDeltas(text, at = 0) {
  return () => {
    if (at >= text.length) return
    let value = 0,
      shift = 0,
      code
    do {
      code = codes[text.charCodeAt(at++)]
      value |= (code & 31) << shift
      shift += 5
    } while (code >= 32)
    return (value >>> 1) ^ -(value & 1)
  }
}

function path(text) {
  const width = Number(text[1])
  const scale = 10 ** Number(text[2])
  const last = [0, 0, 0]
  const points = []
  const read = readDeltas(text, 3)
  while (true) {
    const point = []
    for (let axis = 0; axis < width; axis++) {
      const delta = read()
      if (delta === undefined) return points
      last[axis] += delta
      point.push(last[axis] / scale)
    }
    points.push(point)
  }
}

export function unpack(value) {
  if (value === '~-0') return -0
  if (typeof value === 'string' && value.startsWith('~'))
    return value[1] === '~' ? value.slice(1) : path(value)
  if (value && typeof value === 'object')
    for (const key of Object.keys(value)) value[key] = unpack(value[key])
  return value
}

// Keep the directory ready for search. Decode each floor plan on first use.
export function unpackPlans(plans) {
  for (const level of Object.keys(plans)) {
    const floor = plans[level]
    if (floor.places) {
      floor.places = unpack(floor.places)
      for (const key of Object.keys(floor))
        if (key !== 'places') defer(floor, key)
    } else defer(plans, level)
  }
  return plans
}
function defer(object, key) {
  const packed = object[key]
  Object.defineProperty(object, key, {
    configurable: true,
    enumerable: true,
    get() {
      const value = unpack(packed)
      Object.defineProperty(object, key, { value, writable: true })
      return value
    },
  })
}
