import * as T from 'three'
import { lampGrid, night } from './lighting.js'

const maxShadows = 5
// Project the roof away from every lamp on this deck. Each lamp gets a
// soft shadow weighted by its share of the local pool. Fade the shadow at
// the edge of the same 3-unit pool used by lightPavement.
export function lampShadows(x, y, z, height, lamps) {
  const found = []
  let total = 0
  for (const [u, h, v] of lamps) {
    const d2 = (x - u) ** 2 + (z - v) ** 2
    if (d2 >= 9 || Math.abs(h - y - 1.19) > 0.32) continue
    const pool = (1 - d2 / 9) ** 3
    const scale = height / (h - y - height)
    found.push({
      pool,
      dx: (x - u) * scale,
      dz: (z - v) * scale,
    })
    total += pool
  }
  found.sort((a, b) => b.pool - a.pool || a.dx - b.dx || a.dz - b.dz)
  const weight = 0.84 / Math.max(1, total)
  return found
    .slice(0, maxShadows)
    .map(({ pool, dx, dz }) => [dx, dz, pool * weight])
}

// One texel per 60 m square, pointing to a list of overlapping beams.
// The tail of the texture holds links and poses. No per-car draw calls,
// or airport-wide loops over vehicles in the fragment shader.
const size = 128,
  cells = size * size,
  pitch = 6
const cell = (x) => Math.floor(x / pitch) + size / 2
export function vehicleLights(vehicles, lamps, aircraft = false) {
  const posts = lampGrid(lamps)
  // Each beam spans at most 4x4 cells including the penumbra.
  const data = new Float32Array(
    (cells + size * Math.ceil((vehicles.length * 23) / size)) * 4,
  )
  const texture = new T.DataTexture(
    data,
    size,
    data.length / (size * 4),
    T.RGBAFormat,
    T.FloatType,
  )
  const position = new T.Vector3(),
    direction = new T.Vector3()
  function update() {
    if (!night.value) return
    data.fill(0, 0, cells * 4)
    let cursor = cells
    for (const model of vehicles) {
      if (!model.visible || !model.parent.visible) continue
      model.getWorldPosition(position)
      model.getWorldDirection(direction)
      const { x, y, z } = position
      const scale = model.scale.x
      const roll = aircraft && model.userData.runway
      const intensity = roll
        ? 1.14 * T.MathUtils.smoothstep(0.92 - y, 0, 0.66)
        : aircraft
          ? 0.62
          : 0.49
      if (!intensity) continue
      const start = aircraft ? 4.25 * scale : 0.21 * scale
      const reach = roll ? 10 : aircraft ? 5 : 1.72
      const width = roll ? 1.85 : aircraft ? 1.17 : 0.36
      const shadows = aircraft
        ? []
        : lampShadows(x, y, z, 0.18 * scale, posts.at(x, z))
      const yaw = Math.atan2(direction.x, direction.z)
      const grade = aircraft
        ? 0
        : direction.y / Math.hypot(direction.x, direction.z)
      const pose = cursor
      const poseData = new Float32Array(28)
      poseData.set([x, roll ? 0.26 : y, z, yaw], 0)
      poseData.set([start, reach, width, intensity], 4)
      poseData[11] = grade
      for (let s = 0; s < maxShadows; s++) {
        const shadow = shadows[s]
        if (!shadow) break
        poseData.set(shadow, 8 + s * 4)
      }
      data.set(poseData, cursor * 4)
      cursor += 7
      const dx = (reach + start) * Math.sin(yaw),
        dz = (reach + start) * Math.cos(yaw)
      const shadowReach = Math.max(
        0,
        ...shadows.map((shadow) => Math.hypot(shadow[0], shadow[1])),
      )
      const r = Math.max(width, 0.38 + shadowReach)
      for (
        let i = Math.max(0, cell(x + Math.min(dx, 0) - r));
        i <= Math.min(size - 1, cell(x + Math.max(dx, 0) + r));
        i++
      )
        for (
          let j = Math.max(0, cell(z + Math.min(dz, 0) - r));
          j <= Math.min(size - 1, cell(z + Math.max(dz, 0) + r));
          j++
        ) {
          const index = (i + size * j) * 4
          data[4 * cursor] = pose
          data[4 * cursor + 1] = data[index]
          data[index] = cursor++
        }
    }
    texture.needsUpdate = true
  }
  function attach(mesh) {
    const source = mesh.material
    const mat = (mesh.material = source.clone())
    mat.customProgramCacheKey = () =>
      'vehicle/' + source.customProgramCacheKey()
    mat.onBeforeCompile = (s) => {
      source.onBeforeCompile(s)
      s.uniforms.beamNight = night
      s.uniforms.movingLights = { value: texture }
      s.vertexShader =
        'varying vec3 pavementPoint;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        vec4 surfacePoint=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          surfacePoint=instanceMatrix*surfacePoint;
        #endif
        pavementPoint=(modelMatrix*surfacePoint).xyz;`,
        )
      s.fragmentShader =
        projector +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        if(beamNight>0.) outgoingLight=projectVehicles(outgoingLight,pavementPoint);
        #include <opaque_fragment>`,
        )
    }
  }
  return { update, attach }
}

