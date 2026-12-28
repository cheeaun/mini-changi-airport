import assert from 'node:assert/strict'
import * as T from 'three'
import { setupStaticCulling, updateStaticCulling } from '../src/culling.js'

const geometry = new T.BoxGeometry(1, 1, 1)
const material = new T.MeshBasicMaterial()
const group = new T.Group()
const mesh = new T.InstancedMesh(geometry, material, 2)
mesh.setMatrixAt(0, new T.Matrix4())
mesh.setMatrixAt(1, new T.Matrix4().makeTranslation(4, 0, 0))
group.add(mesh)

const state = setupStaticCulling(group)
assert.equal(state.culled.length, 1)
updateStaticCulling(state, 100, 1000)
assert.equal(mesh.visible, true)
updateStaticCulling(state, 600, 1000)
assert.equal(mesh.visible, false)
updateStaticCulling(state, 100, 1000)
assert.equal(mesh.visible, true)

const hidden = new T.InstancedMesh(geometry, material, 2)
hidden.visible = false
hidden.setMatrixAt(0, new T.Matrix4())
hidden.setMatrixAt(1, new T.Matrix4().makeTranslation(2, 0, 0))
group.add(hidden)
const second = setupStaticCulling(group)
updateStaticCulling(second, 600, 1000)
assert.equal(hidden.visible, false)
updateStaticCulling(second, 100, 1000)
assert.equal(hidden.visible, false)

console.log('2 static culling cases checked')
