// Record clean vertical clips with Chrome's compositor recorder.
// Chrome writes AV1 MP4 files. Transcode the clips to H.264 for social upload.
// Run all shots: node scripts/record-video.js
// Assemble clips with audio: node scripts/record-video.js --assemble-only --audio=track.wav
// Assemble after recording: node scripts/record-video.js --assemble --audio=track.wav
// Run one shot: node scripts/record-video.js rain-vortex --seconds=5
// Preview stills: node scripts/record-video.js --stills
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { startRecording } from 'chrome-capture'
import { createServer } from 'vite'
import { launchOptions } from './browser.js'

const WIDTH = 1080
const HEIGHT = 1920
const FPS = 60
const outputDir = 'tmp/video'
const clipDir = `${outputDir}/clips`
const brand = {
  title: 'Mini Changi Airport',
  pitch: 'Explore Changi in 3D.',
  url: 'cheeaun.github.io/mini-changi-airport',
}
const postRoll = 0.12

// Camera values use model units. Ten units equal 100 m.
// Span is the vertical view height. Pitch is the camera elevation in radians.
// Overlay times are in seconds from the start of the clip.
const shots = {
  'rain-vortex': {
    floor: 'L1',
    time: '2026-12-22T20:00:30+08:00',
    duration: 3.2,
    easing: 'inOutSine',
    from: {
      x: -4.93,
      y: 2.32,
      z: -59.57,
      span: 15,
      yaw: 0.55,
      pitch: 0.28,
    },
    to: {
      x: -4.93,
      y: 2.32,
      z: -59.57,
      span: 26,
      yaw: 1.15,
      pitch: 0.52,
    },
    overlay: {},
  },
  'overview-morning': {
    floor: 'Roof',
    time: '2026-12-22T09:00:00+08:00',
    duration: 5.4,
    easing: 'inOutSine',
    from: { x: 4, y: 2, z: 20, span: 430, yaw: 0.12, pitch: 1.2 },
    to: { x: 4, y: 2, z: 10, span: 340, yaw: 0.62, pitch: 0.82 },
    overlay: {},
  },
  'kinetic-rain': {
    floor: 'L2',
    time: '2026-12-22T10:30:00+08:00',
    duration: 4.5,
    easing: 'inOutSine',
    from: {
      x: -7.5,
      y: 1.29,
      z: -73.9,
      span: 8.2,
      yaw: -0.05,
      pitch: 0.5,
      roll: -0.035,
    },
    to: {
      x: -2.3,
      y: 1.29,
      z: -73.9,
      span: 11.5,
      yaw: 0.45,
      pitch: 0.68,
      roll: 0.02,
    },
    overlay: {},
  },
  wonderfall: {
    floor: 'L2',
    time: '2026-12-22T14:30:00+08:00',
    duration: 4.7,
    easing: 'inOutSine',
    from: {
      x: 8.54,
      y: 1.65,
      z: -5.37,
      span: 6.4,
      yaw: -1.1,
      pitch: 0.4,
    },
    to: {
      x: 8.54,
      y: 1.75,
      z: -5.37,
      span: 13,
      yaw: -1.4,
      pitch: 0.78,
    },
    overlay: {},
  },
  'canopy-park': {
    floor: 'L5',
    time: '2026-12-22T16:30:00+08:00',
    duration: 4.6,
    easing: 'inOutSine',
    from: {
      x: 0.5,
      y: 3.1,
      z: -62,
      span: 26,
      yaw: 0.3,
      pitch: 1.05,
    },
    to: {
      x: 2.5,
      y: 3.1,
      z: -62,
      span: 15,
      yaw: 0.95,
      pitch: 0.62,
      roll: 0.025,
    },
    overlay: {},
  },
  'crystal-garden': {
    floor: 'L2',
    time: '2026-12-22T17:00:00+08:00',
    duration: 4.6,
    easing: 'inOutSine',
    from: {
      x: -28.06,
      y: 1.75,
      z: -5.43,
      span: 13,
      yaw: 0.05,
      pitch: 0.52,
      roll: 0.03,
    },
    to: {
      x: -28.06,
      y: 1.75,
      z: -5.43,
      span: 8.5,
      yaw: 0.6,
      pitch: 0.42,
      roll: -0.015,
    },
    overlay: {},
  },
  'jewel-l2-night': {
    floor: 'L2',
    time: '2026-12-22T20:00:30+08:00',
    duration: 6.55,
    easing: 'inOutSine',
    from: {
      x: -4.93,
      y: 2.32,
      z: -59.57,
      span: 24,
      yaw: 0.82,
      pitch: 0.35,
      roll: -0.025,
    },
    to: {
      x: -4.93,
      y: 2.32,
      z: -59.57,
      span: 15.5,
      yaw: 1.18,
      pitch: 0.52,
      roll: 0.02,
    },
    overlay: { endCard: { start: 2.85 } },
  },
}
const order = Object.keys(shots)
// Each transition blends the end of one clip into the start of the next.
// The overlap shortens the assembled timeline by its duration.
const transitions = [
  { type: 'fade', duration: 0.55 },
  { type: 'hblur', duration: 0.4 },
  { type: 'smoothleft', duration: 0.5 },
  { type: 'smoothup', duration: 0.6 },
  { type: 'circleopen', duration: 0.55 },
  { type: 'fade', duration: 0.95 },
]

