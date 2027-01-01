import { stops } from './basement.js'
import { Kit, V, white, dark, gold, pi, sin, cos } from './kit.js'

import layout from '../data/layout.json' with { type: 'json' }
export function walkways(k, level, anim, offset) {
  const belts = layout.belts[level].map(([x, z, u, v, width, length]) => ({
    center: V(x, 0, z),
    axis: V(u, 0, v),
    width,
    length,
  }))
  for (const { center, axis, width: w, length: d } of belts) {
    const m = new Kit()
    m.box(0x354f60, 0, 0.023, 0, w, 0.04, d)
    m.box(0x7192a1, 0, 0.042, 0, w * 0.85, 0.009, d - 0.12)
    for (let z = -d / 2 + 0.1; z < d / 2 - 0.09; z += 0.055)
      m.box(0xb5c8c9, 0, 0.049, z, w * 0.81, 0.004, 0.008)
    for (const s of [-1, 1]) {
      m.box(0x90c5d4, s * w * 0.5, 0.093, 0, 0.022, 0.134, d - 0.09)
      m.box(dark, s * w * 0.5, 0.166, 0, 0.031, 0.023, d - 0.097)
      m.box(gold, 0, 0.048, s * (d / 2 - 0.053), w * 0.93, 0.007, 0.024)
      for (const t of [-1, 1]) {
        m.ball(
          t < 0 ? 0x42efac : 0xff7159,
          s * w * 0.5,
          0.11,
          t * (d / 2 - 0.04),
          0.032,
        )
        m.line(
          dark,
          [s * w * 0.5, 0.166, t * (d / 2 - 0.071)],
          [s * w * 0.5, 0.045, t * (d / 2 - 0.018)],
          0.025,
        )
      }
    }
    const yaw = Math.atan2(axis.x, axis.z)
    k.merge(m, center.x, 0, center.z, yaw)
    const arrow = new Kit()
    for (const s of [-1, 1])
      arrow.stroke(0xeaffe9, [s * 0.052, 0, -0.033], [0, 0, 0.022], 0.017)
    const mover = arrow.finish(false)
    mover.userData.viewDynamic = true
    k.group.add(mover)
    mover.rotation.y = yaw
    anim.push((t) => {
      const run = d - 0.28
      mover.position
        .copy(center)
        .addScaledVector(axis, ((t * 0.062) % run) - run / 2)
        .setY(0.061 + offset(mover.position.x, mover.position.z))
    })
  }
  return belts
}

export function publicBus() {
  const k = new Kit()
  k.box(0x8cc740, 0, 0.172, 0, 0.278, 0.248, 1.174)
  k.box(0x2a4358, 0, 0.217, 0, 0.287, 0.138, 1.193)
  k.box(0xeeeedc, 0, 0.302, 0, 0.28, 0.04, 1.19)
  k.box(0xe1dfdb, 0, 0.342, -0.16, 0.23, 0.05, 0.51)
  k.box(0xffb330, 0, 0.265, 0.6, 0.19, 0.032, 0.009)
  for (const s of [-1, 1]) {
    for (let j = -4; j < 5; j++)
      k.box(0x587489, 0.143 * s, 0.212, j * 0.119, 0.011, 0.123, 0.009)
    for (const z of [-0.356, 0.247]) {
      k.cyl(0x202d36, 0.138 * s, 0.067, z, 0.127, 0.035, 0.127, 0, pi / 2)
      k.cyl(0xb7c8c8, 0.159 * s, 0.067, z, 0.061, 0.012, 0.061, 0, pi / 2)
    }
    for (const t of [-1, 1])
      k.box(
        t > 0 ? white : 0xff6254,
        s * 0.093,
        0.111,
        t * 0.59,
        0.048,
        0.03,
        0.019,
      )
  }
  // Two pairs of sliding doors on the kerb side. T2 has a left-side
  // platform in the direction of travel.
  const doors = []
  for (const d of [-0.094, 0.454]) {
    k.box(0x203644, 0.145, 0.162, d, 0.012, 0.238, 0.134)
    for (const sign of [-1, 1]) {
      const door = new Kit()
      door.box(0x94d644, 0, 0, 0, 0.01, 0.233, 0.064)
      door.box(0x446071, 0.006, 0.027, 0, 0.008, 0.151, 0.054)
      door.box(0x182e44, 0.007, 0, -sign * 0.029, 0.01, 0.222, 0.006)
      const leaf = door.finish(false)
      k.group.add(leaf)
      doors.push({ leaf, d, sign })
    }
  }
  const bus = k.finish(false)
  bus.open = (f) => {
    for (const { leaf, d, sign } of doors)
      leaf.position.set(0.155, 0.165, d + sign * (0.033 + 0.062 * f))
  }
  bus.open(0)
  return bus
}

