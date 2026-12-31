import assert from 'node:assert/strict'
import * as T from 'three'
import {
  setupExteriorDetail,
  setupStaticCulling,
  updateExteriorDetail,
  updateStaticCulling,
} from '../src/culling.js'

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
updateStaticCulling(state, 900, 1000)
assert.equal(mesh.visible, false)
updateStaticCulling(state, 100, 1000)
assert.equal(mesh.visible, true)

const hidden = new T.InstancedMesh(geometry, material, 2)
hidden.visible = false
hidden.setMatrixAt(0, new T.Matrix4())
hidden.setMatrixAt(1, new T.Matrix4().makeTranslation(2, 0, 0))
group.add(hidden)
const second = setupStaticCulling(group)
updateStaticCulling(second, 900, 1000)
assert.equal(hidden.visible, false)
updateStaticCulling(second, 100, 1000)
assert.equal(hidden.visible, false)

const roof = new T.Group()
roof.userData.noCull = true
const roofMesh = new T.InstancedMesh(geometry, material, 2)
roofMesh.setMatrixAt(0, new T.Matrix4())
roofMesh.setMatrixAt(1, new T.Matrix4().makeTranslation(1, 0, 0))
roof.add(roofMesh)
group.add(roof)
const third = setupStaticCulling(group)
assert.equal(
  third.culled.some(({ object }) => object === roofMesh),
  false,
)
updateStaticCulling(third, 900, 1000)
assert.equal(roofMesh.visible, true)

const detail = new T.Group()
detail.userData.exteriorDetail = true
const detailMesh = new T.Mesh(geometry, material)
detail.add(detailMesh)
group.add(detail)
const exterior = setupExteriorDetail(group)
updateExteriorDetail(exterior, false)
assert.equal(detailMesh.layers.mask, 1)
updateExteriorDetail(exterior, true)
assert.equal(detailMesh.layers.mask, 0)
updateExteriorDetail(exterior, false)
assert.equal(detailMesh.layers.mask, 1)

console.log('4 static culling cases checked')
