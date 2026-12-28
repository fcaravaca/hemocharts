import { createTooltip } from './tooltip.js'
import { loadWasm, alloc, decodePacked, paintPacked } from './canvas_host.js'

// Shared Wasm gallery bridge: one `surface.wasm` instance drives the Canvas
// hero and all gallery cards via packed `hemocharts.Frame` display lists.
// Zero external JS dependencies, zero idle CPU.

const LOGICAL_W = 420
const LOGICAL_H = 240
const TIP_CAP = 1024

const EV_NONE = 0
const EV_MOVE = 1
const EV_DOWN = 2

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const encoder = new TextEncoder()

async function start() {
  const t0 = performance.now()
  const cards = Array.from(document.querySelectorAll('[data-card].card'))
  if (!cards.length) return

  const e = await loadWasm()

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const handle = e.gallery_open(reduced ? 1 : 0)
  if (!handle) throw Error('Failed to open gallery surface')

  // Parse UTF-8 GeoJSON bytes inside Wasm (hemocharts.from_geojson) and store
  // the regions on the gallery state; returns the number of parsed regions.
  function loadGeojson(text) {
    const payload = encoder.encode(text)
    const ptr = alloc(e, payload.length, 1)
    try {
      new Uint8Array(e.memory.buffer, ptr, payload.length).set(payload)
      return e.hc_load_geojson(handle, ptr, payload.length) >>> 0
    } finally {
      e.blood_free(ptr, payload.length)
    }
  }

  let bufPtr = 0
  let bufCap = 0
  function ensureBuffer(need) {
    if (need <= bufCap) return
    const cap = Math.max(need, bufCap * 2, 64 * 1024)
    if (bufPtr) e.blood_free(bufPtr, bufCap)
    bufCap = cap
    bufPtr = alloc(e, bufCap, 1)
  }

  const tipPtr = alloc(e, TIP_CAP, 1)

  function step(card, kind = EV_NONE, x = 0, y = 0, now = performance.now()) {
    const phase = e.gallery_present(handle, card.slot, BigInt(card.index), BigInt(card.theme), now)
    if (!phase) throw Error('Invalid gallery card')
    const byteLen = e.gallery_step(handle, kind, x, y) >>> 0
    if (!byteLen) throw Error('Gallery surface rejected frame')
    ensureBuffer(byteLen)
    const got = e.gallery_read(handle, bufPtr, bufCap) >>> 0
    if (got !== byteLen) throw Error('Gallery read returned short buffer')
    const frame = decodePacked(e, bufPtr, got)
    const tipLen = e.gallery_tooltip(handle, tipPtr, TIP_CAP) >>> 0
    const tip = tipLen > 0 && tipLen <= TIP_CAP
      ? decoder.decode(new Uint8Array(e.memory.buffer, tipPtr, tipLen))
      : ''
    return { frame, tip, animating: phase === 1 }
  }

  const { moveTip } = createTooltip(e)
  const keys = new Map([['ArrowLeft', 1], ['ArrowRight', 2], ['ArrowUp', 3], ['ArrowDown', 4]])

  const wasmReadyMs = performance.now() - t0
  const states = []
  let paintedCount = 0
  const firstPaintMs = []
  let firstRevealStart = 0
  let lastRevealEnd = 0

  function syncSize(state) {
    const cssW = state.plot.clientWidth
    if (cssW <= 0) return false
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.max(1, Math.round(cssW * dpr))
    const h = Math.max(1, Math.round(w * LOGICAL_H / LOGICAL_W))
    if (state.canvas.width !== w || state.canvas.height !== h) {
      state.canvas.width = w
      state.canvas.height = h
    }
    state.scale = w / LOGICAL_W
    return true
  }

  function renderState(state, kind = EV_NONE, x = 0, y = 0) {
    if (!syncSize(state)) return null
    const t = performance.now()
    const result = step(state, kind, x, y, t)
    const ctx = state.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, state.canvas.width, state.canvas.height)
    paintPacked(ctx, result.frame, state.scale, state.scale)
    const elapsed = performance.now() - t
    if (!state.painted) {
      state.painted = true
      firstPaintMs.push(elapsed)
    }
    paintedCount++
    return result
  }

  cards.forEach((article, domIndex) => {
    const plot = article.querySelector('.card-plot, .fig-plot')
    if (!plot) return
    plot.textContent = ''
    const canvas = document.createElement('canvas')
    canvas.className = 'card-canvas'
    // Transfer the static image label to the interactive surface.
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', plot.getAttribute('aria-label') || 'Chart')
    plot.removeAttribute('role')
    plot.removeAttribute('aria-label')
    canvas.tabIndex = 0
    const hint = document.createElement('span')
    hint.id = 'chart-keys-' + domIndex
    hint.className = 'hc-status'
    hint.textContent = 'Arrow keys move the cursor. Hold Shift for fine steps. Enter toggles a legend item. Escape hides the cursor.'
    canvas.setAttribute('aria-describedby', hint.id)
    const status = document.createElement('span')
    status.className = 'hc-status'
    status.setAttribute('role', 'status')
    const cursor = document.createElement('span')
    cursor.className = 'hc-cursor'
    cursor.hidden = true
    plot.append(canvas, hint, status, cursor)
    const ctx = canvas.getContext('2d', { alpha: false })
    const state = {
      index: Number(article.dataset.card ?? domIndex),
      article,
      plot,
      canvas,
      ctx,
      theme: Number(article.dataset.theme || 0),
      initialTheme: Number(article.dataset.altTheme ?? article.dataset.theme ?? 0),
      slot: domIndex,
      revealed: false,
      painted: false,
      scale: 1,
      pending: 0,
    }
    states.push(state)

    function point(ev) {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      const x = (ev.clientX - rect.left) * LOGICAL_W / rect.width
      const y = (ev.clientY - rect.top) * LOGICAL_H / rect.height
      return [x, y]
    }

    function dismiss() {
      if (state.pending) cancelAnimationFrame(state.pending)
      state.pending = 0
      cursor.hidden = true
      status.textContent = ''
      renderState(state, EV_MOVE, -1, -1)
      moveTip('', 0, 0)
    }
    canvas.addEventListener('blur', dismiss)
    canvas.addEventListener('focus', () => {
      if (!canvas.matches(':focus-visible')) return
      const rect = canvas.getBoundingClientRect()
      moveTip(hint.textContent, rect.left, rect.top + 10)
    })
    canvas.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const fine = Number(event.shiftKey)
      const activate = event.key === 'Enter' || event.key === ' '
      if (event.key === 'Escape') return dismiss()
      if (!activate && !keys.has(event.key)) return
      const position = e.gallery_cursor(handle, domIndex, keys.get(event.key) ?? 0, fine)
      const x = position & 65535, y = position >>> 16
      event.preventDefault()
      if (activate && event.repeat) return
      if (state.pending) cancelAnimationFrame(state.pending)
      state.pending = 0
      const rect = canvas.getBoundingClientRect()
      const dx = x * rect.width / LOGICAL_W, dy = y * rect.height / LOGICAL_H
      cursor.hidden = false
      cursor.style.left = (canvas.offsetLeft + dx) + 'px'
      cursor.style.top = (canvas.offsetTop + dy) + 'px'
      const result = renderState(state, activate ? EV_DOWN : EV_MOVE, x, y)
      if (!result) return
      const message = result.tip
      moveTip(message, rect.left + dx, rect.top + dy)
      status.textContent = message || ('Cursor ' + x + ', ' + y)
    })

    canvas.addEventListener('pointermove', ev => {
      cursor.hidden = true
      const pt = point(ev)
      if (!pt) return
      if (state.pending) cancelAnimationFrame(state.pending)
      state.pending = requestAnimationFrame(() => {
        state.pending = 0
        const res = renderState(state, EV_MOVE, pt[0], pt[1])
        if (res) moveTip(res.tip, ev.clientX, ev.clientY)
      })
    })

    canvas.addEventListener('pointerleave', dismiss)

    canvas.addEventListener('pointerdown', ev => {
      if (ev.button !== 0) return
      cursor.hidden = true
      const pt = point(ev)
      if (!pt) return
      const res = renderState(state, EV_DOWN, pt[0], pt[1])
      if (res) moveTip('', 0, 0)
    })
  })

  // Only watch plots that intersected before they had a usable width.
  const pendingSize = new ResizeObserver(entries => {
    for (const { target } of entries) {
      if (!target.clientWidth) continue
      pendingSize.unobserve(target)
      const state = states.find(s => s.plot === target)
      if (state) reveal(state)
    }
  })

  function reveal(state) {
    if (state.revealed) {
      if (!state.painted) renderState(state)
      return
    }
    state.theme = Number(state.article.dataset.theme || 0)
    const start = performance.now()
    if (!firstRevealStart) firstRevealStart = start
    function frame() {
      const result = renderState(state)
      if (!result) {
        pendingSize.observe(state.plot)
        return
      }
      if (result.animating) requestAnimationFrame(frame)
      else {
        state.revealed = true
        lastRevealEnd = performance.now()
      }
    }
    frame()
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const state = states.find(s => s.article === entry.target)
      if (!state) continue
      if (entry.isIntersecting) {
        reveal(state)
        observer.unobserve(entry.target)
      }
    }
  }, { rootMargin: '120px' })
  for (const state of states) observer.observe(state.article)

  let resizeTimer = 0
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      for (const state of states) {
        if (state.revealed) renderState(state)
      }
    }, 120)
  })

  const themeNames = ['Theme.blood()', 'Theme.blood_vault()', 'Theme.blood_paper()', 'Theme.light()']
  document.querySelectorAll('[data-gallery-theme]').forEach(btn => {
    btn.addEventListener('click', () => {
      const activeTheme = btn.dataset.galleryTheme
      document.querySelectorAll('[data-gallery-theme]').forEach(b => {
        b.classList.toggle('on', b === btn)
      })
      for (const state of states) {
        if (state.article.classList.contains('recipe')) continue
        const next = activeTheme === 'alternate'
          ? state.initialTheme
          : Number(activeTheme)
        state.article.dataset.theme = String(next)
        const figTheme = state.article.querySelector('.fig-theme')
        if (figTheme) figTheme.textContent = themeNames[next] || ''
        if (!state.revealed) continue
        state.theme = next
        renderState(state)
      }
    })
  })

  // Fetch Natural Earth 110m Europe GeoJSON once, load it into Wasm and repaint
  // any already-revealed Choropleth card (card 34). Falls back to the compact
  // built-in regions if the file is unavailable offline.
  const geoUrl = window.__HC_GEOJSON_URL || new URL('../europe-110m.geojson', import.meta.url)
  fetch(geoUrl).then(r => {
    if (!r.ok) throw Error(`HTTP ${r.status}`)
    return r.text()
  }).then(text => {
    if (loadGeojson(text) > 0) {
      for (const state of states) {
        if (state.revealed && state.index === 34) renderState(state)
      }
    }
  }).catch(err => {
    console.warn('Europe GeoJSON unavailable; using compact fallback:', err)
  })

  const round = v => Math.round(v * 100) / 100
  window.__galleryMetrics = {
    wasmReadyMs: round(wasmReadyMs),
    wasmInstances: 1,
    cards: states.length,
    get painted() { return paintedCount },
    get visibleCharts() { return firstPaintMs.length },
    get visibleRenderTotalMs() { return round(firstPaintMs.reduce((a, b) => a + b, 0)) },
    get avgMsPerChart() {
      return firstPaintMs.length ? round(firstPaintMs.reduce((a, b) => a + b, 0) / firstPaintMs.length) : 0
    },
    get revealWallMs() { return round(lastRevealEnd - firstRevealStart) },
  }
  document.documentElement.dataset.galleryReady = '1'
}

start().catch(err => {
  console.error('Gallery Wasm init failed:', err)
  document.documentElement.dataset.galleryError = String(err?.message || err)
})
