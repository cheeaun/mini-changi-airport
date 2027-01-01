// Offline checks that do not need Chrome. The order starts with the slower checks.
export const nodeTests = [
  { id: 'model', file: 'tests/test.js' },
  { id: 'geometry', file: 'tests/geometry.test.js' },
  { id: 'floor-layers', file: 'tests/floor-layers.test.js' },
  { id: 'routes', file: 'tests/routes.test.js' },
  { id: 'stack', file: 'tests/stack.test.js' },
  { id: 'skytrain', file: 'tests/skytrain.test.js' },
  { id: 'people', file: 'tests/people.test.js' },
  { id: 'aircraft', file: 'tests/aircraft.test.js' },
  { id: 'access', file: 'tests/access.test.js' },
  { id: 'night', file: 'tests/night.test.js' },
  { id: 'feed', file: 'tests/feed.test.js', test: true },
  { id: 'culling', file: 'tests/culling.test.js' },
]

// Chrome checks share one Vite server and one browser in tests/browser-runner.js.
export const browserTests = [
  { id: 'ui', file: 'tests/ui.test.js' },
  { id: 'campus-worker', file: 'tests/campus-worker.test.js' },
  { id: 'contact', file: 'tests/contact.test.js' },
  { id: 'materials', file: 'tests/materials.test.js' },
  { id: 'night-render', file: 'tests/night-render.test.js' },
  { id: 'escalator-pan', file: 'tests/escalator-pan.test.js' },
]

export const allTests = [...nodeTests, ...browserTests]
