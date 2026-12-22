import { hallLight } from './lighting.js'
import { Kit, T, V, dark, gold, white, pi } from './kit.js'

// A single frame shared by both landing plans. The local z axis runs uphill.
// Both comb plates have a flat run-in so the risers vanish into the floor.
const balustrade = new T.MeshStandardMaterial({
  transparent: true,
  opacity: 0.29,
  depthWrite: false,
  roughness: 0.32,
})
const flat = 0.132,
  lane = 0.116,
  rail = 0.233
const clamp = (u) => Math.max(0, Math.min(1, u))
export function escalator({
  origin,
  run,
  rise,
  yaw,
  speed = 0.095,
  width = 1,
}) {
  const k = new Kit(),
    glass = new Kit()
  const height = (z) => rise * clamp((z - flat) / (run - 2 * flat))
  const slope = Math.atan2(rise, run - 2 * flat)
  const n = Math.ceil(run / 0.072),
    pitch = run / n
  const matrix = new T.Matrix4()
  const steps = new Kit()
  for (let i = 0; i < 2 * (n + 1); i++) {
    steps.box(0x455568, 0, 0, 0, 1, 1, 1)
    steps.box(0xf9c44c, 0, 0, 0, 1, 1, 1)
  }
  const treads = steps.finish(false).children[0]
  treads.boundingSphere = new T.Sphere(
    V(0, rise / 2, run / 2),
    Math.hypot(rise, run) / 2 + 0.35,
  )
  k.group.add(treads)
  // Frosted side panels with a continuous dark rubber handrail, brushed
  // metal stringers, recessed lighting and a divider between opposite lanes.
  for (const x of [-rail, 0, rail]) {
    const line = (c, h, w, d, a, b) =>
      k.line(c, [x, height(a) + h, a], [x, height(b) + h, b], w, d)
    for (const [a, b] of [
      [-0.023, flat],
      [flat, run - flat],
      [run - flat, run + 0.023],
    ]) {
      line(0x839aa8, -0.034, 0.034, 0.133, a, b)
      glass.line(
        0x7ec8dc,
        [x, height(a) + 0.065, a],
        [x, height(b) + 0.065, b],
        0.014,
        0.145,
      )
      line(0xf5fbfc, 0.135, 0.022, 0.013, a, b)
      line(0x1c3549, 0.15, 0.027, 0.024, a, b)
      line(0xdafdf7, 0.016, 0.025, 0.01, a, b)
    }
    for (const [z, sign] of [
      [0, -1],
      [run, 1],
    ]) {
      for (let j = 0; j < 6; j++) {
        const point = (i) => [
          x,
          height(z) + 0.083 + 0.067 * Math.cos((i * pi) / 6),
          z + sign * (0.023 + 0.067 * Math.sin((i * pi) / 6)),
        ]
        k.line(0x1c3549, point(j), point(j + 1), 0.027)
      }
      k.box(
        0x75939f,
        x,
        height(z) + 0.073,
        z + sign * 0.025,
        0.023,
        0.12,
        0.079,
      )
    }
  }
  // Brushed metal fascia with periodic expansion joints.
  for (const side of [-1, 1]) {
    const u = 0.251 * side
    k.line(
      0x6e8595,
      [u, -0.084, flat],
      [u, rise - 0.084, run - flat],
      0.011,
      0.098,
    )
    k.line(
      0xb5cbd3,
      [u, -0.106, flat],
      [u, rise - 0.106, run - flat],
      0.013,
      0.014,
    )
    for (let j = flat + 0.12; j < run - flat; j += 0.18)
      k.box(0xcddbe1, u, height(j) - 0.057, j, 0.013, 0.107, 0.005)
  }
  k.line(
    0x8dabb9,
    [0, -0.117, flat],
    [0, rise - 0.117, run - flat],
    0.476,
    0.094,
  )
  for (const sign of [1, -1]) {
    const z = sign > 0 ? 0 : run,
      y = height(z)
    for (const side of [-1, 1]) {
      const u = rail * side
      k.box(0x254353, u, y + 0.067, z - sign * 0.069, 0.039, 0.087, 0.039)
      k.box(
        side === sign ? 0x26e3a5 : 0xff5242,
        u,
        y + 0.08,
        z - sign * 0.091,
        0.032,
        0.04,
        0.009,
      )
    }
    k.box(0xb8c7c9, 0, y - 0.034, z - sign * 0.208, 0.474, 0.058, 0.135)
    for (let j = -8; j <= 8; j++)
      for (let row = 0; row < 2; row++)
        k.box(
          0xf2bd47,
          j * 0.025,
          y,
          z - sign * (0.185 + row * 0.035),
          0.016,
          0.008,
          0.016,
        )
    k.box(0x869ead, 0, y - 0.027, z - sign * 0.071, 0.474, 0.05, 0.15)
    for (let j = -9; j <= 9; j++)
      k.box(0x627984, j * 0.023, y, z - sign * 0.075, 0.006, 0.003, 0.129)
    for (const side of [-1, 1]) {
      const x = side * lane,
        enter = side === sign
      k.box(dark, x, y + 0.004, z - sign * 0.078, 0.146, 0.008, 0.099)
      if (enter) {
        for (const s of [-1, 1])
          k.line(
            0x58ffd1,
            [x + s * 0.038, y + 0.012, z - sign * 0.096],
            [x, y + 0.012, z - sign * 0.054],
            0.014,
          )
      } else {
        k.cyl(0xff5e51, x, y + 0.012, z - sign * 0.073, 0.068, 0.008)
        k.box(white, x, y + 0.017, z - sign * 0.073, 0.044, 0.004, 0.011)
      }
      k.box(gold, x, y + 0.006, z, 0.204, 0.008, 0.013)
    }
  }
  const sides = glass.finish(false)
  sides.children.forEach((m) => (m.material = balustrade))
  k.group.add(sides)
  const group = k.finish(false)
  group.position.copy(origin)
  group.rotation.y = yaw
  group.scale.x = width
  const cutHeight = { value: -100 },
    riding = { value: false }
  // The finished floor outline owns the well railings. Attaching a
  // second straight pair here would span the void at shared landings.
  const finishes = new Map()
  group.traverse((mesh) => {
    if (!mesh.isMesh) return
    const source = mesh.material
    if (!finishes.has(source)) {
      const material = source.clone()
      material.onBeforeCompile = (shader) => {
        hallLight(shader)
        shader.uniforms.landingHeight = cutHeight
        shader.uniforms.riding = riding
        shader.uniforms.stairFrame = {
          value: new T.Vector3(origin.y, origin.y + rise, run),
        }
        shader.vertexShader =
          'varying float stairZ;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
            stairZ=(instanceMatrix * vec4(transformed,1.)).z;`,
          )
        shader.fragmentShader =
          'varying float stairZ; uniform float landingHeight;uniform vec3 stairFrame;uniform bool riding;\n' +
          shader.fragmentShader.replace(
            '#include <clipping_planes_fragment>',
            `#include <clipping_planes_fragment>
            float run=stairFrame.z;
            if(landingHeight>-20. && !riding && landingHeight<stairFrame.y-.12){
                float cut=clamp((landingHeight-stairFrame.x)/(stairFrame.y-stairFrame.x),0.,1.);
                float fade=smoothstep(mix(.32,.91,cut),.99,stairZ/run);
                float noise=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.005837))));
                if(noise<fade)discard;
            }`,
          )
      }
      finishes.set(source, material)
    }
    mesh.material = finishes.get(source)
  })
  const along = V(Math.sin(yaw), 0, Math.cos(yaw)),
    across = V(Math.cos(yaw), 0, -Math.sin(yaw))
  const point = (up, travel) => {
    const z = up ? travel : run - travel
    const p = origin
      .clone()
      .addScaledVector(along, z)
      .addScaledVector(across, width * (up ? lane : -lane))
    p.y += height(z)
    return p
  }
  let belt = 0
  function update(t) {
    belt = t
    const f = ((t % pitch) + pitch) % pitch
    let index = 0
    for (const sign of [1, -1]) {
      for (let i = 0; i <= n; i++) {
        const a = Math.max(0, f + (i - 1) * pitch),
          b = Math.min(run, f + i * pitch)
        const z = sign > 0 ? (a + b) * 0.5 : run - (a + b) * 0.5
        const y = height(z),
          h = 0.029 + Math.tan(slope) * pitch
        const w = Math.max(0.00001, b - a)
        treads.setMatrixAt(
          index++,
          matrix
            .makeScale(0.209, h, w)
            .setPosition(sign * lane, y - h * 0.5, z),
        )
        treads.setMatrixAt(
          index++,
          matrix
            .makeScale(0.209, 0.005, 0.007)
            .setPosition(sign * lane, y + 0.002, z - w * 0.41),
        )
      }
    }
    treads.instanceMatrix.needsUpdate = true
  }
  update(0)
  // Reserve the first tread that will reach the comb after the approach.
  function ticket(up, approach) {
    const start =
      Math.ceil((belt + speed * approach - pitch / 2) / pitch) * pitch +
      pitch / 2
    return {
      start,
      up,
      entry: point(up, 0),
      exit: point(up, run),
      duration: (start - belt + run) / speed,
    }
  }
  // Project a walking direction onto the two comb plates. A positive
  // result selects the entrance, a negative one protects the exit lane.
  function plate(pos, v, up) {
    const sign = up ? 1 : -1
    const dx = pos.x - origin.x,
      dz = pos.z - origin.z
    const t = (dx * along.x + dz * along.z - (up ? 0 : run)) * sign
    const side = ((dx * across.x + dz * across.z) * sign) / width
    if (
      t < -0.235 ||
      t > 0.01 ||
      along.dot(v) * sign < 0.75 ||
      Math.abs(side) > 0.225
    )
      return 0
    if (side < -0.034) return -1
    if (side > 0.022 && (t > -0.156 || Math.abs(side - lane) < 0.036)) return 1
    return 0
  }
  function occupied(x, z, padding = 0, deck) {
    const dx = x - origin.x,
      dz = z - origin.z
    const s = dx * along.x + dz * along.z
    // A long flight can pass over an open passage on the lower floor.
    if (deck !== undefined && origin.y + height(s) - deck > 0.31) return false
    return (
      s > -0.052 - padding &&
      s < run + 0.052 + padding &&
      Math.abs(dx * across.x + dz * across.z) < (rail + 0.012) * width + padding
    )
  }
  return {
    group,
    cutHeight,
    width,
    riding,
    plate,
    occupied,
    point,
    update,
    ticket,
    treads,
    run,
    pitch,
    speed,
    get belt() {
      return belt
    },
  }
}