// Vite keeps module names in dev mode. Append a camera hook to main.js so the
// recorder can set the view without adding a test API to the production app.
const captureHook = `
(() => {
  const keys = ['x', 'y', 'z', 'span', 'yaw', 'pitch', 'roll']
  let currentRoll = 0
  const easings = {
    linear: (t) => t,
    inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
    outCubic: (t) => 1 - (1 - t) ** 3,
    inOutCubic: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  }
  function setCamera(view) {
    target.set(view.x, view.y, view.z)
    yaw = view.yaw
    pitch = view.pitch
    currentRoll = view.roll || 0
    camera.up.set(Math.sin(currentRoll), Math.cos(currentRoll), 0)
    zoom = outdoorSpan() / view.span
    fade.finish()
    focus.copy(target)
    span = view.span
    viewYaw = view.yaw
    viewPitch = view.pitch
    lastView = ''
  }
  function state() {
    return {
      cut: world.cut,
      span,
      x: target.x,
      y: target.y,
      z: target.z,
      yaw,
      pitch,
      roll: currentRoll,
    }
  }
  async function setup({ floor, timestamp, view }) {
    simulation.setTimestamp(timestamp)
    simulation.setRate(1, false)
    lastMinute = -1
    showLabels(false)
    setCamera(view)
    if (world.cut !== floor) {
      const shown = await slice(floor)
      if (!shown) throw new Error('Floor did not load: ' + floor)
    }
    setCamera(view)
    return state()
  }
  function animate({ from, to, duration, easing = 'linear' }) {
    const ease = easings[easing]
    if (!ease) return Promise.reject(new Error('Unknown easing: ' + easing))
    const overlay = window.__videoOverlay
    return new Promise((resolve) => {
      const started = performance.now()
      const apply = (t, elapsed) => {
        const next = {}
        for (const key of keys) {
          const start = from[key] ?? 0
          const end = to[key] ?? 0
          next[key] = start + (end - start) * t
        }
        setCamera(next)
        overlay?.at(elapsed)
      }
      apply(0, 0)
      const tick = (now) => {
        const elapsed = Math.min(
          duration,
          Math.max(0, (now - started) / 1000),
        )
        apply(ease(elapsed / duration), elapsed)
        if (elapsed < duration) requestAnimationFrame(tick)
        else resolve(state())
      }
      requestAnimationFrame(tick)
    })
  }
  window.__videoCapture = { setup, animate, state, camera: setCamera }
})()
`

const overlayCss = `
  #videoOverlay {
    position: fixed;
    inset: 0;
    z-index: 50;
    pointer-events: none;
    font-family: Lato, Arial, sans-serif;
    color: #162435;
  }
  #videoOverlay .scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(4, 11, 25, 0.12),
      rgba(4, 11, 25, 0.5) 48%,
      rgba(4, 11, 25, 0.24)
    );
    opacity: 0;
    transition: opacity 0.45s ease;
  }
  #videoOverlay .scrim.show {
    opacity: 1;
  }
  #videoOverlay .end-card {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding-bottom: 170px;
    opacity: 0;
    transform: translateY(24px) scale(0.97);
    transition: opacity 0.45s ease, transform 0.55s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  #videoOverlay .end-card.show {
    opacity: 1;
    transform: none;
  }
  #videoOverlay .end-panel {
    width: 900px;
    padding: 54px 46px 50px;
    border-radius: 62px;
    background: rgba(255, 252, 244, 0.97);
    box-shadow: 0 30px 90px rgba(0, 0, 0, 0.45);
    text-align: center;
  }
  #videoOverlay .end-panel img {
    display: block;
    width: 124px;
    height: 124px;
    margin: 0 auto 22px;
    border-radius: 34px;
    box-shadow: 0 10px 24px rgba(16, 64, 98, 0.2);
  }
  #videoOverlay .end-title {
    font-size: 64px;
    line-height: 1.02;
    font-weight: 700;
    letter-spacing: -1.6px;
  }
  #videoOverlay .end-pitch {
    margin-top: 18px;
    color: #096ad6;
    font-size: 44px;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.4px;
  }
  #videoOverlay .end-rule {
    height: 2px;
    margin: 30px 40px 24px;
    background: rgba(22, 36, 53, 0.12);
  }
  #videoOverlay .end-url {
    color: #43566b;
    font-size: 36px;
    line-height: 1.15;
    font-weight: 700;
    letter-spacing: -0.2px;
  }
`

