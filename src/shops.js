import { T, Kit, white, dark, pick, pi, cos, sin } from './kit.js'

// The map shows two lifts on opposite sides of this B1 passage.
export const orchisAisle = 4.68

// A single texture atlas and draw call for the whole floor's fascia lettering.
export function shopSigns(k, resources) {
  const positions = [],
    uv = [],
    labels = []
  function sign(title, color, x, y, z, yaw, width) {
    const w = width / 2,
      h = 0.054,
      index = labels.length
    labels.push([title, color])
    const a = cos(yaw),
      b = sin(yaw)
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(x + i * a * w, y + j * h, z - i * b * w)
      uv.push(
        ((index % 4) + (i + 1) * 0.49 + 0.01) / 4,
        Math.floor(index / 4) + 0.5 - j * 0.47,
      )
    }
  }
  function finish() {
    if (!labels.length) return
    const rows = Math.ceil(labels.length / 4)
    const atlas = document.createElement('canvas')
    atlas.width = 1024
    atlas.height = 48 * rows
    const ctx = atlas.getContext('2d')
    ctx.font = 'bold 26px Arial'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    labels.forEach(([title, color], i) => {
      let x = (i % 4) * 256,
        y = Math.floor(i / 4) * 48
      ctx.fillStyle = '#' + color.toString(16).padStart(6, '0')
      ctx.fillRect(x, y, 256, 48)
      ctx.fillStyle = '#fff8dc'
      ctx.fillText(
        title.split(/ \(| \/ /)[0].toUpperCase(),
        x + 128,
        y + 25,
        236,
      )
    })
    const tex = new T.CanvasTexture(atlas)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    const mat = new T.MeshBasicMaterial({ map: tex }),
      geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute(
      'uv',
      new T.Float32BufferAttribute(
        uv.map((v, i) => (i % 2 ? 1 - v / rows : v)),
        2,
      ),
    )
    resources.push(geo, mat, tex)
    k.group.add(new T.Mesh(geo, mat))
  }
  return { sign, finish }
}

