import { animateInstances } from './shader-motion.js'
import {
  Kit,
  V,
  white,
  dark,
  gold,
  pi,
  sin,
  cos,
  animatedHallMaterial,
} from './kit.js'

// The two T1 map markers represent the two halves of the 1,216-drop
// installation. Both use the same phase so travelling waves meet in the middle.
function kinetic(k, x, z, anim) {
  const field = new Kit()
  for (let i = 0; i < 38; i++)
    for (let j = 0; j < 16; j++) {
      const u = (i - 18.5) * 0.056,
        v = (j - 7.5) * 0.057
      field.ball(
        [0xd16e39, 0xb95931, 0xfa9749][(i + j) % 3],
        u,
        0,
        v,
        0.042,
        0.067,
        0.042,
      )
      field.box(0xc47e48, u, 0.039, v, 0.015, 0.043, 0.015)
      field.box(0xb5a794, u, 0.5, v, 0.0025, 1, 0.0025)
    }
  const rows = field.finish(false)
  rows.userData.dynamic = true
  rows.position.set(x, 0, z)
  rows.children.forEach((o) => (o.frustumCulled = false))
  const time = { value: 0 }
  const material = animatedHallMaterial('kinetic-rain', (shader) =>
    animateInstances(shader, {
      declarations: 'uniform float kineticTime;',
      uniforms: { kineticTime: time },
      body: `
  float sx = length(instanceBase[0].xyz);
  float u = instanceBase[3].x;
  float v = instanceBase[3].z;
  float y = 1.0
    + 0.28 * sin(3.7 * u + 1.83 * kineticTime + v * 3.0)
    + 0.16 * cos(5.25 * v - 1.34 * kineticTime)
    + 0.1 * sin(1.76 * kineticTime + 7.0 * u * v);
  animatedMatrix = instanceBase;
  if (sx < 0.006) {
    animatedMatrix[1].y = 1.72 - y;
    animatedMatrix[3].y = (y + 1.78) * 0.5;
  } else animatedMatrix[3].y = instanceBase[3].y + y;
`,
    }),
  )
  material.name = 'Kinetic Rain'
  for (const mesh of rows.children) mesh.material = material
  rows.userData.dispose = () => material.dispose()
  k.group.add(rows)
  anim.push((t) => {
    time.value = t
  })
}

function clouds(k, x, z, anim) {
  // Each cable-suspended unit consists of open, bent aluminium loops.
  for (let i = 0; i < 6; i++) {
    const cloud = new Kit()
    for (let j = 0; j < 8; j++) {
      const a = (j * pi) / 4
      const point = (t) => {
        const r = 0.105 + 0.82 * (1 - cos(t)) * 0.5
        const w = 0.152 * sin(t)
        return [
          r * cos(a) - w * sin(a),
          0.205 * sin(a * 2) + 0.105 * cos(t),
          r * sin(a) + w * cos(a),
        ]
      }
      for (let f = 0; f < 14; f++) {
        const p = point((f * pi) / 7),
          q = point(((f + 1) * pi) / 7)
        cloud.line(0x9eabb7, p, q, 0.046)
        cloud.line(
          [0xffdbad, 0xff99c5, 0xfff3dd, 0x99e2fc][(i + j) % 4],
          V(...p).setY(p[1] + 0.022),
          V(...q).setY(q[1] + 0.022),
          0.033,
        )
      }
    }
    const obj = cloud.finish(false)
    obj.userData.dynamic = true
    k.group.add(obj)
    anim.push((t) => {
      obj.position.set(x, 1.49 + 0.23 * sin(i * 1.15 + t), z + i * 3.56)
      obj.rotation.set(
        0.38 * sin(t + i),
        t * 0.14 + i,
        0.65 + 0.29 * cos(t + i),
      )
    })
  }
}