// Keep the app UI out of the frame. The recorder overlay stays visible.
const hideChrome = `
  body > :not(canvas#map):not(#videoOverlay) { display: none !important; }
  body::before, body::after { display: none !important; content: none !important; }
`

// Remove the 45 fps render cap. The recorder needs a frame for every rAF tick.
const throttle = 'now - before < 1000 / (idle ? 30 : 45) &&'
const viewKeys = ['x', 'y', 'z', 'span', 'yaw', 'pitch', 'roll']

function scaleOverlay(overlay, scale) {
  if (scale === 1 || !overlay.endCard) return overlay
  return {
    ...overlay,
    endCard: { ...overlay.endCard, start: overlay.endCard.start * scale },
  }
}

function mixView(from, to, t) {
  const view = {}
  for (const key of viewKeys) {
    const start = from[key] ?? 0
    const end = to[key] ?? 0
    view[key] = start + (end - start) * t
  }
  return view
}

async function prepareOverlay(page, overlay, iconUrl) {
  await page.evaluate(
    async ({ overlay, brand, iconUrl }) => {
      const root = document.createElement('div')
      root.id = 'videoOverlay'
      document.body.append(root)
      const endConfig = overlay.endCard
      let scrim, end
      if (endConfig) {
        scrim = document.createElement('div')
        scrim.className = 'scrim'
        end = document.createElement('div')
        end.className = 'end-card'
        const panel = document.createElement('div')
        panel.className = 'end-panel'
        const image = document.createElement('img')
        image.src = iconUrl
        image.alt = ''
        const title = document.createElement('div')
        title.className = 'end-title'
        title.textContent = brand.title
        const pitch = document.createElement('div')
        pitch.className = 'end-pitch'
        pitch.textContent = brand.pitch
        const rule = document.createElement('div')
        rule.className = 'end-rule'
        const url = document.createElement('div')
        url.className = 'end-url'
        url.textContent = brand.url
        panel.append(image, title, pitch, rule, url)
        end.append(panel)
        root.append(scrim, end)
        await image.decode().catch(() => {})
      }
      window.__videoOverlay = {
        at(elapsed) {
          if (!endConfig) return
          const showEnd = elapsed >= endConfig.start
          scrim.classList.toggle('show', showEnd)
          end.classList.toggle('show', showEnd)
        },
      }
      window.__videoOverlay.at(0)
    },
    { overlay, brand, iconUrl },
  )
}

function parseArgs(argv) {
  const options = new Map()
  let name = ''
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const [key, ...rest] = arg.slice(2).split('=')
      options.set(key, rest.length ? rest.join('=') : 'true')
    } else if (!name) name = arg
  }
  return { name, options }
}

function probeClip(file) {
  const result = spawnSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'frame=pts_time',
      '-of',
      'csv=p=0',
      file,
    ],
    { encoding: 'utf8' },
  )
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error('ffprobe failed for ' + file + ': ' + result.stderr.trim())
  const times = result.stdout.trim().split('\n').filter(Boolean).map(Number)
  let maxGap = 0
  for (let i = 1; i < times.length; i++)
    maxGap = Math.max(maxGap, times[i] - times[i - 1])
  return { frames: times.length, maxGap, last: times.at(-1) || 0 }
}

