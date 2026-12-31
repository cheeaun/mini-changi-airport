// Pick start-up renderer settings for the primary input type.
// A coarse pointer usually means a phone or tablet GPU.
export function renderQuality({
  coarse = false,
  devicePixelRatio = 1,
} = {}) {
  const ratioLimit = coarse ? 1.5 : 2
  return {
    coarse,
    antialias: !coarse,
    pixelRatio: Math.min(Math.max(devicePixelRatio, 1), ratioLimit),
    shadowSize: coarse ? 1024 : 2048,
  }
}
