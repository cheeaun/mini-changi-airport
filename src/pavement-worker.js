import { clipEdges, finishDecks, roadIndex } from './road-edges.js'

// Match Three.js for a static mesh. Use the center of its bounding box.
function bounds(pos) {
  if (!pos.length) return [0, 0, 0, 0]
  let left = Infinity,
    bottom = Infinity,
    near = Infinity
  let right = -Infinity,
    top = -Infinity,
    far = -Infinity
  for (let i = 0; i < pos.length; i += 3) {
    left = Math.min(left, pos[i])
    right = Math.max(right, pos[i])
    bottom = Math.min(bottom, pos[i + 1])
    top = Math.max(top, pos[i + 1])
    near = Math.min(near, pos[i + 2])
    far = Math.max(far, pos[i + 2])
  }
  const x = (left + right) / 2,
    y = (bottom + top) / 2,
    z = (near + far) / 2
  let radius2 = 0
  for (let i = 0; i < pos.length; i += 3) {
    const dx = x - pos[i],
      dy = y - pos[i + 1],
      dz = z - pos[i + 2]
    radius2 = Math.max(radius2, dx * dx + dy * dy + dz * dz)
  }
  return [x, y, z, Math.sqrt(radius2)]
}

self.onmessage = ({ data: { port, spans } }) => {
  // Build the index while the main thread makes the road surfaces.
  const index = roadIndex(0.25)
  for (let i = 0; i < spans.length; i += 6) {
    const a = { x: spans[i], y: spans[i + 1], z: spans[i + 2] }
    index.add(a, spans[i + 3], spans[i + 4], spans[i + 5])
  }
  let edges
  port.onmessage = ({ data }) => {
    if (data.faces) {
      edges = clipEdges(data, index.onRoad)
      return
    }
    const result = finishDecks(edges, data)
    for (const deck of result) deck.bounds = bounds(deck.position)
    port.postMessage(
      result,
      result.flatMap(({ position, edgeColor, normal, canopy, lampPool }) => [
        position.buffer,
        edgeColor.buffer,
        normal.buffer,
        canopy.buffer,
        lampPool.buffer,
      ]),
    )
  }
}
