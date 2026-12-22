// WSSS AD 2.12–2.14. Distances are in tens of metres along the saved
// runway axis. The northern threshold of the west strip is displaced.
export const thresholdInset = (west) => (west ? 74 : 0)
const white = 0xfff8ec,
  red = 0xff2421,
  amber = 0xffb52f,
  green = 0x39ff87

export function runwayLights([[x, n], [u, s]]) {
  const length = Math.hypot(u - x, s - n),
    inset = thresholdInset(x < 0)
  const dx = (u - x) / length,
    dz = (s - n) / length
  const lamps = []
  // The two faces of a fitting can show different colours. First is
  // seen looking north (02), second looking south (20). Zero is unlit.
  function add(d, w, a, b, size) {
    lamps.push([x + dx * d + dz * w, 0.229, n + dz * d - dx * w, a, size, b])
  }
  function centre(remaining, i) {
    return remaining <= 30 ? red : remaining <= 90 && i % 2 === 0 ? red : white
  }
  // Use the west strip's 30/60 m pitch for both modelled runways.
  for (let i = 1; i * 3 < length - 1; i++) {
    const d = i * 3
    add(d, 0, centre(d, i), d < inset ? 0 : centre(length - d, i), 0.84)
    if (i % 2 === 0)
      for (const side of [-1, 1])
        add(
          d,
          side * 3.12,
          d <= 60 ? amber : white,
          d < inset ? red : length - d <= 60 ? amber : white,
          1.28,
        )
  }
  for (let j = -4; j <= 4; j++) {
    add(0, j * 0.62, red, inset ? 0 : green, 1.04)
    if (inset) add(inset, j * 0.62, 0, green, 1.04)
    add(length, j * 0.62, green, red, 1.04)
  }
  return lamps
}
