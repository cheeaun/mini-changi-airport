import { lampGrid } from './pavement.js'
export { lampGrid }
import SunCalc from 'suncalc'
import * as T from 'three'
import { porticos } from './frontage.js'
import { heights } from './grade.js'

// Shared by all floors and by newly loaded aircraft. The airport frame
// rotates geographic east/south into the local X/Z axes (scripts/geography.py).
export const night = { value: 0 }
export function sunlight(timestamp, bearing) {
  const { altitude, azimuth } = SunCalc.getPosition(
    new Date(timestamp),
    1.355,
    103.988,
  )
  // SunCalc measures from south towards west.
  const heading = bearing - azimuth
  const direction = new T.Vector3(
    Math.sin(heading) * Math.cos(altitude),
    Math.sin(altitude),
    Math.cos(heading) * Math.cos(altitude),
  )
  const degrees = (altitude * 180) / Math.PI
  const daylight = T.MathUtils.smoothstep(degrees, -6, 12)
  const warmth =
    T.MathUtils.smoothstep(degrees, -5, 2) *
    (1 - T.MathUtils.smoothstep(degrees, 6, 19))
  const direct = T.MathUtils.smoothstep(degrees, 0, 13)
  return {
    direction,
    daylight,
    warmth,
    direct,
    night: 1 - T.MathUtils.smoothstep(degrees, -5, 4),
  }
}

// Three clones these materials for stencil cuts and portal masks.
// Keeping the hook on the prototype preserves lighting on those copies.
export class Illuminated extends T.MeshStandardMaterial {
  onBeforeRender() {
    this.emissiveIntensity = night.value * (this.glowStrength ?? 1)
  }
}

// Many fields share the same small set of lamp colors.
const tints = new Map()
// A field is visible only when its glow can be seen. Track every field so
// a change of daylight does not need a full scene traversal.
export const lightMaterials = new Set()
// Glossy surfaces sample a small sky reflection. Scale it with daylight.
export const glossMaterials = new Set()
function tint(value) {
  if (typeof value !== 'number' && typeof value !== 'string')
    return new T.Color(value)
  let color = tints.get(value)
  if (!color) tints.set(value, (color = new T.Color(value)))
  return color
}

// Batch the soft light around fixtures without a scene light per bulb.
// World-space diameters shrink with zoom, leaving a small core at map scale.
export function lightField(points, name, directional = false, diffuse = false) {
  const g = new T.BufferGeometry()
  const positions = new Float32Array(points.length * 3)
  const colors = new Float32Array(positions.length)
  const diameters = new Float32Array(points.length)
  const reverse = directional ? new Float32Array(positions.length) : null
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    positions[i * 3] = p[0]
    positions[i * 3 + 1] = p[1]
    positions[i * 3 + 2] = p[2]
    const color = tint(p[3])
    colors[i * 3] = color.r
    colors[i * 3 + 1] = color.g
    colors[i * 3 + 2] = color.b
    diameters[i] = p[4]
    if (reverse) {
      const back = tint(p[5])
      reverse[i * 3] = back.r
      reverse[i * 3 + 1] = back.g
      reverse[i * 3 + 2] = back.b
    }
  }
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setAttribute('color', new T.BufferAttribute(colors, 3))
  g.setAttribute('diameter', new T.BufferAttribute(diameters, 1))
  if (reverse) g.setAttribute('reverseTint', new T.BufferAttribute(reverse, 3))
  const viewport = new T.Vector4()
  const material = new T.ShaderMaterial({
    defines: directional
      ? { TWO_FACES: 1 }
      : diffuse
        ? { DIFFUSE_GLOW: 1 }
        : {},
    uniforms: { night, height: { value: 1 } },
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: T.NotEqualStencilFunc,
    stencilFuncMask: 1,
    stencilWriteMask: 0,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexColors: true,
    vertexShader: `attribute float diameter;
    #ifdef TWO_FACES
      attribute vec3 reverseTint;
    #endif
    uniform float height;
    varying vec3 tint;
    void main(){
      tint=color;
      #ifdef TWO_FACES
        if(viewMatrix[2][2]<0.) tint=reverseTint;
      #endif
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      #ifdef DIFFUSE_GLOW
        gl_PointSize=clamp(diameter*projectionMatrix[1][1]*height*.5,1.,384.);
      #else
        gl_PointSize=clamp(diameter*projectionMatrix[1][1]*height*.5,3.,96.);
      #endif
    }`,
    fragmentShader: `varying vec3 tint;
    uniform float night;
    void main(){
      float r=length(gl_PointCoord-.5)*2.;
      #ifdef DIFFUSE_GLOW
        float glow=.085*pow(max(0.,1.-r*r),3.);
      #else
      float glow=pow(max(0.,1.-r),3.)+.66*(1.-smoothstep(.04,.2,r));
      #endif
      gl_FragColor=vec4(tint,night*glow);
      #include <colorspace_fragment>
    }`,
  })
  lightMaterials.add(material)
  const field = new T.Points(g, material)
  field.name = name
  field.onBeforeRender = (renderer) => {
    material.uniforms.height.value = renderer.getCurrentViewport(viewport).w
  }
  return field
}

