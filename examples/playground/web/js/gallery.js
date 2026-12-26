// Shared Wasm gallery bridge: one `surface.wasm` instance and one `ui.web.Surface`
// drive the 2 hero figures and all 34 gallery cards. Zero external JS dependencies, zero idle CPU.

import {
  ABI_VERSION, HEADER_WORDS, HEADER_BYTES, HEADER, STRIDE, EV, decodeWakeup,
} from './abi.js'
import { canvas2dRenderer, readRuns } from './render.js'

const LOGICAL_W = 420
const LOGICAL_H = 240
const TIP_CAP = 1024
const MAX_I32 = 0x7fffffff

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const encoder = new TextEncoder()

function msToNs(now) {
  const ns = Math.round(now * 1e6)
  return ns > 0 ? BigInt(Math.min(ns, Number.MAX_SAFE_INTEGER)) : 0n
}

function alloc(e, len, align = 16) {
  const ptr = e.blood_alloc(len, align) >>> 0
  if (!ptr || ptr + len > e.memory.buffer.byteLength) {
    throw Error(`Wasm allocation failed (${len} bytes)`)
  }
  return ptr
}

async function start() {
  const t0 = performance.now()
  const cards = Array.from(document.querySelectorAll('[data-card].card'))
  if (!cards.length) return

  const wasmUrl = new URL('../surface.wasm', import.meta.url)
  const bytes = await (await fetch(wasmUrl)).arrayBuffer()
  const { instance: { exports: e } } = await WebAssembly.instantiate(bytes, {})
  if (WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length) {
    throw Error('Unexpected Wasm imports')
  }
  e.__wasm_call_ctors?.()

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const handle = e.gallery_open(reduced ? 1 : 0)
  if (!handle) throw Error('Failed to open gallery surface')

  // Parse UTF-8 GeoJSON bytes inside Wasm (hemocharts.from_geojson) and store the
  // regions on the gallery's WebState slot; returns the number of parsed regions.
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

  const headerPtr = alloc(e, HEADER_BYTES)
  const tipPtr = alloc(e, TIP_CAP, 1)
  const planes = {}
  for (const [name, stride, fn] of [
    ['quads', STRIDE.quad, e.read_gallery_quads],
    ['tris', STRIDE.tri, e.read_gallery_tris],
    ['icons', STRIDE.icon, e.read_gallery_icons],
    ['runs', STRIDE.run, e.read_gallery_runs],
    ['glyphs', STRIDE.glyph, e.read_gallery_glyphs],
    ['strokes', STRIDE.stroke, e.read_gallery_strokes],
    ['images', STRIDE.image, e.read_gallery_images],
    ['clips', STRIDE.clip, e.read_gallery_clips],
    ['text', 1, e.read_gallery_text],
    ['controls', STRIDE.control, e.read_gallery_controls],
    ['names', 1, e.read_gallery_names],
    ['surfaces', STRIDE.surface, e.read_gallery_surfaces],
  ]) {
    planes[name] = { stride, fn, ptr: 0, cap: 0 }
  }

  function pull(plane, count) {
    if (count <= 0) return 0
    if (count > plane.cap) {
      let next = plane.cap || 16
      while (next < count) next *= 2
      let len = next * plane.stride
      if (len > MAX_I32) {
        next = count
        len = count * plane.stride
      }
      if (plane.ptr) e.blood_free(plane.ptr, plane.cap * plane.stride)
      plane.ptr = alloc(e, len)
      plane.cap = next
    }
    const got = plane.fn(handle, plane.ptr, plane.cap) >>> 0
    return got > plane.cap ? 0 : Math.min(got, count)
  }

  function step(card, kind = 0, a = 0, b = 0, now = performance.now()) {
    e.gallery_select(
      handle, BigInt(card.index), BigInt(card.theme), BigInt(card.hidden),
      Math.round(card.reveal * 1000),
    )
    const ok = e.gallery_step(handle, msToNs(now), kind, 0, a, b, headerPtr, HEADER_WORDS)
    if (!ok) throw Error('Gallery surface rejected frame')
    const hv = new DataView(e.memory.buffer, headerPtr, HEADER_BYTES)
    if (hv.getUint32(HEADER.abi, true) !== ABI_VERSION) throw Error('Unsupported gallery ABI')
    // Snapshot header counts before any pull() can grow/detach Wasm linear memory.
    const want = {
      quads: hv.getUint32(HEADER.quads, true),
      tris: hv.getUint32(HEADER.tris, true),
      icons: hv.getUint32(HEADER.icons, true),
      runs: hv.getUint32(HEADER.runs, true),
      glyphs: hv.getUint32(HEADER.glyphs, true),
      strokes: hv.getUint32(HEADER.strokes, true),
      images: hv.getUint32(HEADER.images, true),
      clips: hv.getUint32(HEADER.clips, true),
      text: hv.getUint32(HEADER.textBytes, true),
      flags: hv.getUint32(HEADER.flags, true),
      deadlineNs: hv.getBigUint64(HEADER.deadlineNs, true),
    }
    const nq = pull(planes.quads, want.quads)
    const nt = pull(planes.tris, want.tris)
    const ni = pull(planes.icons, want.icons)
    const nr = pull(planes.runs, want.runs)
    const ng = pull(planes.glyphs, want.glyphs)
    const ns = pull(planes.strokes, want.strokes)
    const nim = pull(planes.images, want.images)
    const nc = pull(planes.clips, want.clips)
    const ntext = pull(planes.text, want.text)
    const buf = e.memory.buffer
    const clips = new Uint8Array(buf, planes.clips.ptr, nc * STRIDE.clip)
    const frame = {
      count: nq,
      quads: new Uint8Array(buf, planes.quads.ptr, nq * STRIDE.quad),
      triCount: nt, tris: new Uint8Array(buf, planes.tris.ptr, nt * STRIDE.tri),
      iconCount: ni, icons: new Uint8Array(buf, planes.icons.ptr, ni * STRIDE.icon),
      glyphCount: ng, glyphs: new Uint8Array(buf, planes.glyphs.ptr, ng * STRIDE.glyph),
      strokeCount: ns, strokes: new Uint8Array(buf, planes.strokes.ptr, ns * STRIDE.stroke),
      imageCount: nim, images: new Uint8Array(buf, planes.images.ptr, nim * STRIDE.image),
      clipCount: nc, clips,
      textBytes: ntext, text: new Uint8Array(buf, planes.text.ptr, ntext),
      runs: readRuns(buf, planes.runs.ptr, nr, planes.text.ptr, ntext, clips, nc),
      wakeup: decodeWakeup(want.flags, want.deadlineNs),
    }
    const tipLen = e.gallery_tooltip(handle, tipPtr, TIP_CAP) >>> 0
    const tip = tipLen > 0 && tipLen <= TIP_CAP
      ? decoder.decode(new Uint8Array(e.memory.buffer, tipPtr, tipLen))
      : ''
    return { frame, tip, hidden: Number(e.gallery_hidden(handle)) }
  }

  const tipEl = document.createElement('div')
  tipEl.className = 'hc-tip'
  document.body.appendChild(tipEl)

  function moveTip(text, clientX, clientY) {
    if (!text) {
      tipEl.style.display = 'none'
      return
    }
    if (tipEl.textContent !== text) tipEl.textContent = text
    tipEl.style.display = 'block'
    tipEl.style.left = Math.min(clientX + 12, window.innerWidth - tipEl.offsetWidth - 8) + 'px'
    tipEl.style.top = Math.max(clientY - tipEl.offsetHeight - 8, 8) + 'px'
  }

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

  function renderState(state, kind = 0, a = 0, b = 0, clientX = 0, clientY = 0) {
    if (!syncSize(state)) return null
    const t = performance.now()
    const result = step(state, kind, a, b, t)
    state.hidden = result.hidden
    state.draw(result.frame, LOGICAL_W, LOGICAL_H, state.scale)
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
    const [, draw] = canvas2dRenderer(canvas)
    const state = {
      index: Number(article.dataset.card ?? domIndex),
      article,
      plot,
      canvas,
      draw,
      theme: Number(article.dataset.theme || 0),
      hidden: 0,
      reveal: reduced ? 1 : 0,
      revealed: false,
      painted: false,
      scale: 1,
      pending: 0,
    }
    states.push(state)

    function point(e) {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      const x = (e.clientX - rect.left) * LOGICAL_W / rect.width
      const y = (e.clientY - rect.top) * LOGICAL_H / rect.height
      return [Math.round(x * 16), Math.round(y * 16)]
    }

    let x = LOGICAL_W / 2, y = LOGICAL_H / 2
    function dismiss() {
      if (state.pending) cancelAnimationFrame(state.pending)
      state.pending = 0
      cursor.hidden = true
      status.textContent = ''
      renderState(state, EV.move, -16, -16)
      moveTip('', 0, 0)
    }
    canvas.addEventListener('blur', dismiss)
    canvas.addEventListener('focus', () => {
      if (!canvas.matches(':focus-visible')) return
      const rect = canvas.getBoundingClientRect()
      moveTip(hint.textContent, rect.left, rect.top + 10)
    })
    canvas.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const step = e.shiftKey ? 1 : 8
      const activate = e.key === 'Enter' || e.key === ' '
      switch (e.key) {
        case 'ArrowLeft': x = Math.max(0, x - step); break
        case 'ArrowRight': x = Math.min(LOGICAL_W, x + step); break
        case 'ArrowUp': y = Math.max(0, y - step); break
        case 'ArrowDown': y = Math.min(LOGICAL_H, y + step); break
        case 'Escape': dismiss(); return
        default: if (!activate) return
      }
      e.preventDefault()
      if (activate && e.repeat) return
      if (state.pending) cancelAnimationFrame(state.pending)
      state.pending = 0
      const rect = canvas.getBoundingClientRect()
      const dx = x * rect.width / LOGICAL_W, dy = y * rect.height / LOGICAL_H
      cursor.hidden = false
      cursor.style.left = (canvas.offsetLeft + dx) + 'px'
      cursor.style.top = (canvas.offsetTop + dy) + 'px'
      const before = state.hidden
      const result = renderState(state, activate ? EV.down : EV.move, x * 16, y * 16)
      if (!result) return
      const change = before ^ state.hidden
      const message = change ? (change & state.hidden ? 'Series hidden' : 'Series shown') : result.tip
      moveTip(message, rect.left + dx, rect.top + dy)
      status.textContent = message || ('Cursor ' + x + ', ' + y)
    })

    canvas.addEventListener('pointermove', e => {
      cursor.hidden = true
      const pt = point(e)
      if (!pt) return
      if (state.pending) cancelAnimationFrame(state.pending)
      state.pending = requestAnimationFrame(() => {
        state.pending = 0
        const res = renderState(state, EV.move, pt[0], pt[1])
        if (res) moveTip(res.tip, e.clientX, e.clientY)
      })
    })

    canvas.addEventListener('pointerleave', dismiss)

    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return
      cursor.hidden = true
      const pt = point(e)
      if (!pt) return
      const res = renderState(state, EV.down, pt[0], pt[1])
      if (res) moveTip('', 0, 0)
    })
  })

  function reveal(state) {
    if (state.revealed) {
      if (!state.painted) renderState(state)
      return
    }
    state.theme = Number(state.article.dataset.theme || 0)
    const start = performance.now()
    if (!firstRevealStart) firstRevealStart = start
    if (reduced) {
      state.reveal = 1
      state.revealed = true
      renderState(state)
      lastRevealEnd = performance.now()
      return
    }
    const duration = 320
    function frame(now) {
      const t = Math.min(1, (now - start) / duration)
      state.reveal = t
      renderState(state)
      if (t < 1) {
        requestAnimationFrame(frame)
      } else {
        state.revealed = true
        state.reveal = 1
        lastRevealEnd = performance.now()
      }
    }
    requestAnimationFrame(frame)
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
        const next = activeTheme === 'alternate'
          ? Number(state.article.dataset.altTheme || state.article.dataset.theme || 0)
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
