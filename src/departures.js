// Read the public board as a guest, in an isolated browser with no saved cookies.
// No private API key or login is needed. Retain only current gate information.
import { chromium } from 'playwright'

export async function departures() {
  const browser = await chromium
    .launch({ channel: 'chrome', headless: true })
    .catch(() => chromium.launch())
  try {
    const page = await browser.newPage()
    await page.route('**/*', (route) => {
      const req = route.request()
      if (!new URL(req.url()).hostname.endsWith('.changiairport.com'))
        return route.abort()
      if (['media', 'font', 'image'].includes(req.resourceType()))
        return route.abort()
      return route.continue()
    })
    const rows = []
    function batch(timeout = 18000) {
      return page
        .waitForResponse(
          (r) =>
            r.url().startsWith('https://ca-appsync.lz.changiairport.com/') &&
            r.request().method() === 'POST' &&
            r.ok() &&
            r.request().postData()?.includes('getFlights'),
          { timeout },
        )
        .then((r) => r.json())
        .then((j) => j.data.getFlights.flights)
    }
    const first = batch()
    const [flights] = await Promise.all([
      first,
      page.goto(
        'https://www.changiairport.com/en/fly/flight-information/departures.html',
        { waitUntil: 'domcontentloaded', timeout: 18000 },
      ),
    ])
    rows.push(...flights)
    const more = page
      .getByText(/show more flights|load more flights|show later flights/i)
      .first()
    if (await more.isVisible()) {
      const [extra] = await Promise.all([
        batch(5500),
        more.click({ timeout: 2500 }),
      ]).catch(() => [[]])
      rows.push(...extra)
    }
    const now = Date.now()
    return {
      now,
      flights: rows.flatMap((r) => {
        const gate = r.current_gate,
          status = r.flight_status
        if (
          !gate ||
          !r.flight_number ||
          !/^(boarding|now boarding|last call|gate closing)$/i.test(status)
        )
          return []
        const departure = Date.parse(
          (r.estimated_timestamp || r.display_timestamp || '').replace(
            ' ',
            'T',
          ) + ':00+08:00',
        )
        if (
          !Number.isFinite(departure) ||
          Math.abs(now - departure) > 90 * 60000
        )
          return []
        return [
          {
            gate,
            status,
            flight: r.flight_number,
            to: r.airport,
            type: r.aircraft_type,
            departure,
          },
        ]
      }),
    }
  } finally {
    await browser.close()
  }
}
