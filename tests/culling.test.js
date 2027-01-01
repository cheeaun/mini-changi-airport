import assert from 'node:assert/strict'
import * as T from 'three'
import {
  setupExteriorDetail,
  setupStaticCulling,
  updateExteriorDetail,
  updateStaticCulling,
  viewCulling,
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

const near = new T.Group()
const nearMesh = new T.Mesh(geometry, material)
near.add(nearMesh)
const far = new T.Group()
far.position.set(40, 0, 0)
const farMesh = new T.Mesh(geometry, material)
far.add(farMesh)
const skipped = new T.Group()
skipped.position.set(40, 0, 0)
skipped.userData.noViewCull = true
skipped.add(new T.Mesh(geometry, material))
const scene = new T.Scene()
scene.add(near, far, skipped)
scene.updateMatrixWorld(true)
const camera = new T.OrthographicCamera(-4, 4, 4, -4, 0.1, 100)
camera.position.set(0, 0, 10)
camera.lookAt(0, 0, 0)
camera.updateMatrixWorld(true)
const view = viewCulling(0)
view.track(near)
view.track(far)
view.track(skipped)
view.update(camera)
assert.equal(view.inView(near), true)
assert.equal(view.inView(far), false)
assert.equal(view.inView(skipped), true)
assert.equal(far.userData.viewVisible, false)
let drawn = 0
const renderer = {
  render() {
    drawn++
    assert.equal(near.visible, true)
    assert.equal(far.visible, false)
  },
}
view.render(renderer, scene, camera)
assert.equal(drawn, 1)
assert.equal(far.visible, true)
far.position.x = 1
far.updateMatrixWorld(true)
view.update(camera)
assert.equal(view.inView(far), true)
assert.equal(far.userData.viewVisible, true)
const flat = new T.Group()
flat.scale.set(1, 0, 1)
flat.add(new T.Mesh(geometry, material))
scene.add(flat)
scene.updateMatrixWorld(true)
assert.equal(view.track(flat), false)

console.log('5 static culling cases checked')
