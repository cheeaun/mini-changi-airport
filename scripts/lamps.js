// LTA Lamp Post, Singapore Open Data Licence. Pass the downloaded GeoJSON:
// https://data.gov.sg/datasets/d_ca109de3e83efdd9a10bc5f3dda70a98/view
import { readFileSync, writeFileSync } from 'node:fs'
import map from '../data/geography.json' with { type: 'json' }
const c = Math.cos(map.bearing),
  s = Math.sin(map.bearing)
const posts = []
for (const { geometry, properties } of JSON.parse(readFileSync(process.argv[2]))
  .features) {
  const [lon, lat] = geometry.coordinates
  const x = (lon - 103.988) * 11128,
    z = (1.355 - lat) * 11057.5
  const u = x * c + z * s,
    v = -x * s + z * c
  if (Math.abs(u) < 93 && v >= -302 && v < 294)
    posts.push([+u.toFixed(2), +v.toFixed(2), properties.UNIQUE_ID])
}
posts.sort((a, b) => a[2] - b[2])
writeFileSync(
  new URL('../data/lamps.json', import.meta.url),
  JSON.stringify(posts) + '\n',
)
