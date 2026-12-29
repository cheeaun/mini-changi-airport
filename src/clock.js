const sgtOffset = 8 * 3600000
export const singaporeMinutes = (timestamp) =>
  ((timestamp + sgtOffset) / 60000) % 1440
// The feed can reuse a report for 20 seconds. Use the response time
// only if the receiver timestamp confirms that the report is fresh.
export function feedClock(now = Date.now) {
  let offset = 0
  const read = () => now() + offset
  return {
    read,
    sync(report, responseDate) {
      const server = Date.parse(responseDate)
      const local = now()
      const reference = Number.isFinite(server) ? server : local + offset
      if (!Number.isFinite(report) || Math.abs(reference - report) > 45000)
        return false
      // HTTP dates have one-second precision. Ignore small differences.
      if (Math.abs(reference - local - offset) > 2000)
        offset = reference - local
      return true
    },
  }
}
export const feed = feedClock(() => Date.now())

// The map clock follows wall time even across suspended animation frames.
// Only Now restores live reports after playback.
export function mapClock(paused = false, now = Date.now, liveNow = now) {
  let epoch = now(),
    anchor = liveNow(),
    live = !paused,
    speed = 1
  const read = () =>
    live ? liveNow() : anchor + (paused ? 0 : (now() - epoch) * speed)
  return {
    get timestamp() {
      return read()
    },
    setHour(hour) {
      if (!Number.isInteger(hour) || hour < 0 || hour > 23)
        throw new RangeError('Singapore hour')
      const day = Math.floor((read() + sgtOffset) / 86400000)
      live = false
      epoch = now()
      anchor = day * 86400000 + hour * 3600000 - sgtOffset
    },
    setTimestamp(timestamp) {
      if (!Number.isSafeInteger(timestamp) || Math.abs(timestamp) > 8.64e15)
        throw new RangeError('Timestamp')
      live = false
      paused = true
      epoch = now()
      anchor = timestamp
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
      epoch = now()
      anchor = liveNow()
      speed = 1
      live = true
      paused = false
    },
  }
}
