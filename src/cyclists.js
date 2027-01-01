import { Kit, T, V, pi, white, illuminateTraffic } from './kit.js'
import { connectorGrade, exhibits, path } from './connector.js'

// Keep left in both directions. Turn before the T2 dismount sign and
// before the coastal path leaves the model.
const stations = [0]
for (let i = 1; i < path.length; i++) {
  const [x, z] = path[i - 1]
  stations.push(stations.at(-1) + Math.hypot(path[i][0] - x, path[i][1] - z))
}
const offset = 0.044
const turn = pi * offset
const run = stations.at(-1) - 0.48
export const circuit = 2 * (run + turn)
const point = (s) => {
  const i = stations.findIndex((d) => d >= s)
  const [x, z] = path[i - 1]
  const f = (s - stations[i - 1]) / (stations[i] - stations[i - 1])
  return new T.Vector2(x + f * (path[i][0] - x), z + f * (path[i][1] - z))
}

export function bikePosition(distance) {
  const d = T.MathUtils.euclideanModulo(distance, circuit)
  const back = d >= run + turn
  const along = back ? d - run - turn : d
  const s = 0.24 + (back ? Math.max(run - along, 0) : Math.min(along, run))
  const a = point(s - 0.075),
    b = point(s + 0.075)
  const axis = b.clone().sub(a).normalize()
  if (back) axis.negate()
  const angle = Math.max(0, along - run) / offset
  const left = new T.Vector2(axis.y, -axis.x)
  return point(s)
    .lerp(a.lerp(b, 0.5), 0.5)
    .addScaledVector(left, offset * Math.cos(angle))
    .addScaledVector(axis, offset * Math.sin(angle))
}

const tyre = new T.TorusGeometry(0.033, 0.0035, 6, 18)
const navy = 0x24344c,
  metal = 0xb8c6d3
function rider(color, skin) {
  const bike = new Kit()
  const wheels = [-1, 1].map((side) => {
    const wheel = new Kit()
    wheel.put(tyre, navy, 0, 0, 0, 1, 1, 1, pi / 2)
    for (let i = 0; i < 5; i++) {
      const y = 0.026 * Math.cos((i * pi) / 5),
        z = 0.026 * Math.sin((i * pi) / 5)
      wheel.line(metal, [0, -y, -z], [0, y, z], 0.0016)
    }
    wheel.ball(white, 0, 0, 0, 0.011)
    const mesh = wheel.finish()
    mesh.position.set(0, 0.036, side * 0.054)
    bike.group.add(mesh)
    return mesh
  })
  const rear = [0, 0.036, -0.054],
    seat = [0, 0.091, -0.018],
    axle = [0, 0.035, 0],
    stem = [0, 0.089, 0.043]
  for (const [a, b] of [
    [rear, seat],
    [rear, axle],
    [axle, seat],
    [seat, stem],
    [axle, stem],
    [stem, [0, 0.036, 0.054]],
  ])
    bike.line(color, a, b, 0.005)
  bike.ball(navy, 0, 0.094, -0.018, 0.025, 0.009, 0.034)
  bike.line(metal, stem, [0, 0.11, 0.039], 0.005)
  bike.line(navy, [-0.025, 0.11, 0.039], [0.025, 0.11, 0.039], 0.005)
  bike.ball(navy, 0, 0.102, -0.017, 0.043, 0.032, 0.037)
  bike.ball(color, 0, 0.129, -0.002, 0.05, 0.066, 0.036, 0, 0, 0.55)
  bike.ball(skin, 0, 0.167, 0.018, 0.035, 0.038, 0.035)
  bike.ball(navy, 0, 0.169, 0.028, 0.038, 0.01, 0.022)
  bike.ball(white, 0, 0.182, 0.017, 0.043, 0.026, 0.051)
  bike.ball(color, 0, 0.187, 0.018, 0.016, 0.02, 0.048)
  const legs = [-1, 1].map((side) => {
    const shoulder = [side * 0.021, 0.146, 0.008],
      elbow = [side * 0.026, 0.12, 0.016]
    bike.line(color, shoulder, elbow, 0.014)
    bike.line(skin, elbow, [side * 0.023, 0.111, 0.04], 0.011)
    const thigh = new Kit(),
      shin = new Kit()
    thigh.ball(navy, 0, -0.024, 0, 0.02, 0.062, 0.021)
    shin.ball(white, 0, 0, 0.004, 0.013, 0.011, 0.024)
    shin.ball(skin, 0, 0.024, 0, 0.014, 0.054, 0.015)
    const upper = thigh.finish(),
      lower = shin.finish()
    upper.position.set(side * 0.012, 0.103, -0.018)
    bike.group.add(upper, lower)
    return (angle) => {
      const y = 0.035 + side * 0.016 * Math.cos(angle),
        z = side * 0.016 * Math.sin(angle)
      const drop = 0.103 - y,
        reach = z + 0.018
      const bend = Math.acos(Math.min(1, Math.hypot(drop, reach) / 0.096))
      const tilt = Math.atan2(reach, drop)
      upper.rotation.x = -tilt - bend
      lower.position.set(side * 0.012, y, z)
      lower.rotation.x = bend - tilt
    }
  })
  const model = bike.finish()
  illuminateTraffic(model)
  model.name = 'Cyclist'
  model.userData.exteriorDetail = true
  model.userData.noViewCull = true
  return {
    model,
    move(distance) {
      const p = bikePosition(distance)
      const dir = bikePosition(distance + 0.028).sub(
        bikePosition(distance - 0.028),
      )
      model.position.set(p.x, connectorGrade, p.y)
      model.rotation.y = Math.atan2(dir.x, dir.y)
      for (const wheel of wheels) wheel.rotation.x = distance / 0.036
      for (const pedal of legs) pedal(distance / 0.084)
    },
  }
}

export function cyclists(group, anim, random = Math.random) {
  const start = (z) => {
    const i = path.findIndex((p) => p[1] >= z)
    return (
      stations[i - 1] +
      ((stations[i] - stations[i - 1]) * (z - path[i - 1][1])) /
        (path[i][1] - path[i - 1][1])
    )
  }
  for (const [at, color, skin] of [
    [start(exhibits[0].z), 0x00a9ad, 0x9c593a],
    [2 * run + turn - start(exhibits[1].z), 0xffbd23, 0xe0a174],
  ]) {
    const bike = rider(color, skin)
    const phase = at + (random() - 0.5) * 2
    const speed = 0.32 + random() * 0.08
    const update = (t) => bike.move(phase + t * speed)
    update(0)
    group.add(bike.model)
    anim.push(update)
  }
}
