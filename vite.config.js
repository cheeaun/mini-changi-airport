import { packedPaths } from './scripts/pack-paths.js'

export default {
  base: './',
  server: { host: '0.0.0.0', port: 7878, strictPort: true },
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
  plugins: [packedPaths()],
}
