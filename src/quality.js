// Pick start-up renderer settings for the primary input type.
// A coarse pointer usually means a phone or tablet GPU.
export function renderQuality({
  coarse = false,
  devicePixelRatio = 1,
} = {}) {
  // Keep 2x on phones. It is much sharper than 1.5x and still leaves
  // fill-rate headroom on a high-DPI screen.
  const ratioLimit = 2
  return {
    coarse,
    antialias: !coarse,
    pixelRatio: Math.min(Math.max(devicePixelRatio, 1), ratioLimit),
    shadowSize: coarse ? 1024 : 2048,
  }
}