// Moving aircraft use projected silhouettes outside the shadow camera.
export const solar = { direction: new T.Vector3(0, 1, 0), direct: 1 }
const golden = { value: 0 }
const shade = { value: 0 }

// Reuse the sun's visibility sample. Only reduce diffuse sky light where
// a caster blocks the sun. Keep artificial lights and reflections intact.
const shadowLighting = T.ShaderChunk.lights_fragment_begin.replace(
  /directLight\.color \*= ([^;]*getShadow\( directionalShadowMap[^;]*);/,
  'sunVisibility = $1; directLight.color *= sunVisibility;',
)
export function castContrast(shader) {
  shader.uniforms.castShade = shade
  shader.fragmentShader =
    'uniform float castShade;\n' +
    shader.fragmentShader
      .replace(
        '#include <lights_fragment_begin>',
        'float sunVisibility = 1.0;\n' + shadowLighting,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 1.0 - castShade * (1.0 - sunVisibility);`,
      )
}

export function setSun(light) {
  golden.value = light.warmth ?? 0
  shade.value = Math.sqrt(light.direct) * (0.16 + 0.38 * golden.value)
  night.value = light.night
  for (const material of lightMaterials) material.visible = night.value > 0
  for (const material of glossMaterials)
    material.envMapIntensity =
      (0.08 + 0.9 * light.daylight) * (material.userData.glossScale ?? 1)
  solar.direction.copy(light.direction)
  solar.direct = light.direct
}
export function shadowOffset(h) {
  return solar.direction
    .clone()
    .multiplyScalar(-h / Math.max(0.01, solar.direction.y))
    .setY(0)
}

export function lightPavement(mesh, lamp = null) {
  const applyColors = mesh.material.onBeforeCompile
  const key = mesh.material.customProgramCacheKey()
  mesh.material.customProgramCacheKey = () =>
    'lit/' + key + (lamp ? '/map' : '')
  mesh.material.onBeforeCompile = (s) => {
    applyColors(s)
    castContrast(s)
    s.uniforms.night = night
    if (lamp) {
      s.uniforms.lampMap = lamp.lampMap
      s.uniforms.lampBounds = lamp.lampBounds
      s.vertexShader =
        'uniform vec4 lampBounds;varying vec2 lampUv;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
    lampUv=(position.xz-lampBounds.xy)*lampBounds.zw;`,
        )
      s.fragmentShader =
        'uniform float night;uniform sampler2D lampMap;varying vec2 lampUv;\n' +
        s.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
    float pool=texture2D(lampMap,lampUv).r;
    totalEmissiveRadiance+=night*pool*vec3(.22,.185,.137);`,
        )
      return
    }
    s.vertexShader =
      'attribute float lampPool,canopy;varying float pool;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npool=max(lampPool,.73*canopy);',
      )
    s.fragmentShader =
      'uniform float night;varying float pool;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
    totalEmissiveRadiance+=night*pool*vec3(.22,.185,.137);`,
      )
  }
}

