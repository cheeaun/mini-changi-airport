import { Illuminated, facetLighting, glossMaterials } from './lighting.js'
import { solar, skyGarden, palm } from './landscape.js'
import {
  lit,
  Kit,
  V,
  white,
  glass,
  dark,
  sin,
  cos,
  pi,
  T,
  skyReflection,
} from './kit.js'

// Narrow photovoltaic banks, floating light scoops, planted margins and
// arrivals canopies distinguish the four main halls from their gate piers.
export function roof(k, i, x, z, width, depth) {
  solar(k, i)
  const panel = (x, z, w, d, y = 3.28) => {
    k.box(0x536f8b, x, y, z, w, 0.08, d)
    for (let j = 1; j < d / 0.52; j++)
      k.box(0x859fae, x, y + 0.046, z - d * 0.5 + j * 0.52, w, 0.012, 0.022)
    for (let j = 1; j < w / 0.89; j++)
      k.box(0x859fae, x - w * 0.5 + j * 0.89, y + 0.046, z, 0.022, 0.012, d)
  }
  k.box(white, x, 2.95, z, width, 0.58, depth)
  if (!i) {
    skyGarden(k)
    for (const sign of [-1, 1])
      for (let j = 0; j < 8; j++) {
        let u = x + sign * (11 + j * 0.48)
        k.box(0x699db5, u, 3.47, -78, 0.42, 0.22, 3.99 - 0.36 * j, 0, 0, -0.094)
        k.box(white, u, 3.61, -78, 0.036, 0.062, 3.99 - 0.36 * j, 0, 0, -0.094)
      }
    for (let j = 0; j < 7; j++) {
      let u = x + (j - 3) * 4.15
      for (let s of [-1, 1])
        panel(u, z + s * 3.7, 3.46, j % 3 === 0 ? 2.5 : 3.4)
      k.box(0x9ad1e0, u, 3.36, z, 4.16, 0.28, 1.62)
      for (let d = -2; d < 2; d += 0.52)
        k.box(white, u + d, 3.53, z, 0.064, 0.12, 1.68)
    }
  } else if (i === 1) {
    for (let s of [-1, 1])
      for (let j = -3; j <= 3; j++) panel(x + s * 3.7, z + j * 4.85, 3.43, 4.15)
    k.box(0x8ec2d5, x, 3.28, z, 2.8, 0.14, depth)
    for (const v of [-21.78, 7.42]) {
      for (let j = 0; j < 6; j++) panel(19.72 + j * 3.03, v, 2.84, 1.94, 2.802)
    }
    const glazing = new Kit()
    // Twelve barrel vaults, each glazed in facets over the kerb.
    for (let j = 0; j < 12; j++) {
      const v = z + (j - 5.5) * 2.89,
        u = x - width / 2 - 1.24
      k.box(white, x, 3.4, v, 2.95, 0.16, 0.095)
      const arch = (a, b) => [u + b, 2.74 + 0.59 * cos(a), v + 1.43 * sin(a)]
      for (let f = -6; f < 6; f++) {
        const a = (f * pi) / 12,
          b = ((f + 1) * pi) / 12
        glazing.line(
          f % 2 ? 0xb8d4dc : 0xaccad5,
          arch(a, 0),
          arch(b, 0),
          3.14,
          0.062,
        )
        for (let side of [-1.55, 0, 1.55])
          k.line(white, arch(a, side), arch(b, side), 0.072)
        if (f % 2 === 0) k.line(white, arch(a, -1.59), arch(a, 1.59), 0.049)
      }
      k.cyl(white, u - 1.43, 1.38, v - 1.43, 0.127, 2.76)
      for (let s of [-1, 1])
        k.line(
          white,
          [u - 1.43, 2.03, v - 1.43],
          [u - 1.43, 3.08, v - 1.43 + s * 0.4],
          0.093,
        )
    }
    // The frame casts a shadow. Daylight passes through the glass.
    const canopy = glazing.finish(false)
    canopy.name = 'T2 entrance glass'
    const glassMaterial = new Illuminated({
      emissive: 0xb4a58c,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    })
    for (const mesh of canopy.children) mesh.material = glassMaterial
    k.group.add(canopy)
  } else if (i === 2) {
    for (let d of [-0.25, 0.25]) {
      k.box(0xc1d0d5, x + d, 3.62, z, 0.24, 0.09, depth)
      k.box(white, x, 3.62, z + d, width, 0.1, 0.31)
    }
    for (let j = 0; j < 20; j++)
      for (let b = 0; b < 36; b++) {
        let u = x + (j - 9.5) * 0.84,
          v = z + (b - 17.5) * 0.85
        k.box(0x81b7cb, u, 3.28, v, 0.79, 0.075, 0.79)
        k.box(
          0xeef3ed,
          u,
          3.43,
          v,
          0.61,
          0.085,
          0.78,
          0,
          (j + b) % 2 ? 0.21 : -0.21,
        )
      }
    for (let s of [-1, 1])
      for (let j = 0; j < 4; j++)
        panel(x - 6 + j * 3.4, z + s * (depth / 2 + 2.2), 3, 3.65, 2.82)
  } else {
    k.box(0xd1c8ba, x, 3.255, z, width, 0.055, depth)
    for (let j = -21; j <= 21; j++)
      for (let i = 0; i < 7; i++) {
        if ((i + j * 5 + 140) % 7 < 3 || i === 4) continue
        let u = x - 6.3 + i * 0.88,
          v = z + j * 0.665
        k.box(white, u, 3.32, v, 0.82, 0.087, 0.58)
        k.box((i + j) % 3 ? 0xb2dbe4 : 0x86b2c1, u, 3.37, v, 0.69, 0.055, 0.47)
      }
    k.box(0x8dc8db, x + 1, 3.32, z, 1.48, 0.14, depth)
    for (let j = -6; j <= 6; j++) {
      panel(x + 4.28, z + j * 2.21, 3.6, 1.98, 3.32)
      k.box(white, x + 1, 3.41, z + j * 2.21, 1.52, 0.06, 0.14)
      if (j % 2 === 0)
        for (let s of [-1, 1])
          for (let b of [-1, 1])
            k.ball(
              0xe6fbff,
              x - 2 + s * 0.44,
              3.36,
              z + j * 2.21 + b * 0.39,
              0.63,
              0.2,
              1.06,
              s * b * 0.64,
            )
    }
    k.box(
      lit(0x88bdcd, 0xa69881),
      x - width / 2 - 2.37,
      2.65,
      z,
      2.76,
      0.13,
      depth,
    )
    for (let j = -7; j <= 7; j++)
      k.box(white, x - width / 2 - 2.37, 2.76, z + j * 2, 2.88, 0.09, 0.075)
  }
}
export function departureCanopy() {
  const k = new Kit()
  // Ground-floor arrivals continues below both drop-off lanes.
  const podium = new Kit()
  podium.box(0x629aac, -4.87, 0.366, -70.31, 18.86, 0.71, 6.16)
  panes(k, podium, 0.74)
  k.box(0xdee6e4, -4.87, 0.683, -70.31, 19.01, 0.07, 6.21)
  k.box(0xe5e3d9, -4.87, 0.11, -70.31, 19.01, 0.22, 6.21)
  for (const side of [-1, 1])
    for (let i = 0; i <= 10; i++)
      k.box(
        white,
        -4.87 + side * 9.44,
        0.45,
        -73.32 + i * 0.602,
        0.06,
        0.46,
        0.047,
      )
  const geo = new T.PlaneGeometry(12.8, 4.72)
  const glassRoof = new T.Mesh(
    geo,
    new Illuminated({
      emissive: 0xa79e87,
      color: 0xb0ddea,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: 0.44,
    }),
  )
  glassRoof.rotation.x = -pi / 2
  glassRoof.position.set(-4.8, 2.95, -70.99)
  k.group.add(glassRoof)
  for (let j = -10; j <= 10; j++) {
    const x = -4.8 + j * 0.64
    k.box(lit(white, 0xe2d4be), x, 3, -71, 0.045, 0.075, 4.8)
    if (j % 5 === 0)
      for (const z of [-72.56, -69.04]) {
        k.cyl(white, x, 1.49, z, 0.119, 2.96)
        for (let s of [-1, 1])
          k.line(white, [x, 2.55, z], [x + s * 0.54, 2.98, z], 0.064)
      }
  }
  for (let j = 0; j <= 6; j++)
    k.box(white, -4.8, 2.99, -73.4 + j * 0.8, 12.9, 0.062, 0.046)
  // Keep the planters clear of the Jewel facade.
  for (let x of [-13.35, 4.05]) {
    k.box(0x74b576, x, 0.28, -67.52, 3.35, 0.54, 2.17)
    for (let j = 0; j < 7; j++)
      k.tree(x + 1.51 * cos(j * 2.3), 0.53, -67.46 + 0.73 * sin(j * 2.3), 0.39)
  }
  return k.finish()
}

