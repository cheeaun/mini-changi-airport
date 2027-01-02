import { T } from './kit.js'

// Share one instanced draw per aircraft part across the visible gate fleet.
// Keep the plane groups for positions, labels and board updates.
export function fleetBatch(fleet, parent) {
  const group = new T.Group()
  group.name = 'Gate aircraft batches'
  group.matrixAutoUpdate = false
  parent.add(group)
  let signature = ''
  let batches = []
  function sync() {
    const visible = fleet.filter((plane) => plane.visible)
    const next = visible
      .map((plane) => {
        const r = plane.userData.record
        return [
          plane.uuid,
          r?.flight || '',
          plane.userData.frame || '',
          plane.userData.airline || '',
          plane.position.x.toFixed(3),
          plane.position.y.toFixed(3),
          plane.position.z.toFixed(3),
          plane.rotation.y.toFixed(4),
          plane.scale.x.toFixed(4),
        ].join(',')
      })
      .join('|')
    if (next === signature) return
    signature = next
    for (const mesh of batches) {
      if (mesh.userData.localPaint) mesh.geometry.dispose()
      mesh.dispose()
    }
    group.clear()
    batches = []
    const parts = new Map()
    for (const plane of visible) {
      plane.updateWorldMatrix(true, false)
      const world = plane.matrixWorld
      for (const mesh of plane.children) {
        if (!mesh.isInstancedMesh) continue
        mesh.layers.mask = 0
        if (!mesh.visible) continue
        const key = [
          mesh.geometry.uuid,
          mesh.material.uuid,
          mesh.castShadow,
          mesh.receiveShadow,
          mesh.renderOrder,
        ].join('|')
        let entry = parts.get(key)
        if (!entry) {
          entry = { source: mesh, meshes: [] }
          parts.set(key, entry)
        }
        entry.meshes.push({ mesh, world })
      }
    }
    for (const { source, meshes } of parts.values()) {
      const count = meshes.reduce((sum, { mesh }) => sum + mesh.count, 0)
      const localPaint = !!source.material.userData?.livery
      const geometry = localPaint ? source.geometry.clone() : source.geometry
      if (localPaint) {
        const live = new Float32Array(count).fill(1)
        const columns = [0, 1, 2, 3].map(() => new Float32Array(count * 4))
        let offset = 0
        for (const { mesh } of meshes) {
          const local = mesh.instanceMatrix.array
          for (let i = 0; i < mesh.count; i++) {
            const from = i * 16
            for (let c = 0; c < 4; c++)
              columns[c].set(
                local.subarray(from + c * 4, from + c * 4 + 4),
                (offset + i) * 4,
              )
          }
          offset += mesh.count
        }
        geometry.setAttribute(
          'airframeLocal',
          new T.InstancedBufferAttribute(live, 1),
        )
        for (const [c, values] of columns.entries())
          geometry.setAttribute(
            'airframeCol' + c,
            new T.InstancedBufferAttribute(values, 4),
          )
      }
      const batch = new T.InstancedMesh(geometry, source.material, count)
      batch.userData.localPaint = localPaint
      batch.castShadow = source.castShadow
      batch.receiveShadow = source.receiveShadow
      batch.renderOrder = source.renderOrder
      const matrix = new T.Matrix4(),
        part = new T.Matrix4(),
        colors = new Float32Array(count * 3).fill(1)
      let offset = 0
      for (const { mesh, world } of meshes) {
        const local = mesh.instanceMatrix.array
        for (let i = 0; i < mesh.count; i++) {
          part.fromArray(local, i * 16)
          matrix.multiplyMatrices(world, part)
          batch.setMatrixAt(offset + i, matrix)
        }
        if (mesh.instanceColor) colors.set(mesh.instanceColor.array, offset * 3)
        offset += mesh.count
      }
      batch.instanceColor = new T.InstancedBufferAttribute(colors, 3)
      batch.instanceMatrix.needsUpdate = true
      batch.computeBoundingSphere()
      batch.matrixAutoUpdate = false
      group.add(batch)
      batches.push(batch)
    }
  }
  return { sync }
}