// Preserve painted colours under the hall lighting, including tile joints.
export function gardenLight(shader) {
  fillLight(shader, '.42,.4,.31')
}
// Moving exterior traffic samples the same local lamp and canopy light as
// the pavement around it. Away from lights it stays dark.
const streetCell = 0.25
const streetCanopies = porticos
  .filter((p) => !p.basement)
  .map((p) => ({
    ...p,
    c: Math.cos(p.a),
    s: Math.sin(p.a),
    y: p.level.endsWith('l1') ? heights.L1 : heights.L2,
    depth: p.curb + p.width + 0.6,
  }))
function blankStreetTexture() {
  const texture = new T.DataTexture(
    new Uint8Array(4),
    1,
    1,
    T.RGBAFormat,
    T.UnsignedByteType,
  )
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}
export const streetLight = { value: blankStreetTexture() }
export const streetBounds = { value: new T.Vector4(0, 0, 1, 1) }
export function setStreetLamps(lamps) {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (const [x, , z] of lamps) {
    minX = Math.min(minX, x - 3)
    maxX = Math.max(maxX, x + 3)
    minZ = Math.min(minZ, z - 3)
    maxZ = Math.max(maxZ, z + 3)
  }
  for (const p of streetCanopies) {
    for (const u of [-p.w / 2, p.w / 2])
      for (const v of [0, p.depth]) {
        const x = p.x + p.c * u + p.s * v,
          z = p.z - p.s * u + p.c * v
        minX = Math.min(minX, x - 2)
        maxX = Math.max(maxX, x + 2)
        minZ = Math.min(minZ, z - 2)
        maxZ = Math.max(maxZ, z + 2)
      }
  }
  if (!Number.isFinite(minX)) minX = maxX = minZ = maxZ = 0
  minX -= streetCell
  maxX += streetCell
  minZ -= streetCell
  maxZ += streetCell
  const width = Math.max(1, Math.ceil((maxX - minX) / streetCell)),
    height = Math.max(1, Math.ceil((maxZ - minZ) / streetCell))
  const data = new Uint8Array(width * height * 4)
  for (const [x, lampY, z] of lamps) {
    const surfaceY = lampY - 1.19
    const layers = []
    if (Math.abs(surfaceY - heights.L1) < 0.32) layers.push(0)
    if (Math.abs(surfaceY - heights.L2) < 0.32) layers.push(1)
    if (!layers.length) continue
    const loX = Math.max(0, Math.floor((x - 3 - minX) / streetCell - 0.5)),
      hiX = Math.min(width - 1, Math.ceil((x + 3 - minX) / streetCell - 0.5)),
      loZ = Math.max(0, Math.floor((z - 3 - minZ) / streetCell - 0.5)),
      hiZ = Math.min(height - 1, Math.ceil((z + 3 - minZ) / streetCell - 0.5))
    for (let iz = loZ; iz <= hiZ; iz++) {
      const pz = minZ + (iz + 0.5) * streetCell
      for (let ix = loX; ix <= hiX; ix++) {
        const px = minX + (ix + 0.5) * streetCell
        const d2 = (px - x) ** 2 + (pz - z) ** 2
        if (d2 >= 9) continue
        const value = Math.round((1 - d2 / 9) ** 3 * 255)
        for (const layer of layers) {
          const i = (iz * width + ix) * 4 + layer
          if (value > data[i]) data[i] = value
        }
      }
    }
  }
  for (const p of streetCanopies) {
    const layer = Math.abs(p.y - heights.L1) < 1e-6 ? 0 : 1
    let left = Infinity,
      right = -Infinity,
      near = Infinity,
      far = -Infinity
    for (const u of [-p.w / 2, p.w / 2])
      for (const v of [0, p.depth]) {
        const x = p.x + p.c * u + p.s * v,
          z = p.z - p.s * u + p.c * v
        left = Math.min(left, x - 2)
        right = Math.max(right, x + 2)
        near = Math.min(near, z - 2)
        far = Math.max(far, z + 2)
      }
    const loX = Math.max(0, Math.floor((left - minX) / streetCell - 0.5)),
      hiX = Math.min(width - 1, Math.ceil((right - minX) / streetCell - 0.5)),
      loZ = Math.max(0, Math.floor((near - minZ) / streetCell - 0.5)),
      hiZ = Math.min(height - 1, Math.ceil((far - minZ) / streetCell - 0.5))
    for (let iz = loZ; iz <= hiZ; iz++) {
      const pz = minZ + (iz + 0.5) * streetCell
      for (let ix = loX; ix <= hiX; ix++) {
        const px = minX + (ix + 0.5) * streetCell
        const dx = px - p.x,
          dz = pz - p.z
        const u = dx * p.c - dz * p.s,
          v = dx * p.s + dz * p.c
        const du = Math.abs(u) - p.w / 2,
          dv = Math.max(-v, v - p.depth)
        const out = Math.hypot(Math.max(du, 0), Math.max(dv, 0))
        if (out >= 2) continue
        const t = 1 - out / 2
        const value = Math.round(0.73 * t * t * (3 - 2 * t) * 255)
        const i = (iz * width + ix) * 4 + layer
        if (value > data[i]) data[i] = value
      }
    }
  }
  const texture = new T.DataTexture(
    data,
    width,
    height,
    T.RGBAFormat,
    T.UnsignedByteType,
  )
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.needsUpdate = true
  streetLight.value.dispose()
  streetLight.value = texture
  streetBounds.value.set(
    minX,
    minZ,
    1 / (width * streetCell),
    1 / (height * streetCell),
  )
}
export function trafficLight(shader) {
  // Square-root response lifts dark paint into street light without
  // washing out lighter paint.
  shader.uniforms.night = night
  shader.uniforms.streetMap = streetLight
  shader.uniforms.streetBounds = streetBounds
  shader.vertexShader =
    'varying vec3 streetPoint;varying float streetDeck;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 streetPosition=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        streetPosition=instanceMatrix*streetPosition;
      #endif
      streetPoint=(modelMatrix*streetPosition).xyz;
      streetDeck=modelMatrix[3].y;`,
    )
  shader.fragmentShader =
    'uniform float night;uniform sampler2D streetMap;uniform vec4 streetBounds;varying vec3 streetPoint;varying float streetDeck;\n' +
    shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec2 streetUv=(streetPoint.xz-streetBounds.xy)*streetBounds.zw;
      if(all(greaterThanEqual(streetUv,vec2(0.)))&&all(lessThanEqual(streetUv,vec2(1.)))){
        vec4 street=texture2D(streetMap,streetUv);
        float surround=mix(street.r,street.g,step(.53,streetDeck));
        totalEmissiveRadiance+=night*surround*sqrt(max(diffuseColor.rgb,vec3(0.)))*vec3(.4,.34,.25);
      }`,
    )
}
export function hallLight(shader) {
  fillLight(shader, '.86,.77,.63')
  // Keep interior lighting neutral as the exterior light turns amber.
  shader.uniforms.golden = golden
  shader.fragmentShader =
    'uniform float golden;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
  float neutral=dot(outgoingLight,vec3(.2126,.7152,.0722))/max(.04,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
  outgoingLight=mix(outgoingLight,diffuseColor.rgb*min(neutral,1.6),golden*.68);
  #include <opaque_fragment>`,
    )
}
function fillLight(shader, rgb) {
  shader.uniforms.night = night
  shader.fragmentShader =
    'uniform float night;\n' +
    shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
    totalEmissiveRadiance+=night*diffuseColor.rgb*vec3(${rgb});`,
    )
}

// Illuminate selected triangles of a continuous skin without adding a
// duplicate surface or a light per facet. Values are linear RGB.
const facetLit = new WeakSet()
export function facetLighting(mesh, colours) {
  mesh.geometry.setAttribute(
    'backlight',
    new T.Float32BufferAttribute(colours, 3),
  )
  const material = mesh.material
  if (facetLit.has(material)) return
  facetLit.add(material)
  const base = material.onBeforeCompile
  material.onBeforeCompile = (s, renderer) => {
    if (base) base.call(material, s, renderer)
    s.uniforms.night = night
    s.vertexShader =
      'attribute vec3 backlight; varying vec3 glowRGB;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nglowRGB=backlight;',
      )
    s.fragmentShader =
      'uniform float night; varying vec3 glowRGB;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=night*glowRGB;',
      )
  }
}

// Draw the window glow as flat quads on the ground. Screen-facing point
// sprites were clipped by the ground depth, which made horizontal stripes.
// They also hit the point size limit when the camera zoomed in.
export function facadeGlow(rings) {
  const radius = 2.1,
    // Stay above the apron surface and paint, but below walls and props.
    y = 0.125,
    tint = new T.Color(0xffcc83)
  const pos = [],
    color = [],
    uv = [],
    index = []
  let base = 0
  for (const ring of rings) {
    let d = 0.32
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring.at(i - 1),
        [u, v] = ring[i]
      const length = Math.hypot(u - x, v - z)
      for (; d < length; d += 0.64) {
        const px = x + ((u - x) * d) / length,
          pz = z + ((v - z) * d) / length
        for (const [sx, sz] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          pos.push(px + radius * sx, y, pz + radius * sz)
          color.push(tint.r, tint.g, tint.b)
          uv.push(sx, sz)
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3)
        base += 4
      }
      d -= length
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  geometry.setAttribute('glowUV', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  const material = new T.ShaderMaterial({
    defines: { DIFFUSE_GLOW: 1 },
    uniforms: { night },
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: T.NotEqualStencilFunc,
    stencilFuncMask: 1,
    stencilWriteMask: 0,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexColors: true,
    vertexShader: `attribute vec2 glowUV;
    varying vec2 glowUVV;
    varying vec3 tint;
    void main(){
      glowUVV=glowUV;
      tint=color;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `varying vec2 glowUVV;
    varying vec3 tint;
    uniform float night;
    void main(){
      float r=length(glowUVV);
      float glow=.085*pow(max(0.,1.-r*r),3.);
      gl_FragColor=vec4(tint,night*glow);
      #include <colorspace_fragment>
    }`,
  })
  lightMaterials.add(material)
  const field = new T.Mesh(geometry, material)
  field.name = 'Window glow'
  return field
}

