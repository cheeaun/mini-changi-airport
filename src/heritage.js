// The shop fronts on T4 L2 run from x 28.10 to 32.18 at z 168.31.
// The photos give estimates for the eight bays, colours and heights.
export function heritage(k) {
  const ivory = 0xfff1d8
  const timber = 0x51342c
  const bays = [
    [0xdcbeb3, 0xe6d1bd],
    [0xf4bb56, timber],
    [0xb6cfaf, 0x336645],
    [0x81d8bf, 0x218676],
    [0x93c8ed, 0x28659a],
    [0xf0a9ba, 0x813b51],
    [0xe8c28a, timber],
    [0x98bfd0, timber],
  ]
  const z = 168.31
  // Columns stand at shop boundaries. A shop can span several bays.
  for (const edge of [28.13, 29.13, 30.68, 31.14, 31.65, 32.15]) {
    k.box(ivory, edge, 0.21, z, 0.04, 0.42, 0.065)
    k.box(0xdcb984, edge, 0.045, z, 0.044, 0.09, 0.072)
    k.box(ivory, edge, 0.39, z, 0.058, 0.06, 0.078)
  }
  for (let i = 0; i < bays.length; i++) {
    const x = 28.355 + i * 0.51
    const [wall, trim] = bays[i]
    // The central screen shows two shophouses between performances.
    const screen = i === 4 || i === 5
    const depth = screen ? 0.008 : 0.033
    k.box(wall, x, 0.77, z - 0.145, 0.51, 0.7, 0.29)
    k.box(ivory, x, 1.12, z - 0.13, 0.51, 0.04, 0.36)
    k.box(timber, x, 1.148, z + 0.035, 0.51, 0.02, 0.035)
    for (const side of [-1, 1]) {
      const edge = x + side * 0.237
      k.box(ivory, edge, 0.76, z, 0.034, 0.68, depth * 2)
    }
    if ([1, 2, 6].includes(i)) {
      k.box(0x295044, x, 0.435, z + 0.04, 0.46, 0.027, 0.105)
      for (let j = -7; j <= 7; j++)
        k.box(0x568267, x + j * 0.03, 0.45, z + 0.04, 0.015, 0.013, 0.11)
    }
    for (const base of [0.46, 0.79]) {
      k.box(ivory, x, base, z, 0.505, 0.022, depth * 2.4)
      for (const offset of [-0.145, 0, 0.145]) {
        const u = x + offset
        const frame = i === 2 && base > 0.5 ? timber : trim
        const sill = offset ? 0.078 : 0.023
        const h = 0.24 - sill
        const y = base + sill + h / 2
        k.ball(ivory, u, base + 0.24, z, 0.142, 0.124, depth)
        k.ball(frame, u, base + 0.24, z + 0.006, 0.118, 0.096, depth)
        k.box(frame, u, y, z + 0.009, 0.119, h, 0.018)
        k.box(0xffda93, u, y - 0.012, z + 0.02, 0.094, h - 0.045, 0.008)
        k.box(frame, u, y, z + 0.025, 0.01, h, 0.009)
        if (offset) {
          k.box(ivory, u, base + 0.045, z + 0.01, 0.12, 0.048, 0.025)
          for (const dx of [-0.038, 0, 0.038])
            k.box(trim, u + dx, base + 0.045, z + 0.024, 0.018, 0.018, 0.008)
        }
        if (!screen)
          for (const side of [-1, 1])
            k.box(frame, u + side * 0.052, y, z + 0.03, 0.024, h, 0.065)
      }
    }
  }
}
