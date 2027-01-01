import { palm } from './landscape.js'
import { escalator } from './escalator.js'
import {
  T,
  Kit,
  pi,
  sin,
  cos,
  V,
  white,
  glass,
  dark,
  blue,
  gold,
  green,
  random,
  pick,
  slab,
  route,
  train,
  jet,
} from './kit.js'
const wood = 0xcb9057,
  mint = 0x72d6b3,
  coral = 0xf46554,
  stone = 0xe1d8c8,
  ink = 0x243754
export function traveller(color, walking = false) {
  const limbs = []
  let k = new Kit()
  k.ball(0xfab57f, 0, 1.48, 0, 0.86, 0.85, 0.84)
  k.ball(0x4c332e, 0, 1.65, -0.1, 0.93, 0.72, 0.83)
  k.ball(color, 0, 1.89, 0, 1, 0.49, 0.99)
  k.ball(color, 0, 1.81, 0.39, 0.99, 0.11, 0.73)
  k.cyl(color, 0, 0.9, 0, 0.71, 0.73)
  k.box(ink, 0, 0.92, -0.36, 0.59, 0.69, 0.36)
  for (let s of [-1, 1]) {
    k.ball(ink, s * 0.17, 1.47, 0.385, 0.085, 0.125, 0.08)
    const leg = walking ? new Kit() : k,
      arm = walking ? new Kit() : k
    const hip = walking ? 0.6 : 0,
      shoulder = walking ? 1.12 : 0
    arm.ball(0xfab57f, s * 0.42, 0.89 - shoulder, 0, 0.24, 0.56, 0.28)
    leg.cyl(ink, s * 0.18, 0.34 - hip, 0, 0.26, 0.52)
    leg.ball(white, s * 0.18, 0.14 - hip, 0.06, 0.34, 0.26, 0.52)
    if (walking) {
      const a = arm.finish(false),
        l = leg.finish(false)
      a.position.y = shoulder
      l.position.y = hip
      k.group.add(l, a)
      limbs.push({ l, a, s })
    }
  }
  if (walking) {
    k.group.sit = (amount) => {
      for (const { l, a } of limbs) {
        l.rotation.x = -1.2 * amount
        a.rotation.x = -0.82 * amount
      }
    }
    let phase = 0
    k.group.stride = (distance) => {
      phase += distance * 15
      for (const { l, a, s } of limbs) {
        const swing = distance > 0.0001 ? sin(phase) * s : 0
        l.rotation.x = 0.57 * swing
        a.rotation.x = -0.6 * swing
      }
    }
  }
  return k.finish(false)
}
export function cabinModel() {
  let c = new Kit()
  slab(c, white, 0, -0.1, 0, 10, 1.1, 23, 3)
  c.box(0x647998, 0, -0.09, 0, 8.7, 0.17, 20)
  for (let s of [-1, 1]) {
    c.box(white, 4.7 * s, 1.51, 0, 0.56, 3.2, 19)
    for (let j = -4; j <= 4; j++) {
      c.ball(0x62c7eb, 4.38 * s, 2.14, j * 2, 0.17, 1.07, 0.76)
    }
    for (let j = -3; j <= 3; j++)
      for (let i = 0; i < 2; i++) {
        let x = s * (1.83 + i * 1.52),
          z = j * 2.5
        c.box(dark, x, 0.48, z, 1.39, 0.89, 1.35)
        c.box(0x3769a2, x, 1.29, z + 0.49, 1.39, 1.91, 0.37)
        c.box(white, x, 2.1, z + 0.48, 0.82, 0.41, 0.41)
        c.box(ink, x, 1.6, z + 0.7, 0.96, 0.64, 0.07)
        c.box(0x83cfea, x, 1.6, z + 0.75, 0.85, 0.55, 0.035)
        c.box(gold, x, 1, z + 0.74, 0.65, 0.059, 0.08)
      }
  }
  c.box(white, 0, 1.64, -10, 8, 3.36, 0.52)
  c.box(dark, 0, 1.46, -9.68, 1.9, 3, 0.14)
  return c.finish()
}
export function hotel() {
  let k = new Kit(),
    box = k.box.bind(k),
    cyl = k.cyl.bind(k),
    blocks = [],
    resources = [],
    name = 'Pool courtyard',
    accent = 0x9d6b4d
  function block(x, z, w, d, level = 0) {
    blocks.push([x, z, w / 2 + 0.35, d / 2 + 0.35, level])
  }
  function sign(text, x, y, z, w, h, color = ink, fg = '#fff') {
    let c = document.createElement('canvas')
    c.width = 768
    c.height = Math.round((768 * h) / w)
    let ctx = c.getContext('2d')
    ctx.fillStyle = '#' + color.toString(16).padStart(6, '0')
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = fg
    ctx.font = 'bold ' + c.height * 0.66 + 'px Arial'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 384, c.height * 0.54, 720)
    let map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    let mat = new T.MeshBasicMaterial({ map }),
      geo = new T.PlaneGeometry(w, h)
    let mesh = new T.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    k.group.add(mesh)
    resources.push(map, geo, mat)
    box(color, x, y, z - 0.16, w, h, 0.3)
  }
  function plant(x, z, s = 1, y = 0) {
    cyl(white, x, y + 0.4, z, 1.65 * s, 0.84)
    cyl(wood, x, y + 0.83, z, 1.46 * s, 0.08)
    k.tree(x, y + 0.82, z, s)
    block(x, z, s * 1.6, s * 1.6, y)
  }
  function bench(x, z, c, y = 0) {
    for (let j = -1; j <= 1; j++) {
      box(c, x + j * 1.2, y + 0.61, z, 1.15, 0.31, 1.21)
      box(c, x + j * 1.2, y + 1.03, z - 0.5, 1.15, 0.93, 0.24)
      for (let s of [-1, 1])
        cyl(dark, x + j * 1.2 + s * 0.4, y + 0.26, z, 0.1, 0.52)
    }
    block(x, z, 3.6, 1.25, y)
  }
  slab(k, 0x95b5c4, 0, -0.48, 0, 49, 1.7, 33, 1.5)
  slab(k, white, 0, -0.05, 0, 49, 0.63, 33, 1.5)
  for (let x = -23; x <= 23; x += 2)
    for (let z = -15; z <= 15; z += 2)
      box(
        (x + z) % 4 === 0 ? 0xf3efe4 : 0xeae7db,
        x,
        -0.04,
        z,
        1.98,
        0.08,
        1.98,
      )
  // Rear gallery and glazed curtain wall.
  box(0x9ed5e8, 0, 6, -16, 48, 12, 0.42)
  for (let j = -23; j <= 23; j += 2) box(white, j, 6, -15.7, 0.14, 12, 0.2)
  for (let j = 1; j <= 12; j += 3) box(white, 0, j, -15.7, 48, 0.2, 0.2)
  box(stone, 0, 4.61, -12.5, 48, 0.78, 7)
  box(wood, 0, 4.67, -8.96, 48, 0.44, 0.19)
  for (let x = -23; x <= 23; x += 5) cyl(white, x, 2.35, -9.75, 0.68, 4.7)
  for (let [x, w] of [
    [-6.5, 35],
    [19.5, 9],
  ]) {
    box(0x97c7d4, x, 5.54, -9.13, w, 1, 0.12)
    box(white, x, 6.1, -9.13, w, 0.15, 0.23)
  }
  for (let s of [-1, 1]) {
    box(0xadd9df, 23.9 * s, 1.04, 3, 0.25, 2.1, 24)
    for (let j = -8; j <= 15; j += 3)
      box(white, 23.9 * s, 1.12, j, 0.34, 2.26, 0.18)
  }
  // Escalator between the concourse and gallery.
  const scale = 0.18
  const bank = escalator({
    origin: V(13 * scale, 0.012, 2 * scale),
    run: 11 * scale,
    rise: 5 * scale,
    yaw: pi,
  })
  const wrapper = new T.Group()
  wrapper.scale.setScalar(1 / scale)
  wrapper.add(bank.group)
  k.group.add(wrapper)
  sign('↑  Rooms', 13, 6.9, -14.8, 5.4, 1.31)
  // Shopfronts below the gallery.
  const shopNames = ['Lift', 'Pool towels', 'Lounge', 'Dining']
  for (let j = 0; j < 4; j++) {
    let x = -19 + j * 8.3,
      c = [coral, accent, 0x4e9d86, wood][j]
    box(dark, x, 2, -10, 8, 4, 2)
    sign(shopNames[j], x, 3.62, -8.76, 7.8, 1.02, c)
    for (let i = -3; i <= 3; i++) {
      box(0xffdf9f, x + i, 0.99, -8.85, 0.9, 1.96, 0.19)
      box(white, x + i, 2.77, -8.45, 0.97, 0.14, 1.1, 0.0, 0, 0.18)
      box(i % 2 ? white : c, x + i, 2.62, -7.93, 0.96, 0.32, 0.14)
    }
    box(wood, x, 0.64, -8.19, 6.9, 1.28, 1)
    box(white, x, 1.32, -8.19, 7.1, 0.13, 1.2)
    block(x, -8.4, 7.4, 2)
  }
  for (let x of [-21, -14, -6, 1, 19]) {
    bench(x, -11.25, accent, 5)
    plant(x + 2.6, -13, 0.7, 5)
  }
  sign('Crowne Plaza', -12, 10.2, -15.28, 14, 2.25, accent)
  for (let s of [-1, 1]) {
    plant(s * 21, 13, 1.24)
    if (s > 0) plant(s * 21, -5, 1.38)
    bench(s * 6, 12, accent)
  }
  slab(k, white, -2, 0.22, 2, 21, 0.32, 12, 3)
  slab(k, 0x44cde2, -2, 0.28, 2, 20, 0.12, 11, 3)
  block(-2, 2, 21, 12)
  for (let i = 0; i < 8; i++) {
    box(0x96e3ed, -10 + random() * 15, 0.36, -2 + random() * 8, 1.7, 0.04, 0.15)
    let x = i < 4 ? -13.5 : 17,
      z = (i % 4) * 3 + 3
    box(wood, x, 0.4, z, 4, 0.44, 2)
    box(white, x, 0.7, z, 3.9, 0.24, 1.88)
    box(mint, x + 1.36, 0.93, z, 1, 0.32, 1.88)
    block(x, z, 4, 2)
  }
  // Keep the palm islands inside the existing pool boundary.
  for (const [x, z] of [
    [-9, 0],
    [-5, 2],
    [-1, 0],
    [3, 2],
    [6, 0],
  ]) {
    box(white, x, 0.48, z, 2.4, 0.35, 2.4)
    box(green, x, 0.68, z, 2.1, 0.1, 2.1)
    palm(k, x, 0.73, z, 3.4)
  }
  // Lift from the lobby, along the edge of the sun deck.
  box(wood, -19.78, 1.38, -5.97, 2.7, 2.76, 1.51)
  box(white, -19.78, 2.79, -5.97, 2.81, 0.13, 1.64)
  for (const sign of [-1, 1])
    box(0x759ca8, -19.78 + 0.51 * sign, 1.18, -5.18, 0.975, 2.36, 0.12)
  sign('Lobby ↓', ink, -19.78, 2.53, -5.08, 2, 0.36)
  block(-19.78, -5.97, 2.7, 1.51)
  let player = traveller(coral)
  player.userData.viewDynamic = true
  player.visible = false
  let group = new T.Group()
  group.add(k.group, player)
  for (let j = 0; j < 9; j++) {
    let guest = traveller(pick([blue, gold, mint, accent]))
    guest.position.set(
      j < 5 ? -9 + j * 4.3 : 21,
      0,
      j < 5 ? 9 : -2 + (j - 5) * 3,
    )
    guest.rotation.y = random() * 6
    guest.scale.setScalar(0.82)
    k.group.add(guest)
  }
  function clear(x, z, y = 0) {
    if (Math.abs(x) > 23.25 || z > 15.4 || z < -15.4) return false
    if (!y && (z < -7.2 || (x > 10.9 && x < 15.1 && z < 2.12))) return false
    if (y && z > -9.45) return false
    return !blocks.some(
      ([u, v, w, d, h]) =>
        h === y && Math.abs(x - u) < w && Math.abs(z - v) < d,
    )
  }
  let level = 0,
    ride = 0,
    step = 0
  function move(v, dt, run = false) {
    let p = player.position
    if (ride) {
      const { up, start, from, initial } = ride
      bank.update(bank.belt + dt * bank.speed)
      const d = bank.belt - start
      if (d < 0) {
        p.copy(from).lerp(
          ride.entry.clone().divideScalar(scale),
          (bank.belt - initial) / (start - initial),
        )
      } else if (d < bank.run) {
        p.copy(bank.point(up, d)).divideScalar(scale)
      } else {
        p.copy(ride.exit).divideScalar(scale)
        const t = Math.min(1, (d - bank.run) / 0.186)
        p.z += (up ? -1 : 1) * t
        p.x += (13 - p.x) * t
        p.y -= (t * 0.012) / scale
        if (t === 1) {
          level = up ? 5 : 0
          p.y = level
          ride = null
        }
      }
      return 'Riding the escalator'
    }
    if (v.lengthSq()) {
      player.rotation.y = Math.atan2(v.x, v.z)
      const speed = run ? 15 : 6
      step += dt * speed * 2.3
      let x = p.x + v.x * dt * speed,
        z = p.z + v.z * dt * speed
      if (
        Math.abs(x - 13) < 1.45 &&
        (level ? x >= 12.85 : x <= 13.15) &&
        ((level === 0 && v.z < 0 && p.z >= 2.1 && z < 2.4) ||
          (level === 5 && v.z > 0 && p.z <= -9.45 && z > -9.72))
      ) {
        ride = {
          ...bank.ticket(!level, 0.16),
          from: p.clone(),
          initial: bank.belt,
        }
        player.rotation.y = level ? 0 : pi
      } else {
        if (clear(x, p.z, level)) p.x = x
        if (clear(p.x, z, level)) p.z = z
      }
      p.y = level + 0.12 * Math.abs(sin(step))
    } else p.y = level
    return level ? 'Gallery · Escalator ↓' : 'WASD or hold to walk'
  }
  k.finish()
  return {
    group,
    name,
    player,
    move,
    spawn(p) {
      if (!clear(p.x, p.z)) return false
      level = ride = 0
      player.position.copy(p)
      player.visible = true
      return true
    },
    get riding() {
      return !!ride
    },
    update(t, m, dt = 0) {
      if (!ride && dt) bank.update(bank.belt + dt * bank.speed)
    },
    dispose() {
      resources.forEach((r) => r.dispose())
    },
  }
}

