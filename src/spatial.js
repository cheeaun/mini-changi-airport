// Keep insertion order in each cell. The caller checks the exact distance.
export function spatialGrid(size) {
  const cells = new Map()
  const empty = []
  const cell = (x) => Math.floor(x / size)
  const key = (i, j) => i * 65536 + j
  function add(item, left, top, right, bottom) {
    for (let i = cell(left); i <= cell(right); i++)
      for (let j = cell(top); j <= cell(bottom); j++) {
        const id = key(i, j)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(item)
      }
  }
  function around(item, x, z, radius) {
    add(item, x - radius, z - radius, x + radius, z + radius)
  }
  function at(x, z) {
    return cells.get(key(cell(x), cell(z))) ?? empty
  }
  return { add, around, at }
}
