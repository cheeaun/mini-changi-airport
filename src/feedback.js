// One tooltip for mouse and keyboard, outside the controls' clipping boxes.
export function feedback() {
  const tip = document.createElement('div'),
    status = document.createElement('div')
  tip.id = 'controlTip'
  tip.setAttribute('aria-hidden', 'true')
  status.id = 'mapStatus'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  document.body.append(tip, status)
  let timer, owner, delay
  function hide() {
    clearTimeout(delay)
    tip.hidden = true
    owner = null
  }
  for (const b of document.querySelectorAll(
    'aside button,footer button,#help,#levels button,#mini,#person',
  )) {
    const text = b.title || b.getAttribute('aria-label') || b.textContent
    if (
      !b.hasAttribute('aria-label') &&
      b.title &&
      !b.matches('#levels button,#time,#speed,#flight')
    )
      b.setAttribute('aria-label', text)
    b.removeAttribute('title')
    b.dataset.feedback = '1'
    function show() {
      if (owner === b) return
      hide()
      owner = b
      delay = setTimeout(() => {
        if (!b.getClientRects().length) return hide()
        const r = b.getBoundingClientRect()
        tip.textContent =
          b.id === 'person'
            ? b.textContent
            : b.id === 'play'
              ? b.getAttribute('aria-label')
              : b.dataset.tip || text
        tip.hidden = false
        const w = tip.offsetWidth,
          h = tip.offsetHeight
        let x = r.left + (r.width - w) / 2,
          y = r.top - h - 9
        if (b.closest('#levels') && matchMedia('(max-width: 720px)').matches) {
          y = r.bottom + 9
        } else if (b.closest('aside,#levels')) {
          x = b.closest('aside') ? r.left - w - 12 : r.right + 12
          y = r.top + (r.height - h) / 2
        } else if (y < 8) y = r.bottom + 9
        tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'
        tip.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px'
      }, 280)
    }
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') show()
    })
    b.addEventListener('focus', () => {
      if (b.matches(':focus-visible')) show()
    })
    for (const event of ['pointerleave', 'blur', 'click'])
      b.addEventListener(event, () => {
        if (owner === b) hide()
      })
  }
  window.addEventListener('blur', hide)
  window.addEventListener('resize', hide)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide()
  })
  return (message) => {
    hide()
    clearTimeout(timer)
    status.textContent = message
    timer = setTimeout(() => (status.textContent = ''), 1700)
  }
}