// Level 2 occupies the west side of the podium. Its covered entrance
// reaches T3 beyond the end of the pool terrace on the next floor.
export function hotelLobby() {
  const k = new Kit(),
    player = new T.Object3D()
  const extent = { x: -17.53, z: -37.5 }
  const local = ({ x, z }) => V(x - extent.x, 0, z - extent.z)
  const inside = (x, z) =>
    (Math.abs(x) < 1.16 && Math.abs(z) < 5.27) ||
    (Math.abs(x + 0.36) < 0.445 && z > 5.22 && z < 7.28)
  const clear = (x, z) =>
    inside(x, z) &&
    (z > 5.22 ||
      (x > -0.92 &&
        x < 0.91 &&
        z > -4.84 &&
        (x > -0.47 || Math.abs(z) > 1.92) &&
        (x < 0.46 || Math.abs(z - 3.94) > 0.63) &&
        (x < 0.64 || Math.abs(z) > 1.79)))
  k.box(0x8a7263, 0, -0.077, 0, 2.44, 0.135, 10.68)
  k.box(0xede1c9, 0, -0.013, 0, 2.43, 0.026, 10.65)
  k.box(0xf7f1df, -0.36, -0.054, 6.29, 0.96, 0.108, 1.964)
  for (const sign of [-1, 1]) {
    k.box(0x6998a8, sign * 1.19, 0.18, 0, 0.05, 0.36, 10.58)
    k.box(0x875c40, sign * 1.19, 0.372, 0, 0.075, 0.036, 10.61)
    k.box(0x8ab3c6, -0.36 + sign * 0.457, 0.096, 6.29, 0.042, 0.192, 1.964)
    for (let z = -5; z < 5.25; z += 0.41)
      k.box(0xe1b887, sign * 1.16, 0.19, z, 0.044, 0.38, 0.046)
    for (const z of [-4.36, -2.42, 2.35, 4.82]) {
      k.cyl(0xf7ecdb, sign * 0.91, 0.077, z, 0.25, 0.147)
      k.tree(sign * 0.91, 0.137, z, 0.139)
    }
  }
  k.box(0x966e51, -0.73, 0.114, 0, 0.393, 0.225, 3.55)
  k.box(0xfff8df, -0.73, 0.231, 0, 0.414, 0.034, 3.61)
  for (let j = -2; j <= 2; j++) {
    k.box(0x274764, -0.75, 0.295, j * 0.705, 0.07, 0.111, 0.17)
    k.box(0xd0ab77, 0.877, 0.077, j * 0.696, 0.3, 0.151, 0.604)
    k.box(0x558581, 0.993, 0.17, j * 0.696, 0.097, 0.18, 0.604)
  }
  k.box(0x957356, 0.81, 0.267, 3.94, 0.565, 0.533, 1.097)
  for (const j of [-1, 1]) {
    k.box(0x4e6875, 0.517, 0.231, 3.94 + j * 0.249, 0.031, 0.451, 0.451)
    k.box(0xd5dbd7, 0.496, 0.21, 3.94 + j * 0.249, 0.021, 0.416, 0.39)
    k.box(0x85eadb, 0.492, 0.477, 3.94 + j * 0.249, 0.015, 0.032, 0.133)
  }
  const group = k.finish()
  group.add(player)
  return {
    group,
    player,
    local,
    extent,
    name: 'Hotel lobby',
    contains: (x, z) => inside(x - extent.x, z - extent.z),
    spawn(p) {
      if (!clear(p.x, p.z)) return false
      player.position.copy(p)
      return true
    },
    move(v, dt, run) {
      const p = player.position,
        d = dt * (run ? 2.85 : 1.14)
      if (v.lengthSq()) player.rotation.y = Math.atan2(v.x, v.z)
      if (clear(p.x + d * v.x, p.z)) p.x += v.x * d
      if (clear(p.x, p.z + d * v.z)) p.z += v.z * d
      return 'Hotel lobby'
    },
    update() {},
    dispose() {},
  }
}
