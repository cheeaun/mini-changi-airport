import { night, Illuminated, lightField } from './lighting.js'
import { illuminateHall, lit, T, V, Kit, pi, cos, sin, white } from './kit.js'
import { levelName } from './directory.js'
import { heights } from './grade.js'

// Shared outer seam of the visible indoor funnel and the exterior gridshell.
export const vortexRim = {
  x: -4.93,
  z: -59.57,
  radius: 2.25,
  height: 4.67,
  segments: 32,
}

// Below ground the cut shows only the glass casing up to the L1 pool.
export function vortexView(level) {
  const y = heights[levelName(level)]
  return y < heights.L1
    ? { label: heights.L1, target: (y + heights.L1) / 2 }
    : { label: heights.L1 + 4.13, target: heights.L1 + 2.09 }
}

// Regular Jewel timetable in SGT. Allow about 3½ minutes for
// each show, including the final performance at closing time.
const starts = [1170, 1200, 1260, 1320]
export function vortexState(minute) {
  const show = starts.some((t) => minute >= t && minute < t + 3.5)
  return { show, running: show || (minute >= 600 && minute < 1320) }
}

// The oculus stays above the same point on every Jewel cut. The falling sheet
// accelerates under gravity, so its UVs are based on flight time from the lip.
export function rainVortex(kit, anim, resources, level, exterior = false) {
  const { x, z } = vortexRim
  const offset = heights.L1 - heights[levelName(level)]
  // Every cut rebuilds this group. Its plants and spray must be identical
  // even if floors are loaded in a different order.
  let seed = 73
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (values) => values[Math.floor(random() * values.length)]
  const k = new Kit(),
    root = k.group
  root.name = 'Rain Vortex'
  root.position.set(x, offset, z)
  const h = 3.84
  const clock = { value: 0 },
    show = { value: 0 }
  function add(geo, material) {
    let m = new T.Mesh(geo, material)
    resources.push(geo, material)
    root.add(m)
    return m
  }
  function ring(radius, y, width, tint, opacity = 1) {
    let mesh = add(
      new T.TorusGeometry(radius, width, 6, 80),
      new T.MeshBasicMaterial({
        color: tint,
        opacity,
        transparent: opacity < 1,
        depthWrite: opacity === 1,
      }),
    )
    mesh.rotation.x = pi / 2
    mesh.position.y = y
    return mesh
  }
  if (offset > 0) {
    // On the basement cut only the cylindrical water feature is visible.
    const tube = add(
      new T.CylinderGeometry(0.87, 0.87, offset, 64, 1, true),
      new T.MeshPhysicalMaterial({
        color: 0x90eafe,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    )
    tube.position.y = -offset / 2
    const flow = new Kit()
    flow.cyl(lit(0x67deee, 0x298bca), 0, -offset / 2, 0, 0.84, offset)
    for (let j = 0; j < 24; j++) {
      let a = (j * pi) / 12
      flow.cyl(
        0xc9f9ff,
        0.426 * sin(a),
        -offset / 2,
        0.426 * cos(a),
        0.032,
        offset,
      )
    }
    flow.group.name = 'Falling water'
    root.add(flow.finish())
    anim.push((_, minute) => {
      flow.group.visible = vortexState(minute).running
    })
    ring(0.87, 0.05 - offset, 0.033, white)
    ring(0.87, 0, 0.024, white)
    kit.group.add(k.finish())
    return root
  }
  // Alternating triangular glass panes and silver ribs flare out from the lip.
  const pos = [],
    colors = []
  const rows = [
    [0.56, h],
    [0.83, h + 0.27],
    [1.21, h + 0.49],
    [1.69, h + 0.68],
    [vortexRim.radius, vortexRim.height],
  ]
  function pane(i, j) {
    const [r, y] = rows[j],
      a = (2 * pi * (i + (j % 2) * 0.5)) / vortexRim.segments
    return V(cos(a) * r, y, sin(a) * r)
  }
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < vortexRim.segments; i++) {
      const a = pane(i, j),
        b = pane(i + 1, j),
        c = pane(i, j + 1),
        d = pane(i + 1, j + 1)
      const tri = j % 2 ? [a, b, d, a, d, c] : [a, b, c, b, d, c]
      const col = new T.Color(
        pick(
          exterior
            ? [0x4587aa, 0x5e9fbc, 0x6094b7, 0x77afc3]
            : [0x73cde0, 0x5aa7ce, 0xb8e9f1, 0x88d3eb],
        ),
      )
      tri.forEach((v) => {
        pos.push(...v)
        colors.push(...col.toArray())
      })
      for (const [u, v] of [[a, b], [a, c], j % 2 ? [a, d] : [b, c]])
        k.line(0xe4faff, u, v, 0.021)
      if (j === 3) k.line(white, c, d, 0.032)
    }
  // Projector points follow the same triangular nodes on every cut.
  const dots = []
  for (let j = 1; j < rows.length; j++)
    for (let i = 0; i < vortexRim.segments; i += 2) {
      const p = pane(i, j)
      dots.push([p.x, p.y + 0.024, p.z, j % 2 ? 0x488aff : 0xbacfff, 0.18])
    }
  const constellation = lightField(dots, 'Oculus lights')
  constellation.renderOrder = 6
  root.add(constellation)
  resources.push(constellation.geometry, constellation.material)
  const glass = new T.BufferGeometry()
  glass.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  glass.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  glass.computeVertexNormals()
  const paneMaterial = {
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    opacity: exterior ? 0.89 : 0.48,
    depthWrite: false,
  }
  const funnel = add(
    glass,
    exterior
      ? new Illuminated({
          emissive: 0x462960,
          ...paneMaterial,
          roughness: 0.24,
          forceSinglePass: true,
        })
      : new T.MeshBasicMaterial(paneMaterial),
  )
  // Draw the exterior glass over the water and mist, leaving the lip open.
  if (exterior) funnel.renderOrder = 4
  ring(0.565, h, 0.035, 0xf2ffff)
  const profile = []
  for (let i = 0; i <= 84; i++) {
    let t = i / 84
    let radius =
      0.238 +
      0.324 * Math.exp(-t * 18) +
      0.115 * t * t * t +
      0.016 * sin(t * 11)
    profile.push(new T.Vector2(radius, h - (h - 0.14) * t))
  }
  const water = add(
    new T.LatheGeometry(profile, 96),
    new T.ShaderMaterial({
      uniforms: { clock, show, night },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `
    varying vec2 flow;
    uniform float clock;
    void main(){
      flow=uv;
      vec3 p=position;
      p.xz*=1.+.029*sin(uv.x*75.398+uv.y*10.-clock*2.)*uv.y;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
      fragmentShader: `
    varying vec2 flow;
    uniform float clock,show,night;
    float hash(float p){return fract(sin(p*37.347)*741.973);}
    void main(){
      float u=flow.x, v=flow.y;
      float col=u*174.+1.8*sin(v*4.+clock*.75)+v*4.;
      float seed=hash(floor(col));
      float t=sqrt(.03+v)*4.-clock*(1.3+seed*.32);
      float glint=pow(.5+.5*sin(6.283*(t+seed*10.)),5.);
      float lines=(1.-smoothstep(.1,.48,abs(fract(col)-.5)))*seed;
      float foam=smoothstep(.81,1.,v)+.48*(1.-smoothstep(.0,.12,v));
      vec3 sky=mix(vec3(.016,.34,.58),vec3(.17,.84,.92),.5+.5*sin(u*25.13+v*3.));
      float beam=.5+.5*cos(v*5.+clock*1.6+u*6.283);
      vec3 glow=mix(vec3(.08,.16,.86),vec3(.52,.21,.87),beam);
      vec3 base=mix(sky,glow,show*.88)+vec3(.05,.14,.34)*night;
      float highlight=(lines*(.31+.94*glint)+foam*.7+.17*seed)*(1.-.52*show);
      gl_FragColor=vec4(mix(base,vec3(1.),min(1.,highlight)),.54+highlight*.48);
      #include <colorspace_fragment>
    }`,
    }),
  )
  water.name = 'Falling water'
  water.renderOrder = 2
  // A shallow pool, concentric waves and a fine cloud of backlit spray.
  k.cyl(0x226778, 0, 0.055, 0, 2.16, 0.11)
  k.cyl(lit(0x219fb8, 0x105073), 0, 0.126, 0, 2.08, 0.04)
  k.cyl(0x42d7d5, 0, 0.148, 0, 1.39, 0.018)
  ring(1.06, 0.148, 0.032, white)
  const splash = ring(0.39, 0.176, 0.052, 0xdfffff)
  const waves = [0, 1, 2].map(() => ring(1, 0.164, 0.012, 0xe7ffff, 0.73))
  const mist = new T.BufferGeometry(),
    particles = []
  for (let i = 0; i < 520; i++) particles.push(random(), random(), random())
  mist.setAttribute('position', new T.Float32BufferAttribute(particles, 3))
  const spray = new T.Points(
    mist,
    new T.ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      depthWrite: false,
      vertexShader: `
    uniform float clock;
    varying float alpha;
    void main(){
      float t=fract(position.y+clock*(.7+position.z));
      float a=position.x*6.283;
      float r=.31+t*(.19+position.z*.41);
      vec3 p=vec3(cos(a)*r,.17+1.7*t*(1.-t)*position.z,sin(a)*r);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      gl_PointSize=clamp(projectionMatrix[1][1]*42.*(.36+position.z),1.,35.);
      alpha=(1.-t)*.56;
    }`,
      fragmentShader: `
    varying float alpha;
    void main(){gl_FragColor=vec4(.91,1.,1.,alpha*(1.-smoothstep(.0,.5,length(gl_PointCoord-.5))));}`,
    }),
  )
  resources.push(mist, spray.material)
  root.add(spray)
  spray.name = 'Vortex mist'
  spray.renderOrder = 3
  if (exterior) k.cyl(0xf4e3cb, 0, -0.06, 0, 6.03, 0.12)
  // Reserve the same terrace footprints for pedestrians on L1.
  const terraces = []
  root.userData.blocked = (x, z) =>
    Math.hypot(x, z) < 1.14 ||
    terraces.some(
      ({ u, v, a }) =>
        Math.abs((x - u) * cos(a) + (z - v) * sin(a)) < 0.32 &&
        Math.abs((z - v) * cos(a) - (x - u) * sin(a)) < 0.29,
    )
  // Forest Valley rises behind the pool, leaving the south viewing steps open.
  for (let tier = 0; tier < 3; tier++) {
    const r = 1.55 + tier * 0.49
    for (let i = 0; i < 44; i++) {
      let a = (pi * i) / 22
      if (sin(a) > 0.25 || Math.abs(cos(a)) < 0.18) continue
      let u = cos(a) * r,
        v = sin(a) * r,
        y = 0.18 + tier * 0.27
      terraces.push({ u, v, a })
      k.box(0x43876a, u, y / 2, v, 0.53, y, 0.48, -a)
      k.box(0xbac999, u, y, v, 0.54, 0.06, 0.47, -a)
      // The two B–E rails pass 13.8 and 17.8 metres north of the oculus.
      const underTrack = v < -0.93 && v > -2.23
      k.tree(
        u,
        y,
        v,
        Math.min(underTrack ? (1.02 - y) / 2.9 : 1, 0.13 + random() * 0.21),
        random,
      )
      for (let j = 0; j < 4; j++)
        k.ball(
          pick([0x40a465, 0x98c854, 0x267458, 0x529d4d]),
          u + random() * 0.5 - 0.25,
          y + 0.1,
          v + random() * 0.46 - 0.23,
          0.2 + random() * 0.14,
        )
      if (i % 2 === 0)
        k.ball(lit(0xffca57), u * 0.91, y + 0.25, v * 0.91, 0.085)
    }
  }
  kit.group.add(k.finish())
  illuminateHall(root, true)
  anim.push((t, minute) => {
    clock.value = t
    const state = vortexState(minute)
    splash.visible = water.visible = spray.visible = state.running
    constellation.visible = state.show
    if (!exterior)
      funnel.material.color
        .setRGB(1, 1, 1)
        .multiplyScalar(1 - night.value * 0.84)
    show.value = state.show ? 1 : night.value * 0.18
    waves.forEach((w, j) => {
      w.visible = state.running
      let f = (t * 0.71 + j / 3) % 1
      w.scale.setScalar(0.4 + 0.62 * f)
      w.material.opacity = (1 - f) * 0.89
    })
  })
  return root
}

// Paired garden overlooks face the cascade from the public side of the rail.
// The western planting carries suspended flower globes. The east terraces
// have short rocky cascades with a broken sheet of water at each tread.
export function overlooks(k, labels) {
  for (const s of [-1, 1]) {
    const x = -4.93 + s * 3.86,
      z = -59.43
    const garden = new Kit()
    for (let i = 0; i < 9; i++) {
      const h = -0.89 + i * 0.11,
        u = -1.27 + 0.152 * i
      garden.box(0xa08465, u, h - 0.083, 0, 0.168, 0.145, 0.8)
      garden.box(0xe3be91, u, h, 0, 0.167, 0.027, 0.806)
      garden.box(white, u, h + 0.017, 0, 0.017, 0.014, 0.78)
      for (let side of [-1, 1]) {
        garden.box(
          0x456b53,
          u,
          (h - 1.24) / 2,
          side * 0.71,
          0.18,
          1.21 + h,
          0.56,
        )
        garden.ball(0x43835a, u, h, side * 0.66, 0.415, 0.34, 0.44)
        garden.ball(
          0x7bbc55,
          u + 0.042,
          h + 0.14,
          side * 0.87,
          0.31,
          0.28,
          0.34,
        )
        garden.ball(
          i % 2 ? 0xffb155 : 0xef6180,
          u - 0.01,
          h + 0.193,
          side * 0.69,
          0.084,
        )
        if (i % 2 === 0)
          garden.cyl(white, u, h + 0.11, side * 0.41, 0.022, 0.23)
      }
      if (s > 0) {
        garden.ball(0x718981, u, h + 0.026, 0.66, 0.34, 0.223, 0.451)
        garden.box(0x5bcada, u, h + 0.141, 0.63, 0.162, 0.023, 0.21)
        garden.box(0xb2f5f5, u - 0.081, h + 0.084, 0.63, 0.018, 0.119, 0.21)
      }
    }
    for (const side of [-1, 1])
      garden.line(
        white,
        [-1.27, -0.66, side * 0.41],
        [-0.043, 0.23, side * 0.41],
        0.025,
      )
    garden.box(0xc09c73, 0.11, -0.05, 0, 0.42, 0.089, 0.829)
    if (s < 0)
      for (let j = 0; j < 3; j++) {
        const u = -0.62 + j * 0.245,
          v = j % 2 === 0 ? 0.68 : -0.72,
          h = 0.49 + j * 0.155
        garden.cyl(0xc7dbcc, u, h + 0.293, v, 0.008, 0.586)
        garden.ball(0x498a60, u, h, v, 0.29)
        for (let i = 0; i < 32; i++) {
          const y = (i + 0.5) / 16 - 1,
            r = Math.sqrt(1 - y * y)
          garden.ball(
            i % 6 < 2 ? 0xe44982 : 0xffefdf,
            u + 0.141 * r * cos(i * 2.4),
            h + 0.141 * y,
            v + 0.141 * r * sin(i * 2.4),
            0.084,
          )
        }
      }
    for (const side of [-1, 1]) {
      garden.box(0x8b603d, 0.18, 0.087, side * 0.75, 0.17, 0.131, 0.63)
      for (let j = 0; j < 4; j++)
        garden.box(
          0xe4bc83,
          0.107 + 0.05 * j,
          0.16,
          side * 0.75,
          0.045,
          0.029,
          0.65,
        )
    }
    k.merge(garden, x, 0, z, s === 1 ? 0 : pi)
    k.box(0x1b7064, x, 0.297, z + 0.451, 0.82, 0.134, 0.036)
    labels.sign(
      s === 1 ? 'East Trail' : 'West Trail',
      0x1b7064,
      x,
      0.297,
      z + 0.472,
      0,
      0.8,
    )
  }
}
