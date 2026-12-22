// Share one public-board browser across tabs per refresh. A failed refresh
// should neither evict a usable observation nor cache a failure for two minutes.
export const freshness = 180000
export function gateCache(load, now = Date.now, warn = console.warn) {
  let current,
    pending,
    next = 0
  return async function get() {
    if (!pending && now() >= next) {
      pending = Promise.resolve()
        .then(load)
        .then((data) => {
          if (
            !Array.isArray(data?.flights) ||
            !Number.isFinite(data.now) ||
            Math.abs(now() - data.now) >= freshness
          )
            throw Error('Invalid departure data')
          current = data
          next = data.now + 120000
        })
        .catch((error) => {
          warn(
            'Changi departures unavailable',
            String(error.message).slice(0, 140),
          )
          next = now() + 20000
        })
        .finally(() => {
          pending = null
        })
    }
    await pending
    return current && Math.abs(now() - current.now) < freshness ? current : null
  }
}
