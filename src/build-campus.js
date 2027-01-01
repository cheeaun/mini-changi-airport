import PavementWorker from './pavement-worker.js?worker&inline'
import { roadSpans, setBakeLampMaps } from './roads.js'
import { campus } from './campus.js'

// The worker can run out of memory or fail to load. Fall back on the
// main thread at once. A timeout only covers a worker that hangs.
const deckTimeout = 4000

export async function buildCampus(prepareShaders, bakeLamps = true) {
  setBakeLampMaps(bakeLamps)
  let worker, channel
  try {
    channel = new MessageChannel()
  } catch {
    return campus()
  }
  try {
    worker = new PavementWorker()
  } catch {
    channel.port1.close()
    channel.port2.close()
    return campus()
  }
  const { port1: port, port2: peer } = channel
  let failed = false,
    pending,
    release,
    sent = false
  function fail() {
    if (failed) return
    failed = true
    release?.()
  }
  function post(message) {
    try {
      port.postMessage(message)
      return true
    } catch {
      fail()
      return false
    }
  }
  try {
    worker.onerror = (event) => {
      event.preventDefault()
      fail()
    }
    worker.onmessageerror = fail
    port.onmessageerror = fail
    // Send the spans first. The worker queues work while it starts.
    try {
      const spans = roadSpans()
      worker.postMessage({ port: peer, spans }, [peer, spans.buffer])
      sent = true
    } catch {
      fail()
    }
    const world = campus(
      undefined,
      {
        // Keep both messages on the main thread for the fallback.
        edges(input) {
          if (!failed) post(input)
        },
        decks(input, apply) {
          if (failed) return apply()
          let done = false
          pending = new Promise((resolve) => {
            const timer = setTimeout(resolve, deckTimeout)
            release = () => {
              clearTimeout(timer)
              if (pending) port.onmessage = null
              resolve()
            }
            port.onmessage = (event) => {
              clearTimeout(timer)
              port.onmessage = null
              resolve(event.data)
            }
            if (!post(input)) release()
          }).then((result) => {
            if (done) return
            done = true
            release = undefined
            apply(result)
          })
        },
      },
      prepareShaders,
    )
    // Start the remaining links before waiting for the worker. The
    // pavement uses a placeholder normal until the worker result arrives.
    prepareShaders?.(world.group)
    if (prepareShaders) world.group.userData.shadersPrepared = true
    await pending
    return world
  } finally {
    port.close()
    if (!sent) peer.close()
    worker.terminate()
  }
}