function pond(k, x, z, anim, dream) {
  k.cyl(0x427e6a, x, 0.087, z, 2.12, 0.15, 2.68)
  k.cyl(0x2c96ab, x, 0.17, z, 1.76, 0.043, 2.31)
  for (let i = 0; i < 7; i++) {
    const fish = new Kit()
    fish.ball(i % 2 ? gold : 0xff7446, 0, 0, 0, 0.134, 0.059, 0.059)
    fish.ball(white, 0.018, 0, 0, 0.043, 0.063, 0.062)
    fish.box(0xffb46e, -0.073, 0, 0, 0.038, 0.023, 0.059)
    const o = fish.finish(false)
    o.userData.dynamic = true
    k.group.add(o)
    anim.push((t) => {
      const a = i + t * (0.35 + i * 0.047)
      o.position.set(
        x + (0.19 + 0.081 * i) * sin(a),
        0.211,
        z + (0.36 + 0.085 * i) * cos(a),
      )
      o.rotation.y = a
    })
  }
  for (let i = 0; i < 45; i++) {
    const a = i * 2.4,
      u = x + 0.93 * sin(a),
      v = z + 1.2 * cos(a)
    k.ball(
      [0x287751, 0x49aa65, 0x8cc957][i % 3],
      u,
      0.21,
      v,
      0.28,
      0.16 + 0.23 * sin(i) ** 2,
      0.32,
    )
    if (i % 2 === 0)
      k.ball(i % 4 ? 0xff729b : 0xffdc65, u, 0.39, v, 0.106, 0.092, 0.102)
  }
  if (dream) {
    for (let i = -4; i <= 4; i++) {
      k.box(0x75c6ce, x, 0.243, z + 0.261 * i, 0.44, 0.038, 0.242)
      for (const s of [-1, 1])
        k.box(
          0xc2f2e7,
          x + s * 0.209,
          0.274,
          z + 0.261 * i,
          0.029,
          0.035,
          0.264,
        )
    }
    for (let i = 0; i < 18; i++) {
      let a = Math.floor(i / 9) * pi + 0.49 + 0.266 * (i % 9)
      const u = x + sin(a) * 0.86,
        v = z + cos(a) * 1.16,
        h = 0.69 + 0.55 * cos(i * 2.4) ** 2
      k.line(
        0x538f50,
        [u, 0.25, v],
        [u + 0.24 * sin(a), h, v + 0.18 * cos(a)],
        0.108,
      )
      for (let b = 0; b < 7; b++) {
        const f = b / 6
        k.ball(
          [0x32824a, 0x4ba347, 0xa2cd4d][b % 3],
          u + 0.22 * f * sin(a) + 0.081 * cos(i + b),
          0.29 + (h - 0.29) * f,
          v + 0.18 * f * cos(a) + 0.067 * sin(i + b),
          0.18 + 0.17 * f,
          0.22,
          0.26,
        )
      }
      k.ball(0xffdf74, u + 0.26 * sin(a), h + 0.12, v + 0.18 * cos(a), 0.098)
    }
  } else
    for (let i = 0; i < 4; i++) {
      const u = x + (i % 2 ? -0.57 : 0.57),
        v = z + (i < 2 ? -0.67 : 0.67)
      const h = 0.95 + 0.28 * sin(i * 2.34)
      for (let j = 0; j < 18; j++) {
        const a = (j * pi) / 9
        for (let b = 0; b < 5; b++) {
          const pt = (f) => [
            u + (0.054 + 0.35 * f * f) * sin(a),
            0.22 + f * h,
            v + (0.054 + 0.35 * f * f) * cos(a),
          ]
          k.line(
            [0xe16857, 0xffba48, 0x53bdd3, 0xf38fad, 0x71c565][(b + j + i) % 5],
            pt(b / 5),
            pt((b + 1) / 5),
            0.053 + 0.016 * b,
          )
        }
        k.ball(
          j % 2 ? 0xff92b8 : white,
          u + 0.245 * sin(a),
          h + 0.24,
          v + 0.245 * cos(a),
          0.127,
          0.185,
          0.114,
        )
      }
    }
}
function crystals(k, x, z) {
  for (let i = 0; i < 12; i++) {
    const u = x + 0.39 + 0.43 * sin(i * 2.4),
      v = z + 0.78 * cos(i * 2.4),
      h = 0.59 + (0.88 * ((i * 5) % 12)) / 11
    const r = 0.126 + (0.081 * (i % 4)) / 3
    k.ball(0x57ad63, u, 0.14, v, 0.33, 0.29, 0.37)
    k.cyl(0xc7985a, u, h * 0.5, v, 0.031, h)
    k.ball(0xffc678, u, h, v, r * 1.03)
    for (let j = 0; j < 32; j++) {
      const dy = (j - 15.5) / 16,
        d = Math.sqrt(1 - dy * dy),
        a = j * 2.4
      const end = [u + r * d * sin(a), h + r * dy, v + r * d * cos(a)]
      k.line(0xdcc595, [u, h, v], end, 0.012)
      k.ball([0xffe8a7, 0xb1edfe, white, 0xff9f65][j % 4], ...end, 0.074)
    }
  }
}

