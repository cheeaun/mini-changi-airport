import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const source = 'https://www.changiairport.com/en/at-changi/map.html'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
async function fetchMap() {
  const page = await browser.newPage()
  const prefix =
    'https://atoms-tiles-gateway.changiairport.com/changipublic/1/geojson'
  const [metadata, sample] = await Promise.all([
    page.waitForResponse((r) => r.url().startsWith(prefix + '?')),
    page.waitForResponse(
      (r) => r.url().startsWith(prefix + '/tiles/') && r.ok(),
    ),
    page.goto(source, { waitUntil: 'domcontentloaded' }),
  ])
  const { bounds, scheme, tilestats } = await metadata.json()
  assert.equal(scheme, 'xyz')
  const url = new URL(sample.url())
  const version = url.searchParams.get('version')
  assert(/^\d+\.\d+\.\d+$/.test(version))
  const folder = 'scripts/map/' + version
  console.log(folder)
  const zoom = 14
  const x = (lon) => Math.floor(((lon + 180) / 360) * 2 ** zoom)
  const y = (lat) =>
    Math.floor(
      (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) *
        2 ** (zoom - 1),
    )
  const [west, south, east, north] = bounds
  const tiles = {}
  const files = {}
  assert((x(east) - x(west) + 1) * (y(south) - y(north) + 1) <= 20)
  for (let i = x(west); i <= x(east); i++)
    for (let j = y(north); j <= y(south); j++) {
      const name = [zoom, i, j].join('-') + '.pbf'
      url.pathname =
        '/changipublic/1/geojson/tiles/' + [zoom, i, j].join('/') + '.pbf'
      // Keep the page's short-lived tile URL in memory only.
      const r = await page.request
        .get(url.href, {
          headers: { referer: source, origin: new URL(source).origin },
        })
        .catch(() => null)
      assert(r?.ok(), name + ' failed ' + r?.status())
      files[name] = await r.body()
      tiles[name] = createHash('sha256').update(files[name]).digest('hex')
      console.log(name, files[name].length)
    }
  const manifest = {
    source,
    version,
    bounds,
    zoom,
    features: tilestats.layers[0].count,
    tiles,
  }
  // Never overwrite a previous capture, even when fetching the same release.
  try {
    await mkdir(folder)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    assert.deepEqual(
      JSON.parse(await readFile(folder + '/manifest.json', 'utf8')),
      manifest,
      'Source changed under an existing version',
    )
    for (const [name, data] of Object.entries(files))
      assert(
        data.equals(await readFile(folder + '/' + name)),
        'Local tile differs: ' + name,
      )
    console.log('Identical snapshot already saved')
    return
  }
  for (const [name, data] of Object.entries(files))
    await writeFile(folder + '/' + name, data)
  await writeFile(
    folder + '/manifest.json',
    JSON.stringify(manifest, null, 2) + '\n',
  )
}
try {
  await fetchMap()
} finally {
  await browser.close()
}
