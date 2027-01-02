import { lit, glazed, Kit, V, dark, white, gold, pi, glass } from './kit.js'

// Boarding bridge tones. The terminal-side side walls are translucent
// glazed panels. The aircraft end is opaque cladding, as on the real
// bridges. The pale frame and roof stay opaque. The warm and cool interior
// lights use the shared night emissive system.
export const bridgeTones = {
  shell: glass,
  shellEmission: 0x8bbfd1,
  shellOpacity: 0.4,
  shellGlow: 1.25,
  clad: 0xd2dadb,
  cladEmission: 0x93a7ad,
  cladGlow: 0.5,
  under: 0x333a40,
  warmEmission: 0xffc978,
  warmGlow: 1.9,
  coolEmission: 0x9cc8ff,
  coolGlow: 1.6,
  rotundaEmission: 0xb9af9e,
  rotundaGlow: 1.4,
  cabEmission: 0xb4ad92,
  cabGlow: 1.5,
}
// Part of the tunnel length that uses opaque cladding at the aircraft end.
export const bridgeCladShare = 0.34
// Return the opaque cladding length at the aircraft end.
export function bridgeCladLength(length, share = bridgeCladShare) {
  return Math.min(length * 0.55, Math.max(0.2, length * share))
}
export const bridgeGlass = glazed(
  bridgeTones.shell,
  bridgeTones.shellEmission,
  bridgeTones.shellOpacity,
  bridgeTones.shellGlow,
)
export const bridgeClad = lit(
  bridgeTones.clad,
  bridgeTones.cladEmission,
  bridgeTones.cladGlow,
)
// Build the tunnel shell in two parts. The terminal side stays translucent.
// The aircraft end uses opaque cladding. Pass the lateral axis for a sheared
// deck. Omit it for a straight deck.
export function bridgeShell(
  k,
  a,
  b,
  width,
  height,
  axis,
  share = bridgeCladShare,
) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len = Math.hypot(dx, dz) || 1,
    clad = len > 0 ? bridgeCladLength(len, share) / len : share,
    mid = a.clone().lerp(b, 1 - clad),
    latX = axis ? axis[0] : dz / len,
    latZ = axis ? axis[1] : -dx / len
  for (const [from, to, color] of [
    [a, mid, bridgeGlass],
    [mid, b, bridgeClad],
  ])
    k.deck(color, from, to, latX, latZ, width, height)
}
export const bridgeWarm = lit(
  0xffecce,
  bridgeTones.warmEmission,
  bridgeTones.warmGlow,
)
export const bridgeCool = lit(
  0xd8ecff,
  bridgeTones.coolEmission,
  bridgeTones.coolGlow,
)
// Add interior ceiling and wall lights plus end sill lights.
// a and b sit on the tunnel centreline. Pass the lateral wall axis for a
// sheared tunnel. Omit it for a perpendicular tunnel.
export function bridgeLights(k, a, b, width, height, axis) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len = Math.hypot(dx, dz) || 1,
    ux = dx / len,
    uz = dz / len,
    rawX = axis ? axis[0] : uz,
    rawZ = axis ? axis[1] : -ux,
    scale = Math.hypot(rawX, rawZ) || 1,
    px = rawX / scale,
    pz = rawZ / scale,
    inner = Math.max(0.018, width * 0.5 - 0.032),
    strip = Math.min(0.14, Math.max(0.04, width * 0.28)),
    sill = Math.max(0.04, width * 0.72)
  k.line(
    bridgeWarm,
    V(a.x, a.y + height * 0.5 - 0.035, a.z),
    V(b.x, b.y + height * 0.5 - 0.035, b.z),
    strip,
    0.02,
  )
  for (const s of [-1, 1])
    k.line(
      bridgeCool,
      V(a.x + s * px * inner, a.y - height * 0.12, a.z + s * pz * inner),
      V(b.x + s * px * inner, b.y - height * 0.12, b.z + s * pz * inner),
      0.016,
      0.07,
    )
  if (len < 0.18) return
  const inset = Math.min(0.08, len * 0.12),
    yaw = Math.atan2(-pz, px),
    floor = -height * 0.5 + 0.01
  k.box(
    bridgeCool,
    a.x + ux * inset,
    a.y + floor,
    a.z + uz * inset,
    sill,
    0.016,
    0.03,
    yaw,
  )
  k.box(
    bridgeWarm,
    b.x - ux * inset,
    b.y + floor,
    b.z - uz * inset,
    sill,
    0.016,
    0.03,
    yaw,
  )
}
// Pale portal frame around the tunnel perimeter. It keeps the walkway clear.
export function bridgeFrame(
  k,
  p,
  ux,
  uz,
  width,
  height,
  dx,
  dz,
  depth = 0.046,
) {
  const post = Math.min(0.038, Math.max(0.02, width * 0.15)),
    beam = Math.min(0.04, Math.max(0.024, height * 0.075)),
    seam = 0.012
  for (const s of [-1, 1])
    k.shear(
      0xe0e9e9,
      V(
        p.x + ux * s * (width / 2 - post / 2),
        p.y + 0.004,
        p.z + uz * s * (width / 2 - post / 2),
      ),
      ux,
      uz,
      post,
      height,
      dx,
      dz,
      depth,
    )
  k.shear(
    0xe0e9e9,
    V(p.x, p.y + height / 2 - beam / 2 + 0.004, p.z),
    ux,
    uz,
    width,
    beam,
    dx,
    dz,
    depth,
  )
  k.shear(
    0xe0e9e9,
    V(p.x, p.y - height / 2 + seam / 2 + 0.004, p.z),
    ux,
    uz,
    width,
    seam,
    dx,
    dz,
    depth,
  )
}

