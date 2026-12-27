const sgtOffset = 8 * 3600000
export const singaporeMinutes = (timestamp) =>
  ((timestamp + sgtOffset) / 60000) % 1440
// The map clock follows wall time even across suspended animation frames.
// Only Now restores live reports after playback.
export function mapClock(paused = false, now = Date.now) {
  let epoch = now(),
    anchor = epoch,
    live = !paused,
    speed = 1
  const read = () => anchor + (paused ? 0 : (now() - epoch) * speed)
  return {
    get timestamp() {
      return read()
    },
    setHour(hour) {
      if (!Number.isInteger(hour) || hour < 0 || hour > 23)
        throw new RangeError('Singapore hour')
      live = false
      const day = Math.floor((read() + sgtOffset) / 86400000)
      epoch = now()
      anchor = day * 86400000 + hour * 3600000 - sgtOffset
    },
    get minutes() {
      return singaporeMinutes(read())
    },
    get live() {
      return live
    },
    get paused() {
      return paused
    },
    get speed() {
      return speed
    },
    setRate(rate, stop = paused) {
      anchor = read()
      epoch = now()
      if (stop || rate !== 1) live = false
      paused = stop
      speed = rate
    },
    reset() {
      epoch = anchor = now()
      speed = 1
      live = true
      paused = false
    },
  }
}