function verifyClip(file, seconds, name) {
  const info = probeClip(file)
  const needed = Math.round((seconds + 0.04) * FPS)
  if (info.frames < needed || info.maxGap > 0.03)
    throw Error(
      'Clip failed the frame check: ' +
        file +
        ' has ' +
        info.frames +
        ' frames and a ' +
        info.maxGap.toFixed(3) +
        ' s gap. Retake it with: node scripts/record-video.js ' +
        name,
    )
  return info
}

function assembleVideo(audio, out) {
  const clips = order.map((target, i) =>
    resolve(
      process.cwd(),
      `${clipDir}/${String(i + 1).padStart(2, '0')}-${target}.mp4`,
    ),
  )
  for (const [i, clip] of clips.entries()) {
    if (!existsSync(clip))
      throw Error('Missing clip: ' + clip + '. Record all shots first.')
    verifyClip(clip, shots[order[i]].duration, order[i])
  }
  if (audio && !existsSync(audio)) throw Error('Missing audio: ' + audio)
  const args = ['-y', '-v', 'error']
  for (const clip of clips) args.push('-i', clip)
  if (audio) args.push('-i', audio)
  if (transitions.length !== order.length - 1)
    throw Error('Add one transition for each pair of shots')
  const filters = []
  const frames = []
  for (const [i, target] of order.entries()) {
    const count = Math.round(shots[target].duration * FPS)
    frames.push(count)
    filters.push(
      `[${i}:v]fps=${FPS},trim=end_frame=${count},setpts=PTS-STARTPTS[v${i}]`,
    )
  }
  let previous = '[v0]'
  let timelineFrames = frames[0]
  for (let i = 1; i < order.length; i++) {
    const transition = transitions[i - 1]
    const overlap = Math.round(transition.duration * FPS)
    const offset = (timelineFrames - overlap) / FPS
    const label = i === order.length - 1 ? '[video]' : `[x${i}]`
    filters.push(
      `${previous}[v${i}]xfade=transition=${transition.type}:` +
        `duration=${transition.duration}:offset=${offset.toFixed(3)}${label}`,
    )
    previous = label
    timelineFrames += frames[i] - overlap
  }
  filters.push(
    `${previous}scale=in_color_matrix=bt709:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`,
  )
  args.push('-filter_complex', filters.join(';'), '-map', '[v]')
  if (audio)
    args.push(
      '-map',
      `${order.length}:a:0`,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-shortest',
    )
  else args.push('-an')
  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '18',
    '-maxrate',
    '12M',
    '-bufsize',
    '24M',
    '-profile:v',
    'high',
    '-level',
    '4.2',
    '-r',
    String(FPS),
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-movflags',
    '+faststart',
    out,
  )
  mkdirSync(dirname(out), { recursive: true })
  console.log(
    audio ? 'Assembling video with audio' : 'Assembling silent video',
    out,
  )
  const result = spawnSync('ffmpeg', args, { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error('ffmpeg failed with exit code ' + result.status)
  console.log('Assembled', out)
}

const { name, options } = parseArgs(process.argv.slice(2))
const assembleOnly = options.has('assemble-only')
const assemble = options.has('assemble') || assembleOnly
const all = options.has('all') || !name || assemble
if (name && !shots[name]) {
  throw Error('Unknown shot: ' + name + '. Choose: ' + order.join(', '))
}
if (name && (options.has('all') || assemble))
  throw Error('Use --all or --assemble without a shot name')
if (!assemble && options.has('audio'))
  throw Error('--audio needs --assemble or --assemble-only')
if (assemble && options.has('stills'))
  throw Error('--stills cannot be combined with --assemble')
if (
  all &&
  !assemble &&
  (options.has('seconds') || options.has('out') || options.has('easing'))
) {
  throw Error('--seconds, --out and --easing apply to one shot only')
}
const stills = options.has('stills')
const targets = name ? [name] : order
const stillDir = stills
  ? resolve(
      process.cwd(),
      options.get('stills') === 'true'
        ? `${outputDir}/stills`
        : options.get('stills'),
    )
  : ''
const audio = options.has('audio')
  ? resolve(process.cwd(), options.get('audio'))
  : ''
const finalOut = resolve(
  process.cwd(),
  options.get('out') ||
    `${outputDir}/changi-30s${audio ? '-music' : '-silent'}.mp4`,
)

if (assembleOnly) {
  assembleVideo(audio, finalOut)
} else {
  let server
  let browser
  try {
    server = await createServer({
      configFile: false,
      cacheDir: 'node_modules/.vite-video',
      server: { host: '127.0.0.1', port: 0, hmr: false },
      logLevel: 'error',
    })
    await server.listen()
    browser = await chromium.launch(launchOptions)
    if (stills) await mkdir(stillDir, { recursive: true })

    for (const [index, target] of targets.entries()) {
      const base = shots[target]
      const seconds =
        !all && options.has('seconds')
          ? Number(options.get('seconds'))
          : base.duration
      if (!Number.isFinite(seconds) || seconds <= 0)
        throw Error('Invalid --seconds value')
      const shot = {
        ...base,
        duration: seconds,
        overlay: scaleOverlay(base.overlay, seconds / base.duration),
        easing:
          !all && options.has('easing') ? options.get('easing') : base.easing,
      }
      const clipPath = resolve(
        process.cwd(),
        all
          ? `${clipDir}/${String(index + 1).padStart(2, '0')}-${target}.mp4`
          : options.get('out') || `${outputDir}/${target}-${seconds}s.mp4`,
      )
      const now = Date.parse(shot.time)

      const page = await browser.newPage({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      try {
        await page.route('**/src/main.js', async (route) => {
          const response = await route.fetch()
          const body = await response.text()
          if (!body.includes(throttle))
            throw Error('Render throttle marker is missing')
          await route.fulfill({
            response,
            body: body.replace(throttle, 'false &&') + '\n;\n' + captureHook,
          })
        })
        // Keep the capture deterministic. The map uses local geometry and time.
        await page.route(
          /r\.jina\.ai|cors\.cheap|api\.microlink\.io|ca-appsync\.lz\.changiairport\.com/,
          (route) =>
            route.fulfill({
              json: route.request().url().includes('ca-appsync')
                ? { data: { getFlights: { flights: [] } } }
                : { now, ac: [] },
            }),
        )

        await page.goto(server.resolvedUrls.local[0], {
          waitUntil: 'domcontentloaded',
        })
        await page.waitForFunction(
          () =>
            window.__videoCapture &&
            !document.documentElement.classList.contains('loading'),
        )
        await page.locator('.label').first().waitFor({ state: 'attached' })
        await page.addStyleTag({ content: hideChrome + overlayCss })
        const prepared = await page.evaluate(
          async ({ shot, now }) => {
            await document.fonts.ready
            return window.__videoCapture.setup({
              floor: shot.floor,
              timestamp: now,
              view: shot.from,
            })
          },
          { shot, now },
        )
        const iconUrl = new URL('/icon.png', server.resolvedUrls.local[0]).href
        await prepareOverlay(page, shot.overlay, iconUrl)
        // Wait for lighting, shadows, shaders and the first caption entrance.
        await page.waitForTimeout(2000)
        await page.evaluate(async () => {
          for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
        })

        if (stills) {
          for (const t of [0, 0.5, 1]) {
            const view = mixView(shot.from, shot.to, t)
            await page.evaluate(
              ({ next, elapsed }) => {
                window.__videoCapture.camera(next)
                window.__videoOverlay?.at(elapsed)
              },
              { next: view, elapsed: t * seconds },
            )
            await page.waitForTimeout(700)
            const file = join(stillDir, `${target}-${Math.round(t * 100)}.jpg`)
            await page.screenshot({ path: file, type: 'jpeg', quality: 88 })
            console.log('Still', file)
          }
          if (errors.length) throw Error(errors.join('\n'))
        } else {
          await mkdir(dirname(clipPath), { recursive: true })
          let recording, ended
          try {
            recording = await startRecording(page, {
              outputPath: clipPath,
              frameRate: FPS,
              maxWidth: WIDTH,
              maxHeight: HEIGHT,
              audio: false,
            })
            ended = await page.evaluate(
              ({ from, to, duration, easing }) =>
                window.__videoCapture.animate({ from, to, duration, easing }),
              shot,
            )
            // Let the final frames reach the compositor before the recorder stops.
            await page.waitForTimeout(postRoll * 1000)
            if (errors.length) throw Error(errors.join('\n'))
          } finally {
            await recording?.stop()
          }
          const check = verifyClip(clipPath, seconds, target)
          console.log(
            'Recorded',
            clipPath,
            'from',
            prepared.span,
            'to',
            ended.span,
            '(' +
              check.frames +
              ' frames, max gap ' +
              check.maxGap.toFixed(3) +
              ' s)',
          )
        }
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser?.close()
    await server?.close()
  }
  if (assemble) assembleVideo(audio, finalOut)
}