// Stand scale is constrained by the length of the lead-in. E22 also
// has an angled lead-in directly opposite.
export function standPose([[, a, b], ref]) {
  const start = V(a[0], 0.108, a[1]),
    end = V(b[0], 0.108, b[1])
  const size = Math.min(ref === 'E22' ? 0.34 : 0.52, start.distanceTo(end) / 24)
  const direction = end.clone().sub(start).normalize()
  const center = start.clone().addScaledVector(direction, size * 9)
  return { start, end, size, direction, center }
}

// Paint in stand-local coordinates, where +Z follows the lead-in line
// away from the terminal. Scale equipment to the aircraft at that stand.
export function stand(base, ink, start, dir, s, occupied, id) {
  if (s < 0.14) return
  const k = new Kit()
  const marks = new Kit()
  for (const side of [-1, 1]) {
    const u = side * 6.52
    marks.paint(0xdb6862, u, 0, 9, 0.107, 17)
    marks.paint(white, u + side * 0.146, 0, 9, 0.079, 17)
    marks.stroke(white, [u, 0, 17.5], [u * 0.75, 0, 19], 0.095)
    marks.paint(0xf9be37, side * 1.18, 0, 2.75, 1.95, 0.117)
    marks.paint(white, side * 4, 0, 3.47, 3.48, 0.093)
    marks.paint(white, side * 2.28, 0, 2.02, 0.085, 2.91)
    for (let i = 0; i < 5; i++)
      marks.stroke(
        0xffdc78,
        [side * (2.45 + i * 0.64), 0, 1],
        [side * (3.06 + i * 0.64), 0, 1.93],
        0.083,
      )
  }
  for (let j = 0; j < 4; j++)
    marks.paint(white, 0, 0, 1.29 + j * 0.48, 1.04, 0.085)

  for (const parts of marks.parts.values())
    for (const [m] of parts) {
      m.scale(V(s, 1, s)).setPosition(
        m.elements[12] * s,
        0.11,
        m.elements[14] * s,
      )
    }
  ink.merge(marks, start.x, 0, start.z, Math.atan2(dir.x, dir.z))
  if (id % 3 === 0) {
    k.cyl(0x64778b, -5.88, 3.15, 1.1, 0.125, 6.3)
    k.box(dark, -5.88, 6.31, 1.1, 1.64, 0.39, 0.24)
    for (let j = -2; j <= 2; j++)
      k.box(0xfff6c1, -5.88 + j * 0.31, 6.3, 1.24, 0.245, 0.27, 0.07)
  }
  if (occupied) {
    for (let i = 0; i < 4; i++) {
      const z = 2.15 + i * 1.35
      k.box(0x40566d, 4.92, 0.32, z, 0.73, 0.225, 1.24)
      for (const s of [-1, 1])
        for (const f of [-1, 1])
          k.box(
            0x283647,
            4.92 + s * 0.36,
            0.254,
            z + f * 0.37,
            0.115,
            0.25,
            0.23,
          )
      if (!i) {
        k.box(gold, 4.92, 0.55, z, 0.785, 0.39, 1.25)
        k.box(dark, 4.92, 0.85, z - 0.15, 0.68, 0.45, 0.62)
        k.box(white, 4.92, 1.1, z - 0.15, 0.78, 0.079, 0.74)
      } else {
        k.box(
          [white, 0x7da8c4, white, 0xe09c57][i],
          4.92,
          0.68,
          z,
          0.68,
          0.62,
          1.06,
        )
        k.box(0x7697ae, 4.92, 0.69, z, 0.73, 0.085, 1.09)
      }
    }
    for (let s of [-1, 1]) {
      k.box(gold, s * 2.15, 0.22, 5.25, 0.24, 0.17, 0.24)
      k.cyl(0xf17b3e, s * 2.15, 0.445, 5.25, 0.114, 0.37)
    }
  }
  for (const entries of k.parts.values())
    for (const [m] of entries)
      m.scale(V(s, s, s)).setPosition(
        m.elements[12] * s,
        0.106 + (m.elements[13] - 0.106) * s,
        m.elements[14] * s,
      )
  base.merge(k, start.x, 0, start.z, Math.atan2(dir.x, dir.z))
}
export function bridge(k, root, tip, near = 0.56, ux, uz) {
  const a = V(root[0], 1.2, root[1]),
    v = tip.clone().sub(a),
    length = v.length(),
    n = Math.ceil(length / 0.49),
    dx = v.x / length,
    dz = v.z / length
  if (ux === undefined) {
    ux = dz
    uz = -dx
  }
  for (let j = 0; j < n; j++) {
    const t = (j + 0.5) / n,
      p = a.clone().lerp(tip, t),
      width = near + 0.048,
      along = t * length
    bridgeFrame(k, p, ux, uz, width, 0.6, dx, dz)
    if (j % 4 === 2 && along > 0.285 && along < length - 0.285)
      k.shear(0xa6b9c1, V(p.x, 1.662, p.z), ux, uz, 0.45, 0.112, dx, dz, 0.57)
  }
  const r = Math.max(0.22, near * 0.58)
  k.line(
    bridgeTones.under,
    V(a.x, 0.886, a.z),
    V(tip.x, tip.y - 0.314, tip.z),
    near + 0.02,
    0.028,
  )
  bridgeLights(k, a, tip, near, 0.6, [ux, uz])
  k.cyl(
    lit(0x365772, bridgeTones.rotundaEmission, bridgeTones.rotundaGlow),
    tip.x,
    1.27,
    tip.z,
    r,
    0.36,
  )
  k.cyl(white, tip.x, 1.55, tip.z, r + 0.036, 0.22)
  k.cyl(0xacbfc4, tip.x, 1.68, tip.z, r * 0.55, 0.078)
}

// Stencil lettering at both approach ends.
export function markings(strip, length, west, inset) {
  const digits = { 0: 'abcdef', 2: 'abdeg', L: 'def', R: 'abcefg', C: 'adef' }
  const segments = [
    [0, -1],
    [1, -0.5],
    [1, 0.5],
    [0, 1],
    [-1, 0.5],
    [-1, -0.5],
    [0, 0],
  ]
  for (let side of [-1, 1]) {
    const end = new Kit(),
      code = side > 0 ? '02' : '20'
    for (const [i, c] of [
      ...code,
      west ? (side > 0 ? 'L' : 'R') : 'C',
    ].entries()) {
      const x = i === 2 ? 0 : (i - 0.5) * 1.24,
        z = i === 2 ? 2.65 : 0
      for (let b of digits[c]) {
        const [u, v] = segments[b.charCodeAt(0) - 97]
        end.paint(
          white,
          x + u * 0.41,
          0.216,
          z + v * 1.03,
          u ? 0.185 : 1,
          u ? 1.09 : 0.184,
        )
      }
    }
    strip.merge(
      end,
      0,
      0,
      side * (length / 2 - 11.78) + (side < 0 ? inset : 0),
      side === 1 ? 0 : pi,
    )
  }
}
