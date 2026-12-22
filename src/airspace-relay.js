// Share one fixed-area request across tabs. Only send fields the model uses.
const endpoint = 'https://api.adsb.lol/v2/lat/1.355/lon/103.99/dist/3'

function position({
  hex,
  flight,
  t,
  lat,
  lon,
  alt_baro,
  track,
  gs,
  baro_rate,
  seen_pos,
}) {
  return { hex, flight, t, lat, lon, alt_baro, track, gs, baro_rate, seen_pos }
}

export function airspaceRelay(load = fetch, clock = Date.now) {
  let next = 0,
    request
  async function snapshot() {
    try {
      const result = await load(endpoint, { signal: AbortSignal.timeout(9500) })
      if (!result.ok) {
        const retry = result.headers.get('retry-after')
        const wait = Number(retry) || (Date.parse(retry) - clock()) / 1000
        next = clock() + Math.max(60, wait || 0) * 1000
        return { status: result.status }
      }
      const { now, ac } = await result.json()
      if (!Number.isFinite(now) || !Array.isArray(ac))
        throw Error('Invalid snapshot')
      return {
        status: 200,
        now,
        ac: ac
          .filter(
            (p) =>
              typeof p?.hex === 'string' &&
              p.hex &&
              Number.isFinite(p.lat) &&
              Number.isFinite(p.lon) &&
              (p.flight == null || typeof p.flight === 'string'),
          )
          .map(position),
      }
    } catch {
      next = clock() + 60000
      return { status: 503 }
    }
  }

  return async (req, res) => {
    if (req.method !== 'GET') {
      res.writeHead(405).end()
      return
    }
    if (!request || clock() >= next) {
      next = clock() + 20000
      request = snapshot()
    }
    const result = await request
    res.writeHead(result.status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Retry-After': Math.max(1, Math.ceil((next - clock()) / 1000)),
    })
    res.end(JSON.stringify(result))
  }
}
