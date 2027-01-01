// Check road worker output and the fallback when the worker fails.
import assert from 'node:assert/strict'
import { isMain, openProbePage, withBrowser } from './harness.js'

export async function run({ browser, url }) {
  const { page, errors } = await openProbePage(browser, url)
  try {
    // Compare every road attribute with the result when workers are unavailable.
    await page.evaluate(async () => {
      const { buildCampus } = await import('/src/build-campus.js')
      const NativeWorker = window.Worker
      const NativeChannel = window.MessageChannel
      function buffers(world, checkBounds = false) {
        const arrays = []
        world.group.traverse((object) => {
          const attrs = object.geometry?.attributes
          if (!attrs?.lampPool) return
          const sphere = object.geometry.boundingSphere?.clone()
          object.geometry.computeBoundingSphere()
          if (checkBounds && !object.geometry.boundingSphere.equals(sphere))
            throw Error('Road bounds differ from Three.js')
          for (const key of [
            'position',
            'color',
            'normal',
            'canopy',
            'lampPool',
          ])
            arrays.push(new Uint8Array(attrs[key].array.buffer))
        })
        return arrays
      }
      try {
        let received = false
        window.MessageChannel = class extends NativeChannel {
          constructor() {
            super()
            this.port1.addEventListener('message', ({ data }) => {
              if (Array.isArray(data)) received = true
            })
          }
        }
        const parallel = buffers(await buildCampus(undefined, false), true)
        if (!received) throw Error('No road data from worker')
        function compare(local) {
          if (parallel.length !== 20 || local.length !== 20)
            throw Error('Missing road attributes')
          parallel.forEach((bytes, index) => {
            const other = local[index]
            if (
              bytes.length !== other.length ||
              bytes.some((b, i) => b !== other[i])
            )
              throw Error('Road attribute differs at index ' + index)
          })
        }
        // Fail each transfer in turn. Keep all markings and guardrails.
        for (const failAt of [1, 2]) {
          let attempts = 0
          window.MessageChannel = class extends NativeChannel {
            constructor() {
              super()
              const send = this.port1.postMessage.bind(this.port1)
              this.port1.postMessage = (input) => {
                if (++attempts === failAt)
                  throw new DOMException(
                    'Test transfer failure',
                    'DataCloneError',
                  )
                send(input)
              }
            }
          }
          compare(buffers(await buildCampus(undefined, false)))
          if (attempts !== failAt) throw Error('Unexpected road transfer count')
        }
        window.MessageChannel = NativeChannel
        window.Worker = class {
          constructor() {
            setTimeout(() => this.onerror?.({ preventDefault() {} }), 0)
          }
          addEventListener() {}
          removeEventListener() {}
          postMessage() {}
          terminate() {}
        }
        const started = performance.now()
        compare(buffers(await buildCampus(undefined, false)))
        if (performance.now() - started > 2000)
          throw Error('Slow fallback after a worker error')
        window.Worker = NativeWorker
        window.Worker = undefined
        compare(buffers(await buildCampus(undefined, false)))
      } finally {
        window.Worker = NativeWorker
        window.MessageChannel = NativeChannel
      }
    })
    assert.deepEqual(errors, [])
    console.log('Road worker data and fallback checked')
  } finally {
    await page.close()
  }
}

if (isMain(import.meta.url)) await withBrowser(run)
