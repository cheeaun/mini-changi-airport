export { lampGrid } from './pavement.js'
import SunCalc from 'suncalc'
import * as T from 'three'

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
    this.emissiveIntensity = night.value
  }
}

// Many fields share the same small set of lamp colors.
const tints = new Map()
// A field is visible only when its glow can be seen. Track every field so
// a change of daylight does not need a full scene traversal.
export const lightMaterials = new Set()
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
  mesh.material.customProgramCacheKey = () => 'lit/' + key + (lamp ? '/map' : '')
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
export function facetLighting(mesh, colours) {
  mesh.geometry.setAttribute(
    'backlight',
    new T.Float32BufferAttribute(colours, 3),
  )
  mesh.material.onBeforeCompile = (s) => {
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

// Space overlapping, coreless halos by perimeter distance. Extra vertices
// along a curved wall must not make it brighter than a straight one.
export function facadeGlow(rings) {
  const points = []
  for (const ring of rings) {
    let d = 0.32
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring.at(i - 1),
        [u, v] = ring[i]
      const length = Math.hypot(u - x, v - z)
      for (; d < length; d += 0.64)
        points.push([
          x + ((u - x) * d) / length,
          0.77,
          z + ((v - z) * d) / length,
          0xffcc83,
          4.2,
        ])
      d -= length
    }
  }
  return lightField(points, 'Window glow', false, true)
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