const brands = [
  [/Bacha Coffee/i, 0xa33223, 0xc4813c],
  [/Starbucks/i, 0x006749, 0xb78450],
  [/TWG Tea/i, 0x362118, 0xe4a336],
  [/iStudio|Metapod|Apple/i, 0x31353a, 0xdcb884],
  [
    /Charles & Keith|Chanel|Dior|Prada|Gucci|Saint Laurent|BOSS|adidas/i,
    0x22212a,
    0xe4d5bc,
  ],
  [/Tiffany/i, 0x1caeac, 0xbaf2e7],
  [/Uniqlo|Lotte|Lego|Victoria.s Secret|Omega/i, 0xc52c3c, 0xf0cd9d],
  [/Guardian|Hermès|Irvins/i, 0xde6f1b, 0xeba74a],
  [/Lindt|Louis Vuitton|Bengawan Solo|Royce|Cocoa Trees/i, 0x62382b, 0xdab17c],
  [/7-Eleven|Changi Recommends/i, 0x117d69, 0xf2b55a],
]
export function boutique(k, s, area, title, inside, blocked, sign) {
  const { p, l, r, t, b, kind } = area
  const cafe = kind === 'food',
    bacha = /Bacha/i.test(title),
    tech = /iStudio|Metapod|Apple/i.test(title)
  const [, trim, wood] = brands.find(([pattern]) => pattern.test(title)) || [
    null,
    cafe
      ? pick([0x955837, 0x207774, 0xc85138, 0xb57123])
      : pick([0x24566e, 0x745988, 0x267d73, 0xa04455, 0x775441]),
    cafe ? 0xcd915e : 0xd5bd99,
  ]
  const floor = bacha ? 0xfff6e1 : cafe ? 0xe2bc8c : 0xe8e5dc
  s.covering(area, 0.008, 0.024, floor, trim)
  // Find a wall facing an unobstructed aisle on this side of immigration. Local +Z points outside.
  const edges = []
  const island = /Lotte|Shilla|Duty Free/i.test(title)
  for (let i = 0; i < p.length; i++) {
    let [x, z] = p[i],
      [u, v] = p[(i + 1) % p.length],
      w = Math.hypot(x - u, z - v)
    if (w < 0.012) continue
    const cx = (x + u) / 2,
      cz = (z + v) / 2
    let a = Math.atan2(z - v, u - x)
    if (inside(area, cx + sin(a) * 0.01, cz + cos(a) * 0.01)) a += pi
    // Centre the Orchis entrance on the passage between the B1 lifts.
    if (
      title === 'Orchis Cafeteria' &&
      Math.min(x, u) < orchisAisle &&
      Math.max(x, u) > orchisAisle &&
      cos(a) > 0.9
    ) {
      const centre = (orchisAisle - x) / (u - x)
      const half = 0.19 / w
      const cuts = [0, centre - half, centre + half, 1]
      for (let j = 1; j < cuts.length; j++) {
        const f = (cuts[j - 1] + cuts[j]) / 2
        scoreEdge(
          x + f * (u - x),
          z + f * (v - z),
          a,
          w * (cuts[j] - cuts[j - 1]),
          j === 2,
          true,
        )
      }
      continue
    }
    // Split a long frontage where it meets the partition. A duty-free
    // island may only open onto aisles on its own side.
    const count = Math.ceil(w / 0.04)
    let start = 0,
      allowed
    for (let j = 0; j <= count; j++) {
      const offset = w * ((j + 0.5) / count - 0.5)
      const next =
        j < count &&
        area.sameSide(
          cx + offset * cos(a) + 0.058 * sin(a),
          cz - offset * sin(a) + 0.058 * cos(a),
        )
      if (j && (j === count || next !== allowed)) {
        const mid = w * ((start + j) / 2 / count - 0.5)
        scoreEdge(
          cx + mid * cos(a),
          cz - mid * sin(a),
          a,
          (w * (j - start)) / count,
          allowed,
        )
        start = j
      }
      allowed = next
    }
  }
  function scoreEdge(cx, cz, a, w, allowed, preferred = false) {
    let open = 0
    for (const d of [0.1, 0.3, 0.55])
      if (!blocked(cx + sin(a) * d, cz + cos(a) * d)) open++
    const accessible =
      allowed &&
      w >= 0.37 &&
      [0.003, 0.015, 0.032, 0.06, 0.105, 0.15, 0.2, 0.265].every(
        (d) =>
          !blocked(cx + sin(a) * d, cz + cos(a) * d) &&
          inside(area, cx - sin(a) * d, cz - cos(a) * d) &&
          !blocked(cx - sin(a) * d, cz - cos(a) * d, true),
      )
    // An island unit can have public aisles on several sides. Sample the
    // whole frontage, including curved segments split into short chords.
    let exposed = 0
    for (const f of [-0.32, 0, 0.32]) {
      const u = cx + f * w * cos(a),
        v = cz - f * w * sin(a)
      if ([0.057, 0.14].every((d) => !blocked(u + d * sin(a), v + d * cos(a))))
        exposed++
    }
    edges.push({
      frontage: allowed && (island || accessible || exposed >= 2),
      x: cx,
      z: cz,
      a,
      w,
      accessible,
      score:
        (accessible ? 12 : 0) +
        (preferred && accessible ? 6 : 0) +
        (open + 0.2) * Math.min(w, 1.5),
    })
  }
  edges.sort((a, b) => b.score - a.score)
  const door = edges[0]

  const fixtures = []
  const lateral = (x, z) =>
    (x - door.x) * cos(door.a) - (z - door.z) * sin(door.a)
  if (!door) return
  area.frontages = edges.filter((e) => e.frontage)
  // Give freestanding cafes a short backed seating bay opposite the till.
  // Keep the corners, the main entrance and both side aisles open.
  const back =
    cafe &&
    !island &&
    edges.every((e) => e.frontage) &&
    edges.find(
      (e) =>
        e.w > 0.68 &&
        cos(e.a - door.a) < -0.65 &&
        Math.hypot(e.x - door.x, e.z - door.z) > 0.46 &&
        [-0.36, 0, 0.36].every((u) =>
          inside(
            area,
            e.x + u * cos(e.a) - 0.05 * sin(e.a),
            e.z - u * sin(e.a) - 0.05 * cos(e.a),
          ),
        ),
    )
  const screen = back && Math.min(1.33, back.w * 0.68)
  if (door.accessible && door.frontage) {
    // Keep a clear aisle from the coloured threshold to the back wall.
    area.door = door
    area.title = title
    area.walkable = (x, z) => {
      if (!area.sameSide(x, z)) return false
      const depth = -(x - door.x) * sin(door.a) - (z - door.z) * cos(door.a)
      if (depth >= 0 && depth <= 0.238 && Math.abs(lateral(x, z)) < 0.073)
        return true
      if (
        fixtures.some(
          ([u, v, w, d]) => Math.abs(x - u) < w && Math.abs(z - v) < d,
        )
      )
        return false
      for (const edge of edges) {
        const u = x - edge.x,
          v = z - edge.z
        const across = Math.abs(u * cos(edge.a) - v * sin(edge.a))
        const depth = Math.abs(u * sin(edge.a) + v * cos(edge.a))
        if (edge === back && across < screen / 2 + 0.025 && depth < 0.066)
          return false
        if (edge.frontage) continue
        if (
          across < edge.w / 2 + 0.012 &&
          depth < (edge === door ? 0.047 : 0.087)
        )
          return false
      }
      return true
    }
  }
  for (let [i, { x, z, a, w }] of edges.entries()) {
    const frame = new Kit()
    if (edges[i].frontage) {
      frame.box(
        i === 0 ? 0xffd794 : wood,
        0,
        0.035,
        0,
        w,
        0.008,
        i === 0 ? 0.076 : 0.023,
      )
      if (edges[i] === back) {
        frame.box(wood, 0, 0.141, -0.026, screen, 0.218, 0.052)
        frame.box(trim, 0, 0.25, -0.026, screen, 0.026, 0.064)
        for (let u = -screen / 2 + 0.044; u < screen / 2; u += 0.087)
          frame.box(trim, u, 0.155, -0.056, 0.017, 0.158, 0.015)
      }
      if (i === 0) {
        const width = Math.min(0.99, w * 0.89)
        const signY = area.heritage ? 0.343 : 0.417
        // The sign is capped for legibility. Span the full shopfront with
        // a continuous lintel so both posts support even a short nameplate.
        frame.box(trim, 0, 0.403, -0.011, w, 0.041, 0.035)
        for (const side of [-1, 1]) {
          frame.box(trim, side * (w / 2 - 0.012), 0.216, 0, 0.024, 0.363, 0.03)
          sign(
            title,
            trim,
            x + side * 0.022 * sin(a),
            signY,
            z + side * 0.022 * cos(a),
            side > 0 ? a : a + pi,
            width,
          )
        }
        frame.box(trim, 0, signY, 0, width, 0.115, 0.04)
        frame.box(0xffdf99, 0, signY - 0.064, 0, width, 0.013, 0.04)
      }
    } else {
      frame.box(wood, 0, 0.18, -0.018, w, 0.31, 0.035)
      frame.box(trim, 0, 0.352, -0.018, w, 0.038, 0.052)
      if (w > 0.28 && i < 6) {
        // Shelves, coloured tea tins, handbags and illuminated display bays.
        let count = Math.min(9, Math.floor(w / 0.124))
        for (let j = 0; j < 2; j++) {
          let y = 0.081 + j * 0.13
          frame.box(0xffe6bf, 0, y, -0.074, w * 0.91, 0.026, 0.1)
          for (let n = 0; n < count; n++) {
            const u = ((n + 0.5) / count - 0.5) * w * 0.87
            const shade = tech
              ? dark
              : pick([0xeb8141, trim, 0x559ca3, 0xf5c66b, white, 0x864e3a])
            frame.box(shade, u, y + 0.054, -0.079, 0.072, 0.077, 0.056)
            if (bacha || /TWG/.test(title))
              frame.box(0xf4cd75, u, y + 0.096, -0.079, 0.076, 0.012, 0.057)
          }
        }
      }
    }
    k.merge(frame, x, 0, z, a)
  }
  if (bacha)
    for (let x = l + 0.052; x < r; x += 0.101)
      for (let z = t + 0.052; z < b; z += 0.101) {
        if (
          inside(area, x, z) &&
          (Math.round((x - l) / 0.101) + Math.round((z - t) / 0.101)) % 2
        )
          k.box(0x3f3531, x, 0.037, z, 0.101, 0.009, 0.101)
      }
  const pitch = cafe ? 0.47 : 0.51
  let furnishings = 0
  for (let x = l + Math.min(0.36, (r - l) / 2); x < r - 0.18; x += pitch)
    for (let z = t + Math.min(0.36, (b - t) / 2); z < b - 0.18; z += pitch) {
      if (
        furnishings > 24 ||
        ![-0.15, 0.15].every(
          (d) => inside(area, x + d, z - 0.13) && inside(area, x + d, z + 0.13),
        )
      )
        continue
      if (
        area.door &&
        Math.abs(lateral(x, z)) < (cafe ? 0.36 : 0.238) &&
        Math.hypot(x - door.x, z - door.z) < 0.79
      )
        continue
      // Leave a cross aisle from the lift entrance to the open dining area.
      if (title === 'Orchis Cafeteria' && Math.abs(z - door.z + 0.74) < 0.25)
        continue
      fixtures.push([x, z, cafe ? 0.245 : 0.139, cafe ? 0.147 : 0.17])
      furnishings++
      if (cafe) {
        k.cyl(dark, x, 0.084, z, 0.05, 0.13)
        k.cyl(white, x, 0.161, z, 0.234, 0.028)
        for (let side of [-1, 1]) {
          k.box(trim, x + 0.175 * side, 0.095, z, 0.098, 0.119, 0.14)
          k.box(wood, x + 0.215 * side, 0.155, z, 0.024, 0.142, 0.14)
        }
        k.cyl(trim, x, 0.2, z, 0.041, 0.055)
      } else {
        k.box(wood, x, 0.105, z, 0.19, 0.15, 0.29)
        k.box(tech ? wood : white, x, 0.18, z, 0.21, 0.022, 0.31)
        if (island) {
          for (const j of [-1, 0, 1])
            for (const side of [-1, 1]) {
              const c = pick([0x31736b, 0x923e35, 0xb87231, 0x744029])
              k.cyl(c, x + side * 0.046, 0.238, z + j * 0.087, 0.054, 0.093)
              k.cyl(
                0xffcf75,
                x + side * 0.046,
                0.293,
                z + j * 0.087,
                0.027,
                0.022,
              )
            }
        } else
          for (let i = -1; i <= 1; i++)
            k.box(
              tech ? dark : pick([wood, trim, 0xe5ad62]),
              x,
              0.21,
              z + i * 0.09,
              0.094,
              tech ? 0.017 : 0.06,
              0.065,
            )
      }
    }
}