function canopy(k, x, z, title, anim) {
  if (/Maze/.test(title)) {
    const hedge = title.startsWith('Hedge')
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        const u = x + i * 0.235,
          v = z + j * 0.235,
          turn = Math.abs((i + j * 3) % 5) > 1
        const h = hedge ? 0.234 : 0.391
        k.box(
          hedge ? 0x488849 : 0x7eabbf,
          u,
          h / 2,
          v,
          turn ? 0.09 : 0.254,
          h,
          turn ? 0.25 : 0.079,
        )
        k.box(
          hedge ? 0x7fc356 : 0xdfeded,
          u,
          h,
          v,
          turn ? 0.088 : 0.257,
          0.032,
          turn ? 0.251 : 0.082,
        )
      }
  } else if (/Net$/.test(title)) {
    for (let i = -9; i <= 9; i++)
      for (let j = -9; j < 9; j++) {
        const point = (a, b) => [
          x + a * 0.074,
          0.19 + (0.29 * (a * a + b * b)) / 162,
          z + b * 0.112,
        ]
        const color = (i + j) % 2 ? 0x42b97e : 0x96db49
        k.line(color, point(i, j), point(i, j + 1), 0.015)
        k.line(color, point(j, i), point(j + 1, i), 0.015)
      }
    for (let s of [-1, 1])
      for (let j = -3; j <= 3; j++) {
        k.cyl(0xb88856, x + s * 0.69, 0.39, z + j * 0.339, 0.049, 0.78)
        if (j < 3)
          k.box(
            0x418b55,
            x + s * 0.69,
            0.78,
            z + j * 0.339 + 0.17,
            0.034,
            0.04,
            0.346,
          )
      }
  } else if (/Canopy Bridge/.test(title)) {
    for (let j = -10; j <= 10; j++) {
      const u = x + j * 0.226,
        v = z + 0.41 * (j / 10) ** 2
      k.box(0x9cd5e4, u, 0.064, v, 0.226, 0.088, 0.354)
      for (let s of [-1, 1]) {
        k.box(white, u, 0.187, v + s * 0.175, 0.018, 0.235, 0.016)
        k.box(0x528599, u, 0.306, v + s * 0.175, 0.23, 0.024, 0.025, -0.034 * j)
      }
    }
  } else if (/Foggy/.test(title)) {
    const mist = new Kit()
    for (let i = 0; i < 4; i++) {
      let u = x + 0.53 * sin((i * pi) / 2),
        v = z + 0.53 * cos((i * pi) / 2)
      k.cyl(0x90c354, u, 0.052, v, 0.81, 0.097)
      k.cyl(0x599754, u, 0.103, v, 0.57, 0.018)
      for (let j = 0; j < 11; j++)
        mist.ball(
          0xd9f2e9,
          u + 0.16 * sin(j),
          0.157 + 0.052 * sin(i + j),
          v + 0.15 * cos(j),
          0.14,
          0.072,
          0.14,
        )
    }
    const fog = mist.finish(false)
    fog.userData.dynamic = true
    k.group.add(fog)
    anim.push((t) => (fog.position.y = 0.038 + 0.039 * sin(t * 2)))
  } else if (/Slides/.test(title)) {
    for (let i = 0; i < 4; i++) {
      const pt = (t) => [
        x + 0.8 * t * cos((i * pi) / 2 + 0.42 * t),
        0.094 + 0.68 * (1 - t) ** 2,
        z + 0.8 * t * sin((i * pi) / 2 + 0.42 * t),
      ]
      for (let j = 0; j < 14; j++)
        k.line(
          i % 2 ? 0xaebcc2 : 0xffcb55,
          pt(j / 14),
          pt((j + 1) / 14),
          0.26,
          0.071,
        )
    }
  } else if (/Topiary/.test(title)) {
    for (let s of [-1, 1]) {
      const u = x + s * 0.365
      k.ball(0x559947, u, 0.42, z, 0.52, 0.54, 0.85)
      k.ball(0x69b44a, u, 0.77, z + 0.27, 0.45, 0.48, 0.47)
      for (let b of [-1, 1]) {
        k.ball(0x76b849, u + b * 0.19, 0.91, z + 0.25, 0.16)
        k.ball(dark, u + b * 0.085, 0.82, z + 0.475, 0.047)
        for (let t of [-1, 1])
          k.cyl(0x428c41, u + b * 0.14, 0.16, z + 0.21 * t, 0.11, 0.31)
      }
      k.ball(0xabe266, u, 0.715, z + 0.49, 0.21, 0.145, 0.12)
    }
  } else return false
  return true
}
export function installation(k, { x, z, title }, anim) {
  if (/Kinetic Rain/i.test(title)) kinetic(k, x, z, anim)
  else if (title === 'Petalclouds') clouds(k, x, z, anim)
  else if (title === 'Dreamscape' || title === 'Enchanted Garden')
    pond(k, x, z, anim, title === 'Dreamscape')
  else if (title === 'Crystal Garden') crystals(k, x, z)
  else if (title === 'Cactus Garden') {
    k.cyl(0xd5ba85, x, 0.07, z, 1.8, 0.139)
    for (let i = 0; i < 14; i++) {
      const u = x + 0.75 * sin(i * 2.4),
        v = z + 0.68 * cos(i * 2.4),
        h = 0.29 + 0.48 * sin(i) ** 2
      k.cyl(0xc46946, u, 0.185, v, 0.26, 0.14)
      k.cyl(0x388960, u, h / 2 + 0.24, v, 0.139, h)
      for (let s of [-1, 1]) {
        k.box(0x619d55, u + 0.072 * s, 0.41, v, 0.17, 0.06, 0.074)
        k.ball(0x6ca65c, u + 0.14 * s, 0.49, v, 0.098, 0.231, 0.094)
      }
      k.ball(0xff7975, u, 0.26 + h, v, 0.094)
    }
  } else return canopy(k, x, z, title, anim)
  return true
}
