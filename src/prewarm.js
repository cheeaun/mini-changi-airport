import { swatch } from './carpet.js'
import { stone } from './stone.js'

// The first floor asks for these textures while it builds. Make them during
// idle time so a later floor change does less work on the critical path.
const jobs = [
  () => swatch(0),
  () => swatch(1),
  () => swatch(2),
  () => swatch(3),
  () => swatch(4),
  () => stone('t1.l2', 0),
  () => stone('t2.l2', 1),
  () => stone('t3.l2', 2),
  () => stone('t4.l2', 3),
  () => stone('jewel.l2', 4),
  () => stone('t4.l1', 3),
]

export function prewarmFloorTextures() {
  const tasks = [...jobs]
  const schedule =
    typeof requestIdleCallback === 'function'
      ? (run) => requestIdleCallback(run, { timeout: 2500 })
      : (run) => setTimeout(run, 250)
  function run() {
    tasks.shift()?.()
    if (tasks.length) schedule(run)
  }
  schedule(run)
}
