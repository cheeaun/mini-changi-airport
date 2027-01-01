import { Illuminated, lightField, night } from './lighting.js'
import { solar, skyGarden, palm } from './landscape.js'
import {
  ambientShade,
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
  for (let x of [-13.2, 3.9]) {
    k.box(0x74b576, x, 0.28, -67.52, 3.65, 0.54, 2.17)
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
  // Separate Jewel Wing along the link to T3. Vertical fins and V piers.
  const wing = new Kit()
  wing.box(pane, 0, 3.71, 0, 4.02, 4.02, 2.02)
  wing.box(0xdee2dc, 0, 5.77, 0, 4.19, 0.12, 2.16)
  for (const side of [-1, 1]) {
    for (let i = -15; i <= 15; i++)
      wing.box(
        i % 3 ? 0xc2c7c2 : white,
        i * 0.132,
        3.71,
        side * 1.04,
        0.048,
        4.12,
        0.16,
      )
    for (let i = -7; i <= 7; i++)
      wing.box(0xd2d7cf, side * 2.04, 3.71, i * 0.135, 0.16, 4.12, 0.058)
    for (let j = 0; j < 8; j++) {
      const x = (((j * 7) % 13) - 6) * 0.245,
        y = 1.91 + j * 0.49
      wing.box(frame, x, y, side * 1.13, 0.69, 0.12, 0.23)
      wing.box(0x68a851, x, y + 0.103, side * 1.14, 0.67, 0.127, 0.209)
    }
    for (let x of [-1.26, 1.26])
      for (let f of [-1, 1])
        wing.line(
          0x9c7159,
          [x, 0.02, side * 0.68],
          [x + f * 0.64, 1.75, side * 0.68],
          0.17,
        )
  }
  wing.box(0x465d62, 0, 0.68, 1.12, 2.43, 1.36, 0.079)
  const wingSign = shopSigns(base, [])
  wingSign.sign('Crowne Plaza', 0x465d62, -0.21, 0.97, -9.82, -0.026, 2.19)
  wingSign.finish()
  wing.box(0x7a9fad, -0.55, 1.45, 3.743, 0.71, 0.59, 5.836)
  wing.box(white, -0.55, 1.78, 3.743, 0.83, 0.07, 5.836)
  // The enclosed link lands on the podium at the north terrace edge.
  wing.box(0x406780, -0.55, 1.06, 6.37, 0.74, 0.548, 0.54)
  for (const side of [-1, 1]) {
    wing.box(0x477288, -0.55 + side * 0.36, 1.446, 3.78, 0.02, 0.423, 5.48)
    for (let i = 0; i < 13; i++)
      wing.box(
        0xd3dcda,
        -0.55 + side * 0.368,
        1.446,
        1.32 + i * 0.43,
        0.023,
        0.447,
        0.036,
      )
  }
  const annex = wing.finish()
  annex.name = 'Jewel Wing'
  annex.position.set(-0.18, 0, -10.99)
  annex.rotation.y = -0.026
  base.group.add(annex)
}

// A separate skin lets the floor bands, garden and trains show through.
export function panes(k, skin, opacity = 0.89, material = null) {
  const g = skin.finish(false)
  const m =
    material ??
    new Illuminated({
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
// Warm interior light shows through the lower and middle storeys at night.
// The upper glass stays cooler and darker so the crown stays subdued.
function jewelGlass(shader) {
  ambientShade(shader)
  shader.uniforms.night = night
  shader.vertexShader =
    'varying vec2 jewelPanel;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 jewelPlace=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        jewelPlace=instanceMatrix*jewelPlace;
      #endif
      jewelPanel=vec2(jewelPlace.y,atan(jewelPlace.z,jewelPlace.x));`,
    )
  shader.fragmentShader =
    'uniform float night;varying vec2 jewelPanel;\n' +
    shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float jewelHigh=clamp(jewelPanel.x/5.72,0.,1.);
      float jewelSpill=1.-smoothstep(.36,.84,jewelHigh);
      float jewelBays=.7+.3*sin(jewelPanel.y*9.+jewelHigh*7.);
      float jewelTop=smoothstep(.46,.95,jewelHigh);
      vec3 jewelLight=vec3(1.15,.74,.32)*jewelSpill*jewelBays;
      jewelLight+=vec3(.16,.3,.46)*jewelTop;
      totalEmissiveRadiance+=night*jewelLight;`,
    )
}
function jewelPaneMaterial(opacity) {
  const m = new Illuminated({
    name: 'Jewel facade glass',
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
    emissive: 0x12334a,
    transparent: true,
    opacity,
    depthWrite: false,
    roughness: 0.29,
  })
  m.onBeforeCompile = jewelGlass
  m.customProgramCacheKey = () => 'jewel-facade'
  return m
}
function jewelPortalMaterial(opacity) {
  return new Illuminated({
    name: 'Jewel portal glass',
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
    emissive: 0xffc478,
    transparent: true,
    opacity,
    depthWrite: false,
    roughness: 0.29,
  })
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
export function jewelWall(k, links) {
  const skin = new Kit(),
    portals = new Kit(),
    portalLights = []
  const n = 168
  const ribEmission = 0xa9cbff,
    latticeEmission = 0x6f9dbb,
    baseEmission = 0x6fb6e8,
    bandEmission = 0xb98d52
  const at = (j, r, y) =>
    V(
      (15 + r) * sin((2 * pi * j) / n),
      y,
      -14 + (14 + r) * cos((2 * pi * j) / n),
    )
  const portal = (j) => {
    const p = at(j + 0.5, 0, 0)
    if (Math.abs(p.z + 14.63) < 1.08) return 1
    const x = p.x * 0.69 - 4.6,
      z = (p.z + 14) * 0.56 - 60.6
    return links.some(({ center, axis }) => {
      const u = x - center.x,
        v = z - center.z
      return (
        Math.abs(u * axis.z - v * axis.x) < 0.54 &&
        Math.abs(u * axis.x + v * axis.z) < 0.3
      )
    })
      ? 2
      : 0
  }
  for (let i = 0; i < n; i++) {
    const gap = portal(i),
      base = gap === 1 ? 4.28 : 3.72
    const line = (kit, r, y, h, w, c) =>
      kit.line(c, at(i, r, y), at(i + 1, r, y), w, h)
    if (gap === 1) line(portals, 0, base / 2, base, 0.05, glass)
    else line(skin, 0, (gap ? base : 5.72) / 2, gap ? base : 5.72, 0.05, glass)
    if (gap === 1)
      for (const y of [1.2, 2.5]) {
        const p = at(i + 0.5, 0.35, y)
        portalLights.push([p.x, p.y, p.z, 0xffc070, 3.4])
      }
    if (gap === 1) line(skin, 0, 5.61, 0.23, 0.052, glass)
    if (gap === 2) {
      // Glazed spandrel and infill above the curved roof of the link.
      line(skin, 0, 5.47, 0.5, 0.055, glass)
      line(k, -0.18, 4.55, 1.7, 0.06, glass)
    }
    const p = at(i, 0.06, 0)
    const prev = portal((i + n - 1) % n)
    const height = prev && gap ? base : 5.72
    k.box(
      lit(0xb0d2db, ribEmission),
      p.x,
      height / 2,
      p.z,
      0.057,
      height,
      0.072,
    )
    for (const y of [0.33, 1.82, 3.24, 4.61, 5.69]) {
      if (gap && y > base && y < 5.65) continue
      line(k, 0.035, y, 0.122, 0.15, lit(white, latticeEmission))
      const inner =
        y < 1
          ? lit(0xe8ddcb, baseEmission)
          : y < 4.8
            ? lit(0xe8ddcb, bandEmission)
            : 0xe8ddcb
      line(k, -0.71, y - 0.07, 0.14, 1.49, inner)
      if (
        i % 2 === 0 &&
        y < 5.65 &&
        Math.abs(p.z + 14.63) > 1.87 &&
        Math.abs(p.z + 7.75) > 1.72
      ) {
        const v = at(i, -0.78, y + 0.46)
        const pane =
          i % 4 !== 0
            ? lit(0xefbb71, 0xffc685)
            : y < 1.9 && i % 12 === 0
              ? lit(0x82bbce, 0x4f8cff)
              : lit(0x82bbce, 0xdcebff)
        k.box(pane, v.x, v.y, v.z, 0.51, 0.77, 0.47)
      }
    }
    if (gap) {
      if (gap === 1) line(k, 0.13, 5.57, 0.16, 0.36, white)
      line(k, 0.11, base, 0.12, 0.32, 0xb3cdd8)
      line(
        k,
        -0.55,
        base - 0.067,
        0.13,
        1.6,
        gap === 1 ? lit(dark, 0xffb45e) : dark,
      )
    }
    if (!!gap !== !!prev) {
      const h = gap || prev
      const y = h === 1 ? 4.28 : 3.72
      const theta = (2 * pi * i) / n
      k.box(white, p.x, (y + 5.55) * 0.5, p.z, 0.164, 5.55 - y, 0.39, theta)
      const v = at(i, -0.63, (y + 5.5) * 0.5)
      k.box(dark, v.x, v.y, v.z, 0.11, 5.5 - y, 1.09, theta)
    }
  }
  panes(k, skin, 0.88, jewelPaneMaterial(0.88))
  if (portals.parts.size) panes(k, portals, 0.88, jewelPortalMaterial(0.88))
  if (portalLights.length) {
    const glow = lightField(portalLights, 'Jewel portal glow', false, true)
    glow.renderOrder = 6
    k.group.add(glow)
  }
  for (let i = 0; i < 74; i++) {
    const p = at((i * n) / 74, -4.1, 0)
    if (Math.abs(p.z + 14.6) < 1.75) continue
    k.tree(p.x, 3.52, p.z, 0.92 + (i % 5) * 0.087)
  }
  k.cyl(0xc7e0d7, 0, 0.14, -14, 29.98, 0.26, 27.98)
}
