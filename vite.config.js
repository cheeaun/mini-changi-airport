import { packedPaths } from './scripts/pack-paths.js'
import { gateCache } from './src/gate-cache.js'
import { airspaceRelay } from './src/airspace-relay.js'

const board = gateCache(async () =>
  (await import('./src/departures.js')).departures(),
)
function install(server) {
  server.middlewares.use('/api/gates', async (req, res) => {
    if (req.method !== 'GET') {
      res.writeHead(405).end()
      return
    }
    const snapshot = await board()
    res.writeHead(snapshot ? 200 : 503, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(snapshot))
  })
  server.middlewares.use('/api/airspace', airspaceRelay())
}
export default {
  server: { port: 7878, strictPort: true },
  build: {
    license: { fileName: 'licenses.md' },
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
            { name: 'webgl', test: /\/three\/build\/three\.module\.js$/ },
            {
              name: 'outlines',
              test: /\/data\/(outlines|slabs)\.json$/,
            },
            { name: 'floors', test: /\/data\/floors\.json$/ },
            { name: 'floor-areas', test: /changi-floor-areas/ },
            {
              name: 'terrain',
              test: /\/data\/(geography|verges|details)\.json$/,
            },
            {
              name: 'model',
              test: /\/(data\/.*\.json|src\/unpack-paths\.js)$/,
            },
          ],
        },
      },
    },
  },
  plugins: [
    packedPaths(),
    {
      name: 'changi-airspace',
      configureServer: install,
      configurePreviewServer: install,
    },
  ],
}