// Local Z follows the vehicle lane. The mapped passenger bay sits to its
// left in the bus's direction of travel. T2 has five linear stopping bays.
export function publicBays(parent, level, labels, anim) {
  const stop = stops[level]
  if (!stop) return () => false
  const [x, z, yaw, length, bays] = stop
  const k = new Kit()
  const s = sin(yaw),
    c = cos(yaw)
  const side = level === 't1.b2' ? -1 : 1
  k.box(0x526375, 0, 0.022, 0, 1.23, 0.036, length)
  for (let d = -length / 2 + 0.24; d < length / 2; d += 0.67)
    k.box(white, 0, 0.045, d, 0.018, 0.006, 0.34)
  if (level === 't2.b1') {
    // Keep the centre open in the cutaway. Edge beams, recesses, light
    // fittings and paired kerbs delineate the sheltered basement lane.
    k.box(0xc1b9a5, -0.808, 0.313, 0, 0.082, 0.583, length)
    k.box(0x8299a7, -0.736, 0.599, 0, 0.285, 0.071, length)
    k.box(0xe1d9c1, 0.823, 0.05, 0, 0.416, 0.057, length)
    k.box(0xeca927, 1.025, 0.086, 0, 0.032, 0.01, length)
    for (let d = -length / 2 + 0.25; d < length / 2; d += 0.254)
      k.box(0xf1bc32, 0.953, 0.08, d, 0.06, 0.009, 0.233)
    for (let d = -length / 2 + 0.83; d < length / 2; d += 1.51) {
      k.box(0xfffbd7, -0.572, 0.579, d, 0.085, 0.032, 0.307)
      for (const s of [-1, 1]) {
        k.cyl(0x8196a1, -0.549, 0.157, d + 0.34 * s, 0.026, 0.2)
        k.cyl(0xffdc64, -0.549, 0.226, d + 0.34 * s, 0.031, 0.046)
      }
    }
    for (let d = -length / 2 + 1.89; d < length / 2 - 1; d += 4.72) {
      for (const s of [-1, 1])
        k.line(
          white,
          [-0.31, 0.053, d + 0.174],
          [-0.31 + s * 0.089, 0.053, d + 0.043],
          0.025,
          0.009,
        )
      k.box(white, -0.31, 0.053, d, 0.025, 0.009, 0.283)
    }
  }
  for (const dir of [-1, 1]) {
    k.box(
      dir === side ? gold : white,
      0.58 * dir,
      0.047,
      0,
      0.029,
      0.009,
      length,
    )
    const end = dir * (length / 2 - 0.35)
    // The entire vehicle fits inside the covered section when it wraps.
    k.box(0x738999, 0, 0.63, end - dir * 0.554, 1.35, 0.068, 1.26)
    for (const j of [-1, 1])
      k.box(0x738999, j * 0.627, 0.314, end - dir * 0.543, 0.072, 0.574, 1.26)

    k.box(0x9cb7c4, 0, 0.625, end, 1.36, 0.082, 0.78)
    for (const j of [-1, 1]) {
      k.box(0x87a5b9, j * 0.62, 0.317, end, 0.083, 0.592, 0.78)
      k.box(gold, j * 0.619, 0.23, end, 0.094, 0.086, 0.794)
      k.box(0xfff6cf, j * 0.298, 0.582, end, 0.37, 0.03, 0.267)
    }
  }
  for (let d = -length / 2 + 1; d < length / 2 - 0.5; d += 1.51) {
    k.box(0xe3dfd2, -side * 0.67, 0.313, d, 0.207, 0.614, 0.25)
    k.box(0xf3cf64, -side * 0.61, 0.246, d, 0.148, 0.094, 0.149)
    k.box(0xd7e3e3, -side * 0.72, 0.119, d, 0.22, 0.216, 1.5)
  }
  for (let d = -length / 2 + 0.12; d < length / 2; d += 0.25) {
    k.box(0x293745, -side * 0.566, 0.065, d, 0.059, 0.055, 0.132)
    k.box(gold, -side * 0.566, 0.065, d + 0.127, 0.059, 0.055, 0.119)
  }
  for (const [i, d] of bays.entries()) {
    if (level === 't2.b1') {
      k.box(0x929b93, 0.816, 0.126, d - 1.22, 0.322, 0.109, 0.289)
      for (const dir of [-1, 1]) {
        k.box(0x25374b, 0.816, 0.505, d - 1.22 + dir * 0.144, 0.3, 0.133, 0.02)
        labels.sign(
          'T2',
          0x25374b,
          x + 0.816,
          0.505,
          z + d - 1.22 + dir * 0.157,
          dir === 1 ? 0 : pi,
          0.274,
        )
      }
      k.box(0xffefbc, 0.816, 0.582, d - 1.22, 0.325, 0.065, 0.298)
      k.box(0xe0dccd, 0.816, 0.298, d - 1.22, 0.308, 0.56, 0.279)
      k.box(0x25374b, -0.563, 0.478, d, 0.05, 0.294, 0.43)
      labels.sign('T2', 0x25374b, x - 0.534, 0.476, z + d, pi / 2, 0.385)
    }
    for (let j = 0; j <= 6; j++) {
      const pos = d - 0.96 + 0.113 * j
      k.box(0x78858c, side * 0.66, 0.11, pos, 0.016, 0.19, 0.017)
      if (j < 6)
        k.box(0x89959c, side * 0.66, 0.206, pos + 0.057, 0.024, 0.025, 0.12)
    }
    k.box(0xb13c37, side * 0.661, 0.132, d - 0.62, 0.023, 0.078, 0.245)
    const sign = side * 0.85
    k.box(0xcedbdb, sign, 0.224, d, 0.062, 0.445, 0.062)
    k.box(0x175980, sign, 0.451, d, 0.072, 0.156, 0.76)
    k.box(0x58b891, sign, 0.541, d, 0.075, 0.036, 0.758)
    const u = x + c * sign + s * d,
      v = z - s * sign + c * d
    for (const dir of [-1, 1])
      labels.sign(
        'Bay ' + (i + 1),
        0x175980,
        u + dir * c * 0.04,
        0.45,
        v - dir * s * 0.04,
        yaw + (dir * pi) / 2,
        0.56,
      )
    for (let j = 0; j < 3; j++) {
      k.box(
        0x407e97,
        side * 1.22,
        0.093,
        d - 0.34 + j * 0.176,
        0.15,
        0.11,
        0.164,
      )
      k.box(
        0x689ab0,
        side * 1.282,
        0.17,
        d - 0.34 + j * 0.176,
        0.03,
        0.113,
        0.167,
      )
      k.box(white, side * 0.26, 0.045, d + 0.75 + j * 0.072, 0.47, 0.01, 0.027)
    }
    for (let j = 0; j < 3; j++) {
      const a = side * (0.74 + j * 0.091),
        b = d + 0.31 + 0.114 * j
      k.cyl(dark, a, 0.048, b, 0.066, 0.084)
      k.box([0x397576, gold, 0x458dda][j], a, 0.132, b, 0.085, 0.105, 0.079)
      k.ball(0xc99264, a, 0.212, b, 0.095)
      k.ball(dark, a, 0.242, b, 0.1, 0.052, 0.103)
    }
    if (i % 2 === 1) {
      const bus = publicBus()
      bus.open(1)
      bus.position.set(side * 0.31, 0.04, d)
      if (side < 0) bus.rotation.y = pi
      k.group.add(bus)
    }
  }
  const bus = publicBus()
  bus.userData.viewDynamic = true
  k.group.add(bus)
  const stopAt = bays[0] * side,
    run = length / 0.48
  anim.push((t) => {
    const elapsed = (t + run * 0.44) % (run + 13)
    const dist =
      -length / 2 +
      0.48 *
        (elapsed -
          Math.min(13, Math.max(0, elapsed - (length / 2 + stopAt) / 0.48)))
    const u = Math.min(1, Math.abs(dist - stopAt) / 1.68)
    bus.position.set(
      side * (0.31 - 0.62 * u * u * (3 - 2 * u)),
      0.041,
      dist * side,
    )
    bus.rotation.y =
      (side === 1 ? 0 : pi) - Math.sign(dist - stopAt) * u * (1 - u) * 1.5
    const wait = elapsed - (length / 2 + stopAt) / 0.48
    bus.open(Math.max(0, Math.min(1, (wait - 0.5) / 1.2, (12.5 - wait) / 1.2)))
    bus.visible = Math.abs(dist) < length / 2 - 0.96
  })
  const root = k.finish()
  root.position.set(x, 0, z)
  root.rotation.y = yaw
  parent.group.add(root)
  return (a, b) =>
    Math.abs((a - x) * c - (b - z) * s) < 0.622 &&
    Math.abs((a - x) * s + (b - z) * c) < length / 2
}