// Active and exposed floors share their base materials. Use a second
// finish for exposed plans so no other floor or outdoor surface changes.
const recessed = new WeakMap(),
  ordinary = new WeakMap()
export function shadeLower(plan, lower) {
  if (!!plan.recessed === lower) return
  plan.recessed = lower
  plan.group.traverse((o) => {
    if (!o.isMesh || !o.material.color) return
    if (!lower) {
      if (ordinary.has(o.material)) o.material = ordinary.get(o.material)
      return
    }
    const source = o.material
    if (!recessed.has(source)) {
      const dim = source.clone()
      dim.onBeforeCompile = source.onBeforeCompile
      dim.customProgramCacheKey = source.customProgramCacheKey
      dim.color.multiplyScalar(0.68)
      dim.emissive?.multiplyScalar(0.68)
      recessed.set(source, dim)
      ordinary.set(dim, source)
    }
    o.material = recessed.get(source)
  })
}

export function skyPalette(light) {
  const { daylight, warmth, direct } = light
  const mix = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t)
  return {
    sky: mix(0x94baff, 0xfffbf7, daylight).lerp(
      new T.Color(0xffcd70),
      0.88 * warmth,
    ),
    ground: mix(0x657eac, 0xc1daf4, daylight).lerp(
      new T.Color(0xffbd77),
      0.46 * warmth,
    ),
    sun: mix(0xfff4dd, 0xffac49, warmth),
    ambient: 0.49 + daylight * 1.36 + 0.56 * warmth * (1 - daylight),
    intensity: 2.15 * direct,
    shadow: 0.94 + 0.06 * warmth,
  }
}

// Match the CSS color-mix(in srgb) page background. Safari uses this flat
// color around the page and needs an explicit change at each time of day.
export function pageColor({ daylight, warmth }) {
  const mix = (a, b, t) =>
    a.map((value, index) => Math.round(value + (b[index] - value) * t))
  const horizon = mix([0xc4, 0xe3, 0xf5], [0xff, 0xb8, 0x67], warmth)
  return mix(horizon, [0x0d, 0x1c, 0x37], 1 - daylight)
}
