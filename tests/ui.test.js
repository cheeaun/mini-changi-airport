// Browser UI checks for loading, controls, search, share links and level fades.
import assert from 'node:assert/strict'
import { mapHash, readHash } from '../src/map-hash.js'
import { isMain, watchErrors, withBrowser } from './harness.js'

export async function run({ browser, url }) {
  const page = await browser.newPage()
  const errors = watchErrors(page)
  // Pause the animation clock during DOM checks so idle frames skip drawing.
  const setPaused = (paused) =>
    page.evaluate((value) => window.setClockPaused(value), paused)
  try {
    // Use the real UI with network feeds disabled. The guide must fit a
    // phone, support keyboard disclosure and leave the lift dialog closed.
    await page.route('**/r.jina.ai/**', (route) =>
      route.fulfill({ json: { now: Date.now(), ac: [] } }),
    )
    await page.route('**/ca-appsync.lz.changiairport.com/**', (route) =>
      route.fulfill({
        json: {
          data: {
            getFlights: {
              flights: [
                {
                  current_gate: 'A20',
                  flight_status: 'Boarding',
                  flight_number: 'SQ100',
                  airport: 'Test',
                  aircraft_type: null,
                  display_timestamp: new Date(Date.now() + 8 * 3600000)
                    .toISOString()
                    .slice(0, 16)
                    .replace('T', ' '),
                },
              ],
            },
          },
        },
      }),
    )
    let startup
    await page.route('**/src/main.js', async (route) => {
      await page.waitForSelector('body', { state: 'attached' })
      await page.waitForSelector('header', { state: 'attached' })
      startup = await page.evaluate(() => {
        const loading = document.querySelector('#loading'),
          style = getComputedStyle(loading)
        return {
          background: getComputedStyle(document.body).backgroundColor,
          header: getComputedStyle(document.querySelector('header')).visibility,
          loading: style.display,
          loadingVisibility: style.visibility,
          loadingText: loading.textContent.trim(),
        }
      })
      const response = await route.fetch()
      const body = await response.text()
      await route.fulfill({
        response,
        body:
          body +
          '\nwindow.cameraAngles = () => [pitch, yaw]; window.mapView = () => [span, ...focus]; window.mapTarget = () => [...target]; window.mapZoom = () => zoom; window.mapLabels = () => labels; window.setClockPaused = (paused) => simulation.setRate(paused ? simulation.speed : 1, paused)' +
          `
window.lightState = () => [
  sun.shadow.autoUpdate,
  world.field.group.getObjectByName('Runway lighting').material.visible,
]
window.modelUpdates = 0
const updateModel = world.update
world.update = (...args) => {
  window.modelUpdates++
  return updateModel.apply(world, args)
}
window.panPins = (dx) => {
          const shifted = camera.clone()
          shifted.projectionMatrix.elements[12] += 2 * dx / innerWidth
          indoor.draw(shifted, 'pan' + dx, yaw, pitch, focus, span, true, false, false)
          return [...document.querySelectorAll('.pin:not([hidden])')].map(b => [
            b.title, b.getBoundingClientRect().x,
          ])
        }`,
      })
    })
    await page.goto(url, {
      waitUntil: 'domcontentloaded',
    })
    await page.waitForSelector('.label')
    assert.equal(
      await page.locator('.bag svg').count(),
      0,
      'Bag placeholders must stay empty',
    )
    assert(
      await page
        .locator('i[data-icon]')
        .evaluateAll((nodes) =>
          nodes.every((node) =>
            node.querySelector('svg path')?.getAttribute('d'),
          ),
        ),
      'Icon placeholders must have SVG paths',
    )
    assert.equal(startup.background, 'rgb(82, 99, 118)')
    assert.equal(startup.header, 'hidden')
    assert.notEqual(startup.loading, 'none')
    assert.equal(startup.loadingVisibility, 'visible')
    assert.match(startup.loadingText, /Loading/)
    await page.waitForSelector('html:not(.loading)')
    await page.waitForFunction(() => {
      const loading = getComputedStyle(document.querySelector('#loading'))
      const fade = getComputedStyle(document.body, '::after')
      return (
        loading.display === 'none' &&
        loading.visibility === 'hidden' &&
        loading.opacity === '0' &&
        fade.visibility === 'hidden' &&
        fade.opacity === '0'
      )
    })
    const loadedTheme = await page.evaluate(() => ({
      loading: getComputedStyle(document.querySelector('#loading')).display,
      loadingVisibility: getComputedStyle(document.querySelector('#loading'))
        .visibility,
      loadingOpacity: getComputedStyle(document.querySelector('#loading'))
        .opacity,
      fadeOpacity: getComputedStyle(document.body, '::after').opacity,
      mapAnimation: getComputedStyle(document.querySelector('#map'))
        .animationName,
      theme: document.querySelector('meta[name="theme-color"]')?.content,
      body: getComputedStyle(document.body).backgroundColor,
      html: getComputedStyle(document.documentElement).backgroundColor,
    }))
    assert.equal(loadedTheme.loading, 'none')
    assert.equal(loadedTheme.loadingVisibility, 'hidden')
    assert.equal(loadedTheme.loadingOpacity, '0')
    assert.equal(loadedTheme.fadeOpacity, '0')
    assert.equal(loadedTheme.mapAnimation, 'page-zoom')
    assert.match(loadedTheme.theme, /^#[0-9a-f]{6}$/i)
    assert.notEqual(loadedTheme.body, 'rgba(0, 0, 0, 0)')
    assert.notEqual(loadedTheme.html, 'rgba(0, 0, 0, 0)')
    await setPaused(true)
    const contrast = await page.evaluate(() => {
      const wasDark = document.body.classList.contains('dark')
      document.body.classList.add('dark')
      for (const animation of document.body.getAnimations({ subtree: true }))
        if (animation instanceof CSSTransition) animation.finish()
      const ctx = document
        .createElement('canvas')
        .getContext('2d', { willReadFrequently: true })
      const luminance = (color) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 1, 1)
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
        if (a < 230) throw Error('Missing panel behind text')
        const linear = (v) =>
          v < 11 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4
        return (
          0.05 + 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
        )
      }
      const ratios = {}
      for (const [text, panel] of [
        ['#time', 'footer'],
        ['#time b', 'footer'],
        ['#flight', 'footer'],
        ['#query', '#find'],
        ['#levels .active'],
        ['#person'],
      ]) {
        const e = document.querySelector(text)
        const fg = luminance(getComputedStyle(e).color)
        const bg = luminance(
          getComputedStyle(panel ? document.querySelector(panel) : e)
            .backgroundColor,
        )
        ratios[text] = Math.max(fg / bg, bg / fg)
      }
      for (const label of document.querySelectorAll('.label')) {
        const style = getComputedStyle(label)
        ratios[label.textContent] =
          luminance(style.color) / luminance(style.backgroundColor)
      }
      const gatePin = document.createElement('button')
      gatePin.className = 'pin'
      gatePin.dataset.kind = 'gate'
      gatePin.textContent = 'A1'
      document.body.append(gatePin)
      const gateStyle = getComputedStyle(gatePin)
      ratios['gate pin'] = Math.max(
        luminance(gateStyle.color) / luminance(gateStyle.backgroundColor),
        luminance(gateStyle.backgroundColor) / luminance(gateStyle.color),
      )
      gatePin.remove()
      document.body.classList.toggle('dark', wasDark)
      return ratios
    })
    for (const [name, ratio] of Object.entries(contrast))
      assert(ratio >= 4.5, name + ' night contrast ' + ratio)
    const themes = await page.evaluate(() => {
      const gatePin = document.createElement('button')
      gatePin.className = 'pin'
      gatePin.dataset.kind = 'gate'
      gatePin.textContent = 'A1'
      document.body.append(gatePin)
      const wasDark = document.body.classList.contains('dark')
      document.body.classList.remove('dark')
      const read = () => {
        const style = getComputedStyle(gatePin)
        return [style.color, style.backgroundColor]
      }
      const day = read()
      document.body.classList.add('dark')
      const night = read()
      document.body.classList.toggle('dark', wasDark)
      gatePin.remove()
      return { day, night }
    })
    for (const index of [0, 1])
      assert.notEqual(themes.day[index], themes.night[index])
    await page.evaluate(async () => {
      const canvas = document.querySelector('body > canvas')
      const startTouch = new Event('touchstart', { cancelable: true })
      if (
        canvas.dispatchEvent(startTouch) ||
        getComputedStyle(canvas).userSelect !== 'none'
      )
        throw Error('A long touch can start selection on the map')
      if (
        getComputedStyle(document.documentElement).touchAction !== 'none' ||
        getComputedStyle(document.body).touchAction !== 'none'
      )
        throw Error('The page can pinch zoom under the map')
      if (
        getComputedStyle(document.getElementById('query')).touchAction ===
        'none'
      )
        throw Error('The search input blocks touch gestures')
      for (const selector of [
        '#results',
        '#levels',
        '#hours',
        '#links',
        '#guide',
      ])
        if (
          getComputedStyle(document.querySelector(selector)).touchAction !==
          'pan-x pan-y'
        )
          throw Error(selector + ' blocks scrolling')
      const gesture = new Event('gesturestart', { cancelable: true })
      if (document.dispatchEvent(gesture))
        throw Error('Safari page pinch is not blocked')
      const control = document.createElement('button')
      let clicks = 0
      control.onclick = () => clicks++
      document.body.append(control)
      const down = (pointerId) =>
        control.dispatchEvent(
          new PointerEvent('pointerdown', {
            pointerId,
            pointerType: 'touch',
            bubbles: true,
            cancelable: true,
          }),
        )
      down(11)
      down(12)
      const move = new Event('touchmove', { cancelable: true })
      move.touches = [{}, {}]
      if (document.dispatchEvent(move))
        throw Error('A two-finger touch can move the page')
      control.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
      if (clicks) throw Error('A control click ran during a two-finger gesture')
      for (const pointerId of [11, 12])
        control.dispatchEvent(
          new PointerEvent('pointerup', {
            pointerId,
            pointerType: 'touch',
            bubbles: true,
          }),
        )
      down(13)
      control.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
      if (clicks !== 1)
        throw Error('A single touch stopped working after a two-finger gesture')
      control.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 13,
          pointerType: 'touch',
          bubbles: true,
        }),
      )
      control.remove()
      const wheel = (deltaY, deltaMode = 0) =>
        canvas.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY,
            deltaMode,
            clientX: 310,
            clientY: 260,
            cancelable: true,
          }),
        )
      const start = window.mapView()
      wheel(-5, 1)
      wheel(-80)
      const [span] = window.mapView()
      if (Math.abs(span / start[0] - Math.exp(-0.32)) > 1e-6)
        throw Error('Wheel input did not update the span immediately')
      wheel(160)
      if (window.mapView().some((v, i) => Math.abs(v - start[i]) > 1e-6))
        throw Error('Wheel events moved the zoom anchor')
      const finger = (pointerId, clientX, clientY) => ({
        pointerId,
        pointerType: 'touch',
        clientX,
        clientY,
        timeStamp: performance.now(),
      })
      const view = () => [...window.mapView(), ...window.cameraAngles()]
      const close = (a, b) => b.every((v, i) => Math.abs(a[i] - v) < 1e-6)
      canvas.onpointerdown(finger(1, 260, 260))
      canvas.onpointerdown(finger(2, 360, 260))
      canvas.onpointermove(finger(1, 210, 260))
      canvas.onpointermove(finger(2, 410, 260))
      const pinched = view()
      if (Math.abs(pinched[0] - start[0] / 2) > 1e-6)
        throw Error('Pinch did not update the span immediately')
      canvas.onpointermove(finger(1, 260, 260))
      canvas.onpointermove(finger(2, 360, 260))
      canvas.onpointercancel(finger(1, 260, 260))
      canvas.onpointercancel(finger(2, 360, 260))
      if (!close(view(), start)) throw Error('Pinch moved the zoom anchor')
      const angleStart = window.cameraAngles()
      const centre = [310, 260]
      const place = (pointerId, angle) =>
        finger(
          pointerId,
          centre[0] + 50 * Math.cos(angle),
          centre[1] + 50 * Math.sin(angle),
        )
      const beforeFit = window.mapView()
      canvas.onpointerdown(place(1, 0))
      canvas.onpointerdown(place(2, Math.PI))
      for (let i = 1; i <= 10; i++) {
        const angle = (Math.PI / 2) * (i / 10)
        canvas.onpointermove(place(1, angle))
        canvas.onpointermove(place(2, Math.PI + angle))
      }
      const [pitch, yaw] = window.cameraAngles()
      if (
        Math.abs(pitch - angleStart[0]) > 1e-6 ||
        Math.abs(yaw - angleStart[1] - Math.PI / 2) > 1e-6
      )
        throw Error('Two-finger rotation did not turn the map')
      for (let i = 9; i >= 0; i--) {
        const angle = (Math.PI / 2) * (i / 10)
        canvas.onpointermove(place(1, angle))
        canvas.onpointermove(place(2, Math.PI + angle))
      }
      const [backPitch, backYaw] = window.cameraAngles()
      const backView = window.mapView()
      if (
        Math.abs(backPitch - angleStart[0]) > 1e-6 ||
        Math.abs(backYaw - angleStart[1]) > 1e-6
      )
        throw Error('Two-finger rotation did not return to the same angle')
      if (
        Math.abs(backView[0] - beforeFit[0]) > 1e-6 ||
        backView
          .slice(1)
          .some((v, i) => Math.abs(v - beforeFit[i + 1]) > backView[0] * 0.01)
      )
        throw Error('Two-finger rotation moved the map centre')
      canvas.onpointercancel(place(1, 0))
      canvas.onpointercancel(place(2, Math.PI))
      const tiltStart = window.cameraAngles()[0]
      const beforeTilt = view()
      canvas.onpointerdown(finger(1, 260, 220))
      canvas.onpointerdown(finger(2, 360, 220))
      for (let i = 1; i <= 5; i++) {
        canvas.onpointermove(finger(1, 260, 220 + i * 10))
        canvas.onpointermove(finger(2, 360, 220 + i * 10))
      }
      const tilted = window.cameraAngles()[0]
      if (!(Math.abs(tilted - tiltStart - (50 * 0.5 * Math.PI) / 180) < 1e-6))
        throw Error('Two-finger drag did not tilt the map')
      if (!close(view().slice(0, -2), beforeTilt.slice(0, -2)))
        throw Error('Two-finger drag moved or turned the map')
      const turnStart = window.cameraAngles()[1]
      if (Math.abs(turnStart - beforeTilt.at(-1)) > 1e-6)
        throw Error('Two-finger drag changed the map angle')
      for (let i = 1; i <= 5; i++) {
        canvas.onpointermove(finger(1, 260, 270 - i * 10))
        canvas.onpointermove(finger(2, 360, 270 - i * 10))
      }
      if (Math.abs(window.cameraAngles()[0] - tiltStart) > 1e-6)
        throw Error('Tilt did not return to the same angle')
      canvas.onpointercancel(finger(1, 260, 220))
      canvas.onpointercancel(finger(2, 360, 220))
      const beforeThree = window.mapView()
      canvas.onpointerdown(finger(1, 260, 300))
      canvas.onpointerdown(finger(2, 360, 300))
      canvas.onpointerdown(finger(3, 310, 400))
      canvas.onpointercancel(finger(3, 310, 400))
      canvas.onpointermove(finger(1, 250, 300))
      canvas.onpointermove(finger(2, 350, 300))
      if (Math.abs(window.mapView()[0] - beforeThree[0]) > 1e-6)
        throw Error('Two-finger drag after three fingers changed the span')
      if (Math.abs(window.mapView()[1] - beforeThree[1]) < 1e-6)
        throw Error('Two-finger drag after three fingers did not pan')
      canvas.onpointercancel(finger(1, 250, 300))
      canvas.onpointercancel(finger(2, 350, 300))
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      )
      const test = document.createElement('button')
      document.body.append(test)
      for (const type of ['label', 'callsign', 'pin']) {
        test.className = type
        if (/transform|all/.test(getComputedStyle(test).transitionProperty))
          throw Error(type + ' has a position transition')
      }
      test.remove()
      for (const selector of [
        'header',
        '#help',
        '#share',
        '#find',
        '#levels',
        'footer',
        'aside > *',
        '.label',
      ]) {
        const opacity = Number(
          getComputedStyle(document.querySelector(selector)).opacity,
        )
        if (Math.abs(opacity - 0.8) > 0.001)
          throw Error(selector + ' idle opacity ' + opacity)
      }
      const time = getComputedStyle(document.querySelector('#time'))
      if (!parseFloat(time.paddingLeft)) throw Error('Time has no padding')
      if (
        getComputedStyle(document.querySelector('#flight'), '::before')
          .content !== 'none'
      )
        throw Error('Flight has a separator')
    })
    const jewel = page.locator('.label').filter({ hasText: /^Jewel$/ })
    const box = await jewel.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    assert.equal(
      await jewel.evaluate((b) => {
        for (const a of b.getAnimations()) a.finish()
        return getComputedStyle(b).opacity
      }),
      '1',
    )
    await page.mouse.down({ button: 'right' })
    try {
      assert.deepEqual(await jewel.boundingBox(), box)
    } finally {
      await page.mouse.up({ button: 'right' })
    }
    await page.hover('#plus')
    await page.waitForSelector('#controlTip')
    assert.equal(await page.textContent('#controlTip'), 'Zoom in')
    assert.equal(
      await page.evaluate(() => {
        const el = document.querySelector('#plus').parentElement
        for (const a of el.getAnimations({ subtree: true })) a.finish()
        return getComputedStyle(el).opacity
      }),
      '1',
    )
    for (const id of ['plus', 'minus', 'north']) {
      await page.click('#' + id)
      assert.equal(await page.textContent('#mapStatus'), '')
    }
    await page.click('#tags')
    assert.equal(await page.textContent('#mapStatus'), 'Place labels hidden')
    await page.click('#tags')
    assert.equal(await page.textContent('#mapStatus'), 'Place labels shown')
    const guide = page.locator('#guide')
    for (const width of [320, 360, 390, 721, 881, 1024]) {
      await page.setViewportSize({ width, height: 660 })
      const header = await page.locator('header').boundingBox()
      for (const id of ['person', 'find']) {
        const control = await page.locator('#' + id).boundingBox()
        assert(
          header.x + header.width <= control.x ||
            header.y + header.height <= control.y,
          'Title overlaps ' + id + ' at ' + width,
        )
      }
    }
    for (const width of [360, 1024]) {
      await page.setViewportSize({ width, height: 660 })
      const person = await page.locator('#person').boundingBox()
      const north = await page.locator('#north').boundingBox()
      assert(
        person.y + person.height <= north.y,
        'Traveller is not above the compass at ' + width,
      )
      assert(
        await page.locator('#person svg').count(),
        'Traveller button has no icon',
      )
      const find = await page.locator('#find').boundingBox()
      assert(
        find.x + find.width >= width - 24,
        'Search is not at the top right at ' + width,
      )
      if (width <= 720) {
        assert(
          !(await page.locator('#query').isVisible()),
          'Search field shows',
        )
        await page.click('#search')
        assert(await page.locator('#query').isVisible(), 'Search does not open')
        assert.equal(
          await page.getAttribute('#search', 'aria-expanded'),
          'true',
        )
        assert(
          (await page.locator('#find').boundingBox()).width > 200,
          'Search does not expand at ' + width,
        )
        await page.keyboard.press('Escape')
        assert(
          !(await page.locator('#query').isVisible()),
          'Search does not close',
        )
        assert.equal(
          await page.getAttribute('#search', 'aria-expanded'),
          'false',
        )
      } else {
        assert(await page.locator('#query').isVisible(), 'Search field hides')
      }
    }
    for (const width of [360, 1024]) {
      await page.setViewportSize({ width, height: 660 })
      await page.waitForTimeout(50)
      if (width <= 720) await page.click('#search')
      await page.fill('#query', 'Jurassic')
      await page.waitForSelector('#results button')
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll('#results button')].some((button) => {
          const row = button.getBoundingClientRect()
          const meta = button.querySelector('span').getBoundingClientRect()
          return (
            button.scrollWidth > button.clientWidth ||
            meta.right > row.right + 0.5 ||
            meta.left < row.left - 0.5
          )
        }),
      )
      assert(!clipped, 'Search result clips at ' + width)
      await page.keyboard.press('ArrowDown')
      assert.equal(
        await page.getAttribute('#query', 'aria-activedescendant'),
        'search-result-0',
      )
      await page.keyboard.press('ArrowDown')
      assert.equal(
        await page.getAttribute('#query', 'aria-activedescendant'),
        'search-result-1',
      )
      assert.equal(
        await page.locator('#results [aria-selected="true"]').count(),
        1,
      )
      assert.equal(await page.getAttribute('#results', 'role'), 'listbox')
      await page.fill('#query', 'zzzzzz')
      await page.waitForFunction(
        () => document.querySelector('#results')?.textContent === 'No matches',
      )
      assert.equal(await page.getAttribute('#results', 'role'), 'status')
      assert.equal(await page.getAttribute('#query', 'aria-expanded'), 'true')
      await page.fill('#query', '')
      if (width <= 720) {
        await page.keyboard.press('Escape')
        assert.equal(
          await page.evaluate(() => document.activeElement.id),
          'search',
        )
      } else {
        await page.keyboard.press('Escape')
        assert.equal(
          await page.evaluate(() => document.activeElement.id),
          'query',
        )
        await page.locator('#query').blur()
      }
    }
    for (const width of [360, 1024]) {
      await page.setViewportSize({ width, height: 660 })
      const levelHelp = page.locator('#levelHelp')
      const levelTip = page.locator('#levelTip')
      assert(await levelHelp.isVisible())
      const helpBox = await levelHelp.boundingBox()
      assert(helpBox.width <= 24 && helpBox.height <= 24)
      await levelHelp.click()
      await levelTip.waitFor()
      assert(await levelTip.isVisible())
      assert.equal(await levelHelp.getAttribute('aria-expanded'), 'true')
      assert.match(await levelTip.innerText(), /T3 L2.*Jewel L3/)
      if (width <= 720) {
        const panelBox = await page.locator('#levels').boundingBox()
        const tipBox = await levelTip.boundingBox()
        assert(
          Math.abs(
            tipBox.x + tipBox.width / 2 - (panelBox.x + panelBox.width / 2),
          ) < 2,
        )
      }
      await page.keyboard.press('Escape')
      assert(!(await levelTip.isVisible()))
      assert.equal(await levelHelp.getAttribute('aria-expanded'), 'false')
      const level = page.locator('#levels button:enabled').first()
      await level.hover()
      const tip = page.locator('#controlTip')
      await tip.waitFor()
      const button = await level.boundingBox()
      const hint = await tip.boundingBox()
      if (width === 360) assert(hint.y >= button.y + button.height)
      else assert(hint.x >= button.x + button.width)
      const l2 = page.locator('#levels button').getByText('L2', { exact: true })
      await l2.hover()
      await page.waitForFunction(() =>
        [...document.querySelectorAll('#levels button')]
          .find((b) => b.textContent === 'L2')
          ?.dataset.tip?.includes('T1'),
      )
      await page.mouse.move(0, 0)
      await l2.hover()
      await page.waitForFunction(() =>
        document.querySelector('#controlTip')?.textContent.includes('T1'),
      )
      assert.equal(await page.locator('#help i[data-icon="info"]').count(), 1)
      await page.click('#help')
      await guide.waitFor()
      assert.equal(await guide.locator('summary').count(), 4)
      for (const section of await guide.locator('details').all()) {
        const summary = section.locator('summary')
        await summary.press('Enter')
        if (!(await section.evaluate((o) => o.open)))
          await summary.press('Enter')
        assert(await section.evaluate((o) => o.open))
        assert(await guide.evaluate((g) => g.scrollWidth <= g.clientWidth))
      }
      assert.equal(
        await page.locator('#gateDemo, #departure, #arrival, #taxi').count(),
        0,
      )
      assert(!(await page.locator('#liftPanel').isVisible()))
      if (width === 360) await page.keyboard.press('Escape')
      else await page.click('#close')
      await guide.waitFor({ state: 'hidden' })
      await setPaused(false)
      await page.click('#flight')
      await page.click('#gateFlight')
      await page.locator('#airinfo').filter({ hasText: 'SQ100' }).waitFor()
      assert.match(await page.textContent('#airlocation'), /Position estimated/)
      const panel = await page.evaluate(() => {
        const style = (selector) =>
          getComputedStyle(document.querySelector(selector)).backgroundColor
        const controls = document
          .querySelector('.aircontrols')
          .getBoundingClientRect()
        const close = document
          .querySelector('#exitFlight')
          .getBoundingClientRect()
        return {
          panel: style('#airpanel'),
          controls: style('.aircontrols'),
          info: style('#airinfo'),
          gap: controls.right - close.right,
        }
      })
      assert.notEqual(panel.panel, 'rgba(0, 0, 0, 0)')
      assert.equal(panel.controls, 'rgba(0, 0, 0, 0)')
      assert.equal(panel.info, 'rgba(0, 0, 0, 0)')
      assert(panel.gap <= 1, 'Close button has extra space at ' + width)
      const tracked = await page.evaluate(() => [
        window.cameraAngles(),
        window.mapTarget(),
      ])
      await page.click('#flight')
      await page.waitForFunction(
        () => document.querySelector('#airpanel').hidden,
      )
      assert.deepEqual(
        await page.evaluate(() => [window.cameraAngles(), window.mapTarget()]),
        tracked,
        'Leaving gate tracking moves the camera at ' + width,
      )
      await page.click('#flight')
      await page.click('#gateFlight')
      await page.locator('#airinfo').filter({ hasText: 'SQ100' }).waitFor()
      await page.click('#play')
      await page.click('#flight')
      await page.waitForSelector('#gateFlight:disabled')
      assert(await page.isDisabled('#live'))
      // Pausing stops the model. Selecting a new hour must update it once.
      const updates = await page.evaluate(async () => {
        const settle = async () => {
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
          return window.modelUpdates
        }
        const start = await settle()
        const idle = await settle()
        const hour = parseInt(document.querySelector('#time').textContent)
        document.querySelectorAll('#hourGrid button')[(hour + 1) % 24].click()
        return [idle - start, (await settle()) - idle]
      })
      assert.deepEqual(updates, [0, 1])
      // The sun and lamps must switch back on after a change of hour.
      for (const hour of [21, 13, 21]) {
        await page
          .locator('#hourGrid button')
          .nth(hour)
          .evaluate((b) => b.click())
        await page.waitForFunction(
          (h) => parseInt(document.querySelector('#time').textContent) === h,
          hour,
        )
        assert.deepEqual(await page.evaluate(() => window.lightState()), [
          hour === 13,
          hour === 21,
        ])
      }
      // The root page colour and browser theme must match the sky at dusk and day.
      const pageColors = []
      for (const hour of [19, 13, 0]) {
        await page
          .locator('#hourGrid button')
          .nth(hour)
          .evaluate((b) => b.click())
        await page.waitForFunction(
          (h) => parseInt(document.querySelector('#time').textContent) === h,
          hour,
        )
        const colors = await page.evaluate(() => {
          const html = getComputedStyle(
            document.documentElement,
          ).backgroundColor
          const body = getComputedStyle(document.body).backgroundColor
          const theme = document.querySelector(
            'meta[name="theme-color"]',
          ).content
          const rootInline = document.documentElement.style.backgroundColor
          const bodyInline = document.body.style.backgroundColor
          const hex = (value) => {
            const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(
              value,
            )
            const channels = srgb
              ? srgb.slice(1, 4).map((v) => Math.round(parseFloat(v) * 255))
              : /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*(\d+))?\)/
                  .exec(value)
                  ?.slice(1, 4)
                  .map(Number)
            return channels
              ? '#' +
                  channels.map((v) => v.toString(16).padStart(2, '0')).join('')
              : ''
          }
          return {
            html: hex(html),
            body: hex(body),
            theme,
            rootInline: hex(rootInline),
            bodyInline: hex(bodyInline),
          }
        })
        assert.equal(colors.html, colors.body)
        assert.equal(colors.theme, colors.html, 'Theme colour at ' + hour)
        assert.equal(colors.rootInline, colors.html, 'Root style at ' + hour)
        assert.equal(colors.bodyInline, colors.html, 'Body style at ' + hour)
        pageColors.push(colors.html)
      }
      assert.equal(new Set(pageColors).size, 3, 'Page colours must adapt')
      await page.click('#speed')
      await page.click('#airNow')
      await page.waitForSelector('#gateFlight:enabled')
      assert.equal(await page.innerText('#speed'), '1×')
      assert(await page.isHidden('#airNow'))
      await page.click('#exitFlight')
      await page.click('#north')
      const angles = await page.evaluate(() => window.cameraAngles())
      const height = await page.evaluate(() => window.mapTarget()[1])
      for (const name of ['T2', 'Jewel', 'Crowne Plaza', 'Airfreight Centre']) {
        await page
          .locator('.label')
          .filter({ hasText: name })
          .evaluate((b) => b.click())
        assert.deepEqual(
          await page.evaluate(() => window.cameraAngles()),
          angles,
        )
        assert.equal(await page.evaluate(() => window.mapTarget()[1]), height)
      }
      await page.click('#home')
    }
    await page
      .locator('.label')
      .filter({ hasText: /^T2$/ })
      .evaluate((b) => b.click())
    await page.waitForFunction(() => Math.abs(window.mapView()[0] - 34) < 0.01)
    const [before, after] = await page.evaluate(() => [
      window.panPins(0),
      window.panPins(0.35),
    ])
    assert(before.length >= 3)
    assert.deepEqual(
      before.map(([name]) => name),
      after.map(([name]) => name),
    )
    for (const [i, [, x]] of before.entries())
      assert(Math.abs(after[i][1] - x - 0.35) < 0.01)
    const hash = mapHash({ x: 0, y: 2, z: 0 }, 158, 0.2, Math.PI / 4, 'Roof')
    await page.evaluate((hash) => {
      location.hash = hash
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (url) => {
            if (window.blockCopy) throw new Error('Clipboard blocked')
            window.copiedLink = url
          },
        },
      })
      Object.defineProperty(navigator, 'share', {
        value: async ({ url, files }) => {
          window.sharedLink = url
          window.sharedImage = files?.[0]
        },
      })
      Object.defineProperty(navigator, 'canShare', {
        value: () => true,
      })
    }, hash)
    await page.waitForFunction(() => Math.abs(window.mapView()[0] - 158) < 0.01)
    const count = await page.evaluate(() => history.length)
    const beforeZoom = hash
    const duringZoom = await page.evaluate(async () => {
      const start = window.mapView()[0]
      document.querySelector('#plus').click()
      while (window.mapView()[0] === start)
        await new Promise((resolve) => requestAnimationFrame(resolve))
      return location.hash
    })
    assert.equal(duringZoom, beforeZoom)
    await page.waitForFunction((start) => location.hash !== start, beforeZoom)
    assert.equal(await page.evaluate(() => history.length), count)
    const wheelStart = page.url()
    const restored = readHash(new URL(wheelStart).hash)
    const original = readHash(hash)
    assert.ok(Math.abs(restored.span - original.span / 1.4) < 0.001)
    const hashes = await page.evaluate(async () => {
      const canvas = document.querySelector('body > canvas')
      const samples = []
      for (let i = 0; i < 5; i++) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: -20,
            clientX: innerWidth / 2,
            clientY: innerHeight / 2,
          }),
        )
        await new Promise((resolve) => requestAnimationFrame(resolve))
        samples.push(location.href)
      }
      return samples
    })
    assert.deepEqual(hashes, Array(5).fill(wheelStart))
    await page.waitForFunction((start) => location.href !== start, wheelStart)
    assert.equal(await page.evaluate(() => history.length), count)
    for (const id of ['shareSite', 'shareView']) {
      await page.click('#share')
      await page.click('#' + id)
      const url = await page.evaluate(() => window.copiedLink)
      assert.equal(
        url,
        id === 'shareSite' ? page.url().split('#')[0] : page.url(),
      )
    }
    assert.equal(await page.evaluate(() => window.sharedLink), undefined)
    await page.evaluate(() => (window.blockCopy = true))
    await page.click('#share')
    await page.click('#shareView')
    assert.equal(await page.evaluate(() => window.sharedLink), page.url())
    await page
      .locator('#levels button')
      .getByText('L2', { exact: true })
      .click()
    await page.waitForFunction(() => location.hash.endsWith('&level=l2'))
    const floorHash = await page.evaluate(() => location.hash)
    const savedTime = Date.UTC(2026, 11, 29, 13, 15)
    await page.evaluate(
      ([hash, time]) => (location.hash = hash + '&t=' + time),
      [floorHash, savedTime],
    )
    await page.waitForFunction(() =>
      document.querySelector('#time').textContent.startsWith('21:15'),
    )
    assert.equal(
      await page.getAttribute('#play', 'aria-label'),
      'Resume simulation',
    )
    await page.waitForFunction(() => !location.hash.includes('&t='))
    await page.click('#time')
    await page.click('#now')
    await page.waitForFunction(
      () =>
        document.querySelector('#play').getAttribute('aria-label') ===
        'Pause simulation',
    )
    await page
      .locator('#levels button')
      .getByText('Roof', { exact: true })
      .click()
    await page.waitForFunction(() => /^#view=[a-z0-9]{31}$/.test(location.hash))
    const roofHash = await page.evaluate(() => location.hash)
    await page.evaluate((hash) => (location.hash = hash), floorHash)
    await page.waitForFunction(
      () => document.querySelector('#levels .active').textContent === 'L2',
    )
    await page.evaluate((hash) => (location.hash = hash), roofHash)
    await page.waitForFunction(
      () => document.querySelector('#levels .active').textContent === 'Roof',
    )
    await page.evaluate((hash) => (location.hash = hash), floorHash)
    await page.waitForFunction(
      () => document.querySelector('#levels .active').textContent === 'L2',
    )
    // All output frames must contain the original frame at the same scale on both axes.
    await page.evaluate(async () => {
      const { wallpaper } = await import('/src/share-image.js')
      const { T } = await import('/src/kit.js')
      const renderer = { getPixelRatio: () => 1, setDrawingBufferSize() {} }
      for (const right of [4, 20]) {
        const camera = new T.OrthographicCamera(-right, right, 8, -8, 1, 500)
        camera.position.set(0, 50, 50)
        camera.lookAt(0, 0, 0)
        for (const { value } of document.querySelector('#imageSize').options) {
          if (!value || value === 'screen') continue
          const [w, h] = value.split('x').map(Number)
          wallpaper(
            renderer,
            camera,
            Math.PI / 4,
            value,
            () => {
              if (
                camera.right < right ||
                camera.top < 8 ||
                Math.abs(camera.right / camera.top - w / h) > 1e-8
              )
                throw Error('Incorrect frame for ' + value)
            },
            () => {},
          )
          if (
            camera.right !== right ||
            camera.top !== 8 ||
            camera.position.z !== 50 ||
            camera.far !== 500
          )
            throw Error('Camera changed after export')
        }
      }
    })
    for (const width of [1000, 375]) {
      await page.setViewportSize({ width, height: 720 })
      const help = await page.locator('#help').boundingBox()
      const share = await page.locator('#share').boundingBox()
      assert.equal(share.width, help.width)
      assert.equal(share.height, help.height)
      assert.equal(share.x, help.x)
      // Simulate a high-density screen larger than the browser window.
      await page.evaluate(() => {
        Object.defineProperties(screen, {
          width: { configurable: true, value: innerWidth < 720 ? 390 : 1152 },
          height: { configurable: true, value: innerWidth < 720 ? 844 : 768 },
        })
        Object.defineProperty(window, 'devicePixelRatio', {
          configurable: true,
          value: 2,
        })
      })
      if (width === 375)
        await page.evaluate(() => delete HTMLAnchorElement.prototype.download)
      const shareLayout = () =>
        page.evaluate(() => {
          const box = (selector) => {
            const { x, y, width, height } = document
              .querySelector(selector)
              .getBoundingClientRect()
            return [x, y, width, height]
          }
          return {
            frame: box('#previewFrame'),
            button: box('#shareImage'),
            panel: box('#links'),
          }
        })
      const beforePreview = await page.evaluate(() => {
        document.querySelector('#share').click()
        if (!document.querySelector('#links').matches(':popover-open'))
          throw Error('Share panel did not open')
        if (!document.querySelector('#preview').hidden)
          throw Error('Preview is visible before the layout check')
        const box = (selector) => {
          const { x, y, width, height } = document
            .querySelector(selector)
            .getBoundingClientRect()
          return [x, y, width, height]
        }
        return {
          frame: box('#previewFrame'),
          button: box('#shareImage'),
          panel: box('#links'),
        }
      })
      await page.waitForSelector('#preview')
      await page.locator('#preview').evaluate((img) => img.decode())
      assert.deepEqual(await shareLayout(), beforePreview)
      assert.equal(await page.inputValue('#siteURL'), page.url().split('#')[0])
      const sharedView = await page.inputValue('#viewURL')
      assert.ok(sharedView.startsWith(page.url().split('#')[0] + '#view='))
      assert.ok(sharedView.endsWith('&level=l2'))
      const pixels = width === 1000 ? [2304, 1536] : [780, 1688]
      assert.equal(
        await page.textContent('#screenSize'),
        'Current screen · ' + pixels.join(' × '),
      )
      await page.selectOption('#imageSize', 'screen')
      await page.waitForFunction(([w, h]) => {
        const img = document.querySelector('#preview')
        return img.naturalWidth === w && img.naturalHeight === h
      }, pixels)
      assert.deepEqual(await shareLayout(), beforePreview)
      if (width === 1000) {
        await page.selectOption('#imageSize', '1080x1080')
        await page.waitForFunction(() => {
          const img = document.querySelector('#preview')
          return img.naturalWidth === 1080 && img.naturalHeight === 1080
        })
        assert.deepEqual(await shareLayout(), beforePreview)
      }
      const size = width === 1000 ? '1920x1080' : '1080x1920'
      await page.selectOption('#imageSize', size)
      await page.waitForFunction((size) => {
        const img = document.querySelector('#preview')
        return img.naturalWidth + 'x' + img.naturalHeight === size
      }, size)
      assert.deepEqual(await shareLayout(), beforePreview)
      const panel = await page.locator('#links').boundingBox()
      assert.ok(panel.x >= 0 && panel.x + panel.width <= width)
      if (width === 1000) {
        const download = page.waitForEvent('download')
        await page.click('#shareImage')
        assert.equal(
          (await download).suggestedFilename(),
          'mini-changi-airport.png',
        )
      } else {
        await page.click('#shareImage')
        assert.deepEqual(
          await page.evaluate(async () => {
            const image = await createImageBitmap(window.sharedImage)
            return [window.sharedImage.type, image.width, image.height]
          }),
          ['image/png', 1080, 1920],
        )
      }
      await page.keyboard.press('Escape')
    }
    await page.click('#share')
    await page.waitForFunction(
      () => !document.querySelector('#shareView').disabled,
    )
    assert.equal(await page.isChecked('#shareTime'), false)
    const plainView = await page.inputValue('#viewURL')
    assert.ok(plainView.endsWith('&level=l2'))
    await page.check('#shareTime')
    await page.waitForFunction(
      () =>
        !document.querySelector('#shareView').disabled &&
        document.querySelector('#viewURL').value.includes('&t='),
    )
    const timedView = await page.inputValue('#viewURL')
    const sharedTime = Number(
      new URLSearchParams(timedView.split('#')[1]).get('t'),
    )
    assert.ok(Number.isSafeInteger(sharedTime))
    await page.keyboard.press('Escape')
    await page.click('#share')
    await page.waitForFunction(
      () => !document.querySelector('#shareView').disabled,
    )
    assert.equal(await page.isChecked('#shareTime'), false)
    await page.keyboard.press('Escape')
    // The level fade must capture the complete outgoing frame, including
    // exposed lower floors, rather than only the active decks.
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(url + '#view=mlvpzqccm6dt1a02l2u2osl51ht7vdm&level=l1')
    await page.waitForFunction(
      () => document.querySelector('#levels .active')?.textContent === 'L1',
      null,
      { timeout: 60000 },
    )
    await setPaused(true)
    await page.waitForFunction(
      () =>
        ![...document.querySelectorAll('body > canvas')].some(
          (c) => c.style.position === 'fixed' && Number(c.style.opacity) > 0,
        ),
      null,
      { timeout: 10000 },
    )
    await page
      .locator('#levels button')
      .getByText('L2', { exact: true })
      .click()
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('body > canvas')].some(
          (c) => c.style.position === 'fixed' && Number(c.style.opacity) > 0,
        ),
      null,
      { timeout: 10000 },
    )
    const snapshot = await page.evaluate(() => {
      const layer = [...document.querySelectorAll('body > canvas')].find(
        (c) => c.style.position === 'fixed' && Number(c.style.opacity) > 0,
      )
      if (!layer) return null
      const data = layer
        .getContext('2d')
        .getImageData(0, 0, layer.width, layer.height).data
      let opaque = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] === 255) opaque++
      return { coverage: opaque / (data.length / 4), width: layer.width }
    })
    assert(snapshot && snapshot.width === 1280)
    assert(
      snapshot.coverage > 0.99,
      'Snapshot is not a full frame: ' + snapshot.coverage,
    )
    const readControlState = () =>
      page.evaluate(() => ({
        target: window.mapTarget(),
        angles: window.cameraAngles(),
        zoom: window.mapZoom(),
        level: document.querySelector('#levels .active')?.textContent,
        labels: window.mapLabels(),
      }))
    const startView = await readControlState()
    await page.click('#overview')
    await page.waitForFunction(
      () => Math.abs(window.cameraAngles()[0] - 1.53) < 0.001,
    )
    const mapViewState = await readControlState()
    assert.notDeepEqual(mapViewState, startView)
    assert.equal(mapViewState.target[2], 45)
    await page.click('#overview')
    await page.waitForFunction(
      (expected) =>
        Math.abs(window.mapZoom() - expected.zoom) < 1e-6 &&
        window
          .mapTarget()
          .every((v, i) => Math.abs(v - expected.target[i]) < 1e-6) &&
        window
          .cameraAngles()
          .every((v, i) => Math.abs(v - expected.angles[i]) < 1e-9),
      startView,
    )
    assert.deepEqual(await readControlState(), startView)
    await page.click('#home')
    await page.waitForFunction(
      () => document.querySelector('#levels .active')?.textContent === 'Roof',
    )
    const resetState = await readControlState()
    assert.notDeepEqual(resetState, startView)
    await page.click('#home')
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#levels .active')?.textContent ===
          expected.level &&
        Math.abs(window.mapZoom() - expected.zoom) < 1e-6 &&
        window
          .mapTarget()
          .every((v, i) => Math.abs(v - expected.target[i]) < 1e-6) &&
        window
          .cameraAngles()
          .every((v, i) => Math.abs(v - expected.angles[i]) < 1e-9),
      startView,
    )
    assert.deepEqual(await readControlState(), startView)
    await page.click('#overview')
    await page.waitForFunction(
      () => Math.abs(window.cameraAngles()[0] - 1.53) < 0.001,
    )
    const overviewView = await readControlState()
    await page.click('#north')
    const northView = await readControlState()
    await page.click('#overview')
    await page.waitForFunction((expected) => {
      const [pitch, yaw] = window.cameraAngles()
      return (
        Math.abs(pitch - expected.angles[0]) < 1e-6 &&
        Math.abs(yaw - expected.angles[1]) < 1e-6 &&
        window
          .mapTarget()
          .every((v, i) => Math.abs(v - expected.target[i]) < 1e-6)
      )
    }, overviewView)
    await page.click('#overview')
    await page.waitForFunction(
      (expected) =>
        Math.abs(window.mapZoom() - expected.zoom) < 1e-6 &&
        window
          .cameraAngles()
          .every((v, i) => Math.abs(v - expected.angles[i]) < 1e-9),
      northView,
    )
    assert.deepEqual(await readControlState(), northView)
    console.log(
      'Guide controls and wrapping checked at phone and desktop widths',
    )
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

if (isMain(import.meta.url)) await withBrowser(run)