const projector = `
uniform highp sampler2D movingLights;
uniform float beamNight;
varying vec3 pavementPoint;
vec4 readLight(int id){
  return texelFetch(movingLights,ivec2(id%${size},id/${size}),0);
}
float lampCast(vec2 delta, vec2 f, vec2 side, float start, vec2 offset){
  if(dot(offset,offset)<1e-6)return 0.;
  vec2 q=delta-offset*clamp(dot(delta,offset)/dot(offset,offset),0.,1.);
  vec2 edge=abs(vec2(dot(q,side),dot(q,f)))-start*vec2(.41,.68);
  return 1.-smoothstep(-.025,.055,max(edge.x,edge.y));
}
vec3 projectVehicles(vec3 base, vec3 p){
  ivec2 cell=ivec2(floor(p.xz/${pitch}.))+${size / 2};
  if(any(lessThan(cell,ivec2(0))) || any(greaterThanEqual(cell,ivec2(${size}))))return base;
  int link=int(texelFetch(movingLights,cell,0).x);
  float light=0., shade=0.;
  while(link>0){
    vec2 entry=readLight(link).xy;
    link=int(entry.y);
    int id=int(entry.x);
    vec4 pose=readLight(id), beam=readLight(id+1), castData=readLight(id+2);
    vec2 f=vec2(sin(pose.w),cos(pose.w)), side=vec2(f.y,-f.x);
    vec2 delta=p.xz-pose.xz;
    float along=dot(delta,f);
    bool air=beam.x>1.;
    float dy=abs(p.y-pose.y-along*castData.w);
    float deck=1.-smoothstep(air?.18:.045,air?.36:.115,dy);
    float t=(along-beam.x)/beam.y;
    if(t>0. && t<1.){
      float halfWidth=beam.z*(.19+.81*t);
      float offset=air?.22:beam.x*.281;
      float u=(abs(dot(delta,side))-offset*(1.-t))/halfWidth;
      light+=deck*beam.w*exp(-2.4*u*u)*smoothstep(0.,.09,t)*(1.-smoothstep(.1,1.,t));
    }
    if(castData.z>0.){
      float clear=1.-castData.z*lampCast(delta,f,side,beam.x,castData.xy);
      for(int s=1;s<${maxShadows};s++){
        vec4 slot=readLight(id+2+s);
        if(slot.z>0.)clear*=1.-slot.z*lampCast(delta,f,side,beam.x,slot.xy);
      }
      shade=max(shade,deck*(1.-clear));
    }
  }
  return base*(1.-shade*beamNight)+vec3(1.,.92,.74)*light*beamNight;
}
`