import { shopSigns } from './shops.js'

// Patterned shade screen, detached from the recessed room windows. Each
// oval is an opening in the screen over a garden, not a dark painted spot.
function screen(width) {
  const mat = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    color: 0xe4dcc7,
    roughness: 0.65,
  })
  mat.customProgramCacheKey = () => 'flower-screen'
  mat.onBeforeCompile = (s) => {
    s.uniforms.size = { value: new T.Vector2(width, 4.3) }
    s.vertexShader =
      'varying vec2 panel;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n panel=uv;',
      )
    s.fragmentShader =
      'varying vec2 panel;uniform vec2 size;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 p=(panel-.5)*size;
      float hole=length((p-vec2(-.17*size.x,-.28))/vec2(size.x*.178,1.19));
      if(size.x>7.)hole=min(hole,length((p-vec2(.29*size.x,.45))/vec2(1.28,.85)));
      if(hole<1.)discard;
      vec2 a=mod(p+.55,1.1)-.55;
      vec2 b=mod(p,1.1)-.55;
      vec2 f=dot(a,a)<dot(b,b)?a:b;
      float r=length(f);
      float theta=atan(f.y,f.x);
      float petal=abs(sin(theta*4.+.32*sin(2.*r)))*r;
      float border=min(.55-abs(f.x)-abs(f.y),petal);
      if(hole>1.035 && border>.064 && r>.091)discard;
    `,
      )
  }
  const m = new T.Mesh(new T.PlaneGeometry(width, 4.3), mat)
  m.rotation.x = -0.034
  return m
}
export function batik(base) {
  const k = new Kit()
  const bronze = 0x634538,
    frame = 0x423934,
    pane = lit(0x315566, 0x96704c)
  const labels = shopSigns(k, [])
  // The curved T3 drive runs underneath the east edge of the
  // guest-room block. Recess the glazing around the covered forecourt.
  base.box(pane, -1.37, 1.32, 0, 2.14, 2.64, 10.72)
  base.box(pane, 0.81, 1.32, 2.14, 2.24, 2.64, 6.43)
  base.box(pane, 0.23, 1.32, -2.09, 1.1, 2.64, 2.07)
  k.box(bronze, 0, 2.01, 0, 5.09, 0.19, 11.07)
  for (let j = -8; j <= 8; j++) {
    const u = j >= -1 ? 1.94 : j >= -5 ? 0.79 : -0.28
    base.box(0x82674e, u, 1.32, j * 0.614, 0.067, 2.62, 0.074)
    base.box(0xffd699, u, 2.42, j * 0.614, 0.12, 0.044, 0.62)
  }
  base.box(0xdbc4a3, 1.27, 0.75, -2.03, 0.96, 0.16, 1.93)
  base.box(bronze, 1.56, 1.52, -2.03, 1.84, 0.095, 2.04)
  labels.sign('Crowne Plaza', frame, 2.495, 1.52, -2.03, pi / 2, 1.46)
  for (const z of [-1.18, -2.86]) {
    base.cyl(bronze, 1.38, 1.17, z, 0.08, 0.69)
    base.ball(0xffe7a0, 1.93, 1.444, z, 0.15, 0.04, 0.15)
  }
  for (let side of [-1, 1]) {
    k.box(pane, side * 1.97, 3.97, 0, 1.005, 3.8, 10.84)
    k.box(pane, 0, 3.97, side * 4.88, 2.96, 3.8, 1.09)
    for (let j = 0; j <= 7; j++) {
      const y = 2.1 + j * 0.54
      k.box(j === 7 ? 0xe8deca : bronze, side * 1.97, y, 0, 1.11, 0.069, 10.95)
      k.box(j === 7 ? 0xe8deca : bronze, 0, y, side * 4.88, 2.96, 0.069, 1.19)
      if (j % 2 === 0)
        for (let u = -4; u < 5; u++)
          k.box(0x619049, side * 1.37, y + 0.04, u * 0.82, 0.17, 0.126, 0.58)
    }
    for (let j = -11; j < 12; j++)
      k.box(bronze, side * 1.458, 4, j * 0.381, 0.063, 3.81, 0.034)
  }
  // Swimming pool and planted islands on the third-storey terrace.
  k.box(0xd4b594, 0, 2.13, 0, 2.94, 0.064, 8.76)
  // A crosswalk separates the water garden from the pool.
  k.box(0x508c91, 0, 2.17, -2.1, 2.33, 0.043, 3.46)
  k.box(0x28bfcb, -0.21, 2.17, 2.1, 1.89, 0.043, 3.46)
  k.box(0xf1debc, 0, 2.2, 0, 2.94, 0.09, 0.74)
  for (const side of [-1, 1]) {
    k.box(0xf1debc, side * 0.66, 2.2, -2.1, 0.23, 0.09, 3.46)
    k.box(0x438056, side * 0.32, 2.23, -2.1, 0.42, 0.15, 2.82)
    for (let j = 0; j < 4; j++)
      palm(k, side * 0.32, 2.3, -3.2 + j * 0.73, 0.48 + 0.12 * (j % 2))
  }
  for (let j = 0; j < 5; j++) {
    const z = 0.74 + j * 0.68
    k.box(white, 0.999, 2.224, z, 0.47, 0.09, 0.202)
    k.box(0x73c9b9, 1.16, 2.29, z, 0.14, 0.06, 0.2)
    const x = j % 2 ? -0.37 : -0.91
    k.box(0xeadbbf, x, 2.22, z, 0.44, 0.1, 0.44)
    k.box(0x438056, x, 2.28, z, 0.38, 0.05, 0.38)
    palm(k, x, 2.3, z, 0.56 + (j % 3) * 0.12)
  }
  for (let side = 0; side < 4; side++) {
    const long = side % 2 === 1,
      yaw = (side * pi) / 2
    const width = long ? 11.37 : 5.56
    const local = new Kit(),
      count = long ? 23 : 11
    for (let i = 0; i < count; i++) {
      const u = ((i + 0.5) / count - 0.5) * width
      local.box(bronze, u, 3.99, -0.177, 0.046, 3.86, 0.15)
      for (let j = 0; j < 7; j++) {
        if ((i * 17 + j * 7) % 11 < 2)
          local.box(
            0xddaa64,
            u + 0.187,
            2.38 + j * 0.54,
            -0.235,
            0.24,
            0.39,
            0.035,
          )
      }
    }
    for (let [u, y, r] of [
      [-0.17 * width, 3.68, width * 0.17],
      ...(long ? [[width * 0.29, 4.41, 1.21]] : []),
    ]) {
      local.box(bronze, u, y - 0.55, -0.09, r * 1.83, 0.104, 0.32)
      for (let i = -3; i <= 3; i++) {
        local.ball(
          i % 2 ? 0x38794f : 0x6ab151,
          u + i * r * 0.23,
          y - 0.41,
          -0.02,
          0.39,
          0.32,
          0.27,
        )
        if (i % 3 === 0) palm(local, u + i * r * 0.21, y - 0.43, -0.127, 0.45)
      }
    }
    const panel = screen(width)
    const d = long ? 2.749 : 5.684
    panel.rotation.order = 'YXZ'
    panel.rotation.y = yaw
    panel.position.set(sin(yaw) * d, 3.95, cos(yaw) * d)
    k.group.add(panel)
    k.merge(local, panel.position.x, 0, panel.position.z, yaw)
  }
  k.box(0x583743, 2.86, 5.01, -3.72, 0.099, 1.03, 1.43)
  labels.sign('Crowne Plaza', 0x653941, 2.916, 5.01, -3.72, pi / 2, 1.3)
  labels.finish()
  const upper = k.finish()
  upper.name = 'Hotel rooms'
  upper.position.y = 0.72
  base.group.add(upper)
}

// A separate skin lets the floor bands, garden and trains show through.
export function panes(k, skin, opacity = 0.89) {
  const g = skin.finish(false)
  const m = new Illuminated({
    // Keep the glass behind the floor bands that share its wall plane.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
    emissive: 0xc4ab89,
    transparent: true,
    opacity,
    depthWrite: false,
    roughness: 0.29,
  })
  for (const mesh of g.children) mesh.material = m
  k.group.add(g)
}
// Intersect the first straight span of each walkway with the elliptical
// facade. Its centreline also defines the glazing cut and the weather seal.
export function jewelLink([a, b]) {
  const axis = V(b[0] - a[0], 0, b[1] - a[1]).normalize()
  const origin = V(a[0], 0, a[1])
  const point = (t) => origin.clone().addScaledVector(axis, t)
  let lo = -3,
    hi = 0
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) / 2,
      p = point(m)
    if (Math.hypot((p.x + 4.6) / 10.35, (p.z + 60.6) / 7.84) < 1) lo = m
    else hi = m
  }
  const center = point(lo)
  return { center, axis, inside: point(lo - 0.38) }
}
// One continuous toroidal shell rises from the plinth to the crown and turns
// inward to the oculus. Larger facets at the base keep the diorama readable.
export function jewelWall(k, links, rim, seamY = 4.9, railDoors = []) {
  const CX = -4.6,
    CZ = -60.6,
    AX = 10.35,
    AZ = 7.84
  const { x: ox, z: oz, radius: R0 } = rim
  const toLocal = (x, y, z) =>
    V((x + 4.6) / 0.69, y / 0.57, (z + 60.6) / 0.56 - 14)
  // [radial blend, height]. The lower shell walls meet the widest floor
  // footprint, then the roof turns inward to the oculus.
  const profile = [
    [0, seamY],
    [0.08, 5.06],
    [0.17, 5.24],
    [0.26, 5.4],
    [0.36, 5.53],
    [0.46, 5.62],
    [0.56, 5.64],
    [0.66, 5.58],
    [0.75, 5.43],
    [0.83, 5.2],
    [0.9, 4.9],
    [0.95, 4.55],
    [0.985, 4.1],
    [1, 3.5],
    [1, 2.9],
    [1, 2.3],
    [1, 1.75],
    [1, 1.2],
    [1, 0.68],
    [1, 0.02],
  ]
  // Three 2-to-3 bias transitions spread the hoops as the perimeter grows.
  const countAt = (j) => (j < 3 ? 32 : j < 7 ? 48 : j < 12 ? 72 : 108)
  const twist = 0.68
  let phase = 0,
    nextId = 0
  const rings = profile.map(([u, y], j) => {
    const n = countAt(j)
    if (j) phase += (twist * 2 * pi) / n
    const cx = ox + (CX - ox) * u,
      cz = oz + (CZ - oz) * u,
      rx = R0 + (AX - R0) * u,
      rz = R0 + (AZ - R0) * u
    return Array.from({ length: n }, (_, i) => {
      const a = phase + (2 * pi * i) / n,
        x = cx + rx * cos(a),
        z = cz + rz * sin(a)
      return { id: nextId++, ring: j, idx: i, x, y, z, l: toLocal(x, y, z) }
    })
  })
  const tris = []
  for (let j = 1; j < rings.length; j++) {
    const A = rings[j - 1],
      B = rings[j],
      n = A.length,
      m = B.length
    const offset = (twist * 2 * pi) / m
    let i = 0,
      q = 0
    while (i < n || q < m) {
      const nextA = i < n ? (2 * pi * (i + 1)) / n : Infinity,
        nextB = q < m ? offset + (2 * pi * (q + 1)) / m : Infinity
      if (nextA < nextB) {
        tris.push([[A[i % n], B[q % m], A[(i + 1) % n]], j])
        i++
      } else {
        tris.push([[A[i % n], B[q % m], B[(q + 1) % m]], j])
        q++
      }
    }
  }
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  // The two gateway gardens away from the Skytrain crossings stay glazed.
  // The east and west crossings stay solid so the train holes have no glass.
  const gateways = [
    { a: pi / 2, w: 0.265, top: 4.82, spring: 2.95 },
    { a: -pi / 2, w: 0.21, top: 4.6, spring: 2.85 },
  ]
  const portalAt = (x, y, z) => {
    const a = Math.atan2((z - CZ) / AZ, (x - CX) / AX)
    for (const g of gateways) {
      const d = Math.abs(wrap(a - g.a))
      let w = g.w
      if (y > g.spring) {
        const f = (y - g.spring) / (g.top - g.spring)
        if (f >= 1) continue
        w *= Math.sqrt(1 - f * f)
      }
      if (y > 0.06 && d < w) return true
    }
    return false
  }
  // The rectangular train holes begin at the bottom edge of the guideway and
  // rise just above the train roof. They are wide and shallow like the photos:
  // long along the track and only as tall as the train needs.
  const RAIL_HALF_Z = 0.52,
    RAIL_HALF_Y = 0.3,
    railOpenings = railDoors.map(({ a, y }) => ({
      y: y + 0.09,
      z: CZ + AZ * Math.sin(a),
    }))
  const nearRailOpening = (y, z) =>
    railOpenings.some(
      (door) =>
        Math.abs(z - door.z) < RAIL_HALF_Z + 0.45 &&
        Math.abs(y - door.y) < RAIL_HALF_Y + 0.42,
    )
  const crossesRailOpening = (u, v) =>
    railOpenings.some((door) => {
      for (let t = 0; t <= 1.0001; t += 0.05)
        if (
          Math.abs(u.z + (v.z - u.z) * t - door.z) < RAIL_HALF_Z + 0.015 &&
          Math.abs(u.y + (v.y - u.y) * t - door.y) < RAIL_HALF_Y + 0.015
        )
          return true
      return false
    })
  const linkAt = (x, z) => {
    for (const { center, axis } of links) {
      const u = x - center.x,
        v = z - center.z
      if (
        Math.abs(u * axis.z - v * axis.x) < 0.58 &&
        Math.abs(u * axis.x + v * axis.z) < 0.34
      )
        return true
    }
    return false
  }
  // Match the blue-grey steel roofs of the walking links. The panels still
  // vary by facet, but they no longer read as flat white paint.
  const silver = [
    0x90bbc8, 0xa9cbd6, 0x88becf, 0x9cc2ce, 0xb6d3dc, 0x86b3c2,
  ].map((c) => new T.Color(c))
  const glaze = [0x9bbdca, 0x93b2c1, 0x89a8b8, 0xa6c4d0, 0x85a1b1].map(
    (c) => new T.Color(c),
  )
  const deep = new T.Color(0x7791a2)
  const portalTones = [0x6ba2ba, 0x5a93ad, 0x7aaec4].map((c) => new T.Color(c))
  const linkTones = [0x5f8ea7, 0x6c9ab0, 0x4f7f9a].map((c) => new T.Color(c))
  const opaque = { pos: [], color: [], glow: [] },
    glazing = { pos: [], color: [], glow: [] },
    windows = { pos: [], color: [], glow: [] },
    oculus = { pos: [], color: [], glow: [] },
    edges = new Map()
  const glassWave = (az, band) =>
    Math.sin(az * 4 + band * 0.72) +
    0.75 * Math.sin(az * 3 - band * 1.05 + 0.9) +
    0.35 * Math.cos(az * 7 + band * 0.4)
  function addGlow(glass, az, band, idx) {
    if (glass) {
      const phase =
          az * 1.8 + band * 0.42 + Math.sin(az * 3 - band * 0.6) * 0.8,
        wave = 0.5 + 0.5 * Math.sin(phase),
        wave2 = 0.5 + 0.5 * Math.sin(phase * 1.7 + 1.9),
        warm = Math.max(0, Math.sin(phase * 0.9 + 2.6)) ** 2,
        green = Math.max(0, Math.sin(phase * 1.2 + 4.2)) ** 3,
        blue = 0.5 + 0.5 * Math.cos(phase * 0.8 + 0.5)
      // Keep the night shell in a quiet steel-blue range. Strong hue changes
      // turned the glazing into a light show.
      return [
        0.16 + 0.04 * wave2 + 0.02 * warm,
        0.23 + 0.06 * wave + 0.02 * green,
        0.34 + 0.08 * blue + 0.02 * wave2,
      ]
    }
    const low = band === rings.length - 1 || idx % 3 === 0 ? 0.007 : 0.018
    return [low * 0.8, low, low * 1.35]
  }
  function addTint(glass, idx, band) {
    if (!glass) return silver[(idx + band * 3) % silver.length]
    return (idx + band * 7) % 11 === 0
      ? deep
      : glaze[(idx + band * 2) % glaze.length]
  }
  function recordEdges(a, b, c, kind) {
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = u.id < v.id ? u.id + ':' + v.id : v.id + ':' + u.id
      let edge = edges.get(key)
      if (!edge) edges.set(key, (edge = { a: u, b: v, kinds: new Set() }))
      edge.kinds.add(kind)
    }
  }
  let triangleIndex = 0
  for (const [[a, b, c], band] of tris) {
    const x = (a.x + b.x + c.x) / 3,
      y = (a.y + b.y + c.y) / 3,
      z = (a.z + b.z + c.z) / 3
    const az = Math.atan2((z - CZ) / AZ, (x - CX) / AX)
    const portal = portalAt(x, y, z)
    const link = !portal && linkAt(x, z)
    const railFrame = nearRailOpening(y, z)
    const glass = !portal && !link && !railFrame && glassWave(az, band) > 0.1
    const window =
      glass && band >= 3 && Math.sin(az * 2 + band * 0.28 + 0.6) > 0.45
    let tint, target, glow, kind
    if (portal) {
      tint = portalTones[(triangleIndex + band) % portalTones.length]
      target = glazing
      kind = 'portal'
      const warm = Math.max(0, 1 - y / 4.8)
      glow = [0.3 + 0.18 * warm, 0.27 + 0.12 * warm, 0.22 + 0.06 * warm]
    } else if (link) {
      tint = linkTones[(triangleIndex + band * 2) % linkTones.length]
      target = opaque
      kind = 'link'
      glow = [0.12, 0.15, 0.2]
    } else {
      tint = addTint(glass, triangleIndex, band)
      target = window ? windows : opaque
      kind = window ? 'window' : 'shell'
      if (window) {
        // Warm interior light behind the glass breaks up the cool shell.
        const k = 0.9 + 0.1 * Math.sin(triangleIndex * 1.7 + band)
        glow = [0.32 * k, 0.28 * k, 0.22 * k]
      } else glow = addGlow(glass, az, band, a.idx + band)
    }
    for (const v of [a, b, c]) {
      target.pos.push(v.l.x, v.l.y, v.l.z)
      target.color.push(tint.r, tint.g, tint.b)
      target.glow.push(glow[0], glow[1], glow[2])
    }
    recordEdges(a, b, c, kind)
    triangleIndex++
  }
  // A shallow apron continues the roof inward to the small oculus. It covers
  // the wider interior seam above the cutaways so both views stay watertight.
  const seam = rings[0]
  let apron = seam,
    apronPhase = 0,
    apronIndex = 0
  for (const [r, y] of [
    [1.72, 4.86],
    [1.28, 4.79],
    [0.94, 4.72],
    [0.72, 4.67],
    [0.58, 4.64],
  ]) {
    apronPhase += (twist * 2 * pi) / seam.length
    const next = Array.from({ length: seam.length }, (_, i) => {
      const a = apronPhase + (2 * pi * i) / seam.length,
        x = ox + r * cos(a),
        z = oz + r * sin(a)
      return { id: nextId++, ring: 0, idx: i, x, y, z, l: toLocal(x, y, z) }
    })
    const n = apron.length,
      m = next.length,
      offset = (twist * 2 * pi) / m
    let i = 0,
      q = 0
    while (i < n || q < m) {
      const nextA = i < n ? (2 * pi * (i + 1)) / n : Infinity,
        nextB = q < m ? offset + (2 * pi * (q + 1)) / m : Infinity
      let a, b, c
      if (nextA < nextB) {
        ;[a, b, c] = [apron[i % n], next[q % m], apron[(i + 1) % n]]
        i++
      } else {
        ;[a, b, c] = [apron[i % n], next[q % m], next[(q + 1) % m]]
        q++
      }
      const x = (a.x + b.x + c.x) / 3,
        y = (a.y + b.y + c.y) / 3,
        z = (a.z + b.z + c.z) / 3
      const az = Math.atan2((z - CZ) / AZ, (x - CX) / AX)
      const band = 20 + apronIndex
      const glass = glassWave(az, band) > 0.1
      const tint = addTint(glass, apronIndex, band)
      const glow = addGlow(glass, az, band, a.idx + apronIndex)
      for (const v of [a, b, c]) {
        oculus.pos.push(v.l.x, v.l.y, v.l.z)
        oculus.color.push(tint.r, tint.g, tint.b)
        oculus.glow.push(glow[0], glow[1], glow[2])
      }
      recordEdges(a, b, c, 'shell')
      apronIndex++
    }
    apron = next
  }
  function mesh(data, name, material, order) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(data.pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(data.color, 3))
    geo.computeVertexNormals()
    const m = new T.Mesh(geo, material)
    facetLighting(m, data.glow)
    m.name = name
    m.renderOrder = order
    k.group.add(m)
  }
  const reflection = skyReflection()
  const shellMat = new Illuminated({
    emissive: 0x0b121a,
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.16,
    envMap: reflection,
    envMapIntensity: 0.26,
  })
  shellMat.userData.glossScale = 0.26
  glossMaterials.add(shellMat)
  const glassMat = (opacity) => {
    const material = new Illuminated({
      emissive: 0x0a141d,
      side: T.DoubleSide,
      vertexColors: true,
      roughness: 0.07,
      metalness: 0.32,
      envMap: reflection,
      envMapIntensity: 0.55,
      transparent: true,
      opacity,
      depthWrite: false,
      forceSinglePass: true,
    })
    material.userData.glossScale = 0.55
    glossMaterials.add(material)
    return material
  }
  const windowsMat = glassMat(0.48),
    portalsMat = glassMat(0.5)
  mesh(opaque, 'Jewel gridshell', shellMat, 5)
  mesh(oculus, 'Jewel oculus', shellMat, 5)
  mesh(windows, 'Jewel windows', windowsMat, 5)
  mesh(glazing, 'Jewel portals', portalsMat, 6)
  // Discard shell, glass and ribs inside the two clean rectangular train holes.
  const cutRailOpenings = (material) => {
    const base = material.onBeforeCompile
    material.customProgramCacheKey = () => 'jewelRailOpenings'
    material.onBeforeCompile = (shader) => {
      base(shader)
      const check = railOpenings
        .map(
          ({ y, z }) =>
            `(abs(jewelWorld.z-(${z.toFixed(4)}))<${RAIL_HALF_Z.toFixed(3)}&&abs(jewelWorld.y-(${y.toFixed(4)}))<${RAIL_HALF_Y.toFixed(3)})`,
        )
        .join('||')
      shader.vertexShader =
        'varying vec3 jewelWorld;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\njewelWorld=(modelMatrix*vec4(transformed,1.)).xyz;',
        )
      shader.fragmentShader =
        'varying vec3 jewelWorld;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>\nif(${check}) discard;`,
        )
    }
  }
  for (const material of [shellMat, windowsMat, portalsMat])
    cutRailOpenings(material)
  const lastRing = rings.length - 1
  for (const edge of edges.values()) {
    const { a: u, b: v, kinds } = edge
    if (crossesRailOpening(u, v)) continue
    const weight = ((u.ring + v.ring) / 2 / lastRing) ** 0.8
    let width, colour
    if (kinds.has('window')) {
      const frame = kinds.has('shell') || kinds.has('portal')
      width = frame ? 0.11 : 0.065
      colour = lit(frame ? 0xf4f5f0 : 0xe4f0f2, frame ? 0x6c86a6 : 0x5a7a9a)
    } else if (kinds.has('portal') && kinds.has('shell')) {
      width = 0.19
      colour = lit(0xfffdf4, 0x8ea6c6)
    } else if (kinds.has('portal')) {
      width = 0.075
      colour = lit(0xe6f0f2, 0x607f9d)
    } else if (kinds.has('link')) {
      width = 0.115
      colour = lit(0xf5f5ee, 0x6c86a6)
    } else {
      width = u.ring === v.ring ? 0.042 + 0.055 * weight : 0.05 + 0.085 * weight
      colour = lit(0xf2f3ec, 0x6b82a4)
    }
    k.line(colour, u.l, v.l, width)
  }
  k.cyl(0xd7dcd3, 0, 0.14, -14, 29.98, 0.26, 27.98)
}
