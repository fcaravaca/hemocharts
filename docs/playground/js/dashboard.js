// Live European Edge Observability Dashboard: 6 cross-filtered hemocharts
// views computed in Blood Wasm (`dash_*` exports on surface.wasm) and painted
// onto Canvas 2D with zero external charting libraries.

const FP = 1024
const MAGIC = 0x4843424e

const PANELS = [
  { slot: 0, id: 'dash-latency', w: 760, h: 310, sweep: true, filter: null },
  { slot: 1, id: 'dash-services', w: 420, h: 310, sweep: false, filter: 'service' },
  { slot: 2, id: 'dash-map', w: 580, h: 340, sweep: false, filter: 'country' },
  { slot: 3, id: 'dash-heatmap', w: 580, h: 340, sweep: false, filter: null },
  { slot: 4, id: 'dash-violin', w: 480, h: 300, sweep: false, filter: 'service' },
  { slot: 5, id: 'dash-graph', w: 680, h: 300, sweep: false, filter: 'service' },
]

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

function alloc(e, len, align = 16) {
  const ptr = e.blood_alloc(len, align) >>> 0
  if (!ptr || ptr + len > e.memory.buffer.byteLength) {
    throw Error(`Wasm allocation failed (${len} bytes)`)
  }
  return ptr
}

function paintRectPattern(ctx, x, y, w, h, pat, ink, scale) {
  if (!pat || !ink || w <= 1 || h <= 1) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const step = Math.max(4, scale > 0 ? scale : 6)
  if (pat === 1 || pat === 17) {
    ctx.fillStyle = ink
    const horiz = pat === 17
    for (let gy = y + step * 0.5; gy < y + h; gy += step) {
      for (let gx = x + step * 0.5; gx < x + w; gx += step) {
        const t = horiz ? (gx - x) / Math.max(1, w) : (gy - y) / Math.max(1, h)
        const r = Math.max(0.6, step * 0.34 * (0.25 + 0.75 * t))
        ctx.beginPath()
        ctx.arc(gx, gy, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (pat === 4 || pat === 5) {
    ctx.strokeStyle = ink
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let d = -h; d < w + h; d += step) {
      ctx.moveTo(x + d, y)
      ctx.lineTo(x + d - h, y + h)
    }
    if (pat === 5) {
      for (let d = -h; d < w + h; d += step) {
        ctx.moveTo(x + d, y)
        ctx.lineTo(x + d + h, y + h)
      }
    }
    ctx.stroke()
  }
  ctx.restore()
}

function paintPacked(ctx, dv, primCount, strings, polyBase, sx, sy) {
  ctx.save()
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
  ctx.lineJoin = 'round'
  for (let i = 0; i < primCount; i++) {
    const base = 72 + i * 48
    const uAt = slot => dv.getUint32(base + slot * 4, true)
    const fAt = slot => dv.getInt32(base + slot * 4, true) / FP
    const kind = uAt(0)
    if (kind === 0) {
      ctx.strokeStyle = strings[uAt(5)] || '#343230'
      ctx.lineWidth = Math.max(0.25, fAt(6))
      ctx.beginPath()
      ctx.moveTo(fAt(1), fAt(2))
      ctx.lineTo(fAt(3), fAt(4))
      ctx.stroke()
    } else if (kind === 1) {
      const x = fAt(1), y = fAt(2), w = fAt(3), h = fAt(4)
      const fill = strings[uAt(5)] || ''
      if (fill) {
        ctx.fillStyle = fill
        ctx.fillRect(x, y, w, h)
      }
      const pat = uAt(9)
      if (pat) {
        paintRectPattern(ctx, x, y, w, h, pat, strings[uAt(10)] || '#090909', fAt(11))
      }
      const stroke = strings[uAt(6)] || ''
      if (stroke && fAt(7) > 0) {
        ctx.strokeStyle = stroke
        ctx.lineWidth = fAt(7)
        ctx.strokeRect(x, y, w, h)
      }
    } else if (kind === 2) {
      const size = fAt(4)
      ctx.font = `${size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
      ctx.fillStyle = strings[uAt(5)] || '#e3e1dd'
      ctx.textAlign = ['left', 'center', 'right'][uAt(6)] || 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(strings[uAt(3)] || '', fAt(1), fAt(2))
    } else if (kind === 3) {
      ctx.fillStyle = strings[uAt(4)] || '#ff4057'
      ctx.beginPath()
      ctx.arc(fAt(1), fAt(2), Math.max(0.1, fAt(3)), 0, Math.PI * 2)
      ctx.fill()
    } else if (kind === 4) {
      const cx = fAt(1), cy = fAt(2), inner = fAt(3), outer = fAt(4)
      ctx.fillStyle = strings[uAt(7)] || '#ff4057'
      ctx.beginPath()
      ctx.arc(cx, cy, outer, fAt(5), fAt(6), false)
      ctx.arc(cx, cy, inner, fAt(6), fAt(5), true)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 5) {
      const off = uAt(1) * 2, count = uAt(2)
      ctx.fillStyle = strings[uAt(3)] || '#ff4057'
      ctx.beginPath()
      for (let j = 0; j < count; j++) {
        const x = dv.getInt32(polyBase + (off + j * 2) * 4, true) / FP
        const y = dv.getInt32(polyBase + (off + j * 2 + 1) * 4, true) / FP
        if (j === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.restore()
}

function decodePacked(e, ptr, len) {
  const dv = new DataView(e.memory.buffer, ptr, len)
  if (dv.getUint32(0, true) !== MAGIC) throw Error('Invalid packed frame magic')
  const primCount = dv.getUint32(12, true)
  const polyBase = 72 + primCount * 48
  const stringOffset = dv.getUint32(32, true)
  const stringBytes = dv.getUint32(36, true)
  const strings = []
  let p = stringOffset
  const end = stringOffset + stringBytes
  while (p < end) {
    const slen = dv.getUint32(p, true)
    p += 4
    strings.push(decoder.decode(new Uint8Array(e.memory.buffer, ptr + p, slen)))
    p += slen
  }
  return { dv, primCount, strings, polyBase }
}

async function start() {
  const shell = document.getElementById('dash-shell')
  const statusEl = document.getElementById('dash-status')
  const usEl = document.querySelector('[data-dash-us]')
  const p50El = document.querySelector('[data-kpi-p50]')
  const p95El = document.querySelector('[data-kpi-p95]')
  const dp95El = document.querySelector('[data-kpi-dp95]')
  const sloEl = document.querySelector('[data-kpi-slo]')
  const rpsEl = document.querySelector('[data-kpi-rps]')
  const drpsEl = document.querySelector('[data-kpi-drps]')
  const errEl = document.querySelector('[data-kpi-err]')
  const svcPill = document.getElementById('dash-svc-pill')
  const ctyPill = document.getElementById('dash-cty-pill')
  const svcLabel = document.querySelector('[data-dash-svc-label]')
  const ctyLabel = document.querySelector('[data-dash-cty-label]')
  const clearSvcBtn = document.getElementById('dash-clear-svc')
  const clearCtyBtn = document.getElementById('dash-clear-cty')
  const resetBtn = document.getElementById('dash-reset')
  const regionsEl = document.querySelector('[data-dash-regions]')
  if (!shell || !statusEl) return

  const wasmUrl = new URL('../surface.wasm', import.meta.url)
  const bytes = await (await fetch(wasmUrl)).arrayBuffer()
  const { instance: { exports: e } } = await WebAssembly.instantiate(bytes, {})
  e.__wasm_call_ctors?.()

  const handle = e.dash_open()
  if (!handle) throw Error('dash_open failed')

  let bufPtr = 0
  let bufCap = 0
  function ensureBuffer(need) {
    if (need <= bufCap) return
    const cap = Math.max(need, bufCap * 2, 512 * 1024)
    if (bufPtr) e.blood_free(bufPtr, bufCap)
    bufCap = cap
    bufPtr = alloc(e, bufCap, 1)
  }
  ensureBuffer(512 * 1024)

  const tipEl = document.createElement('div')
  tipEl.className = 'hc-tip'
  document.body.appendChild(tipEl)

  function hideTip() {
    tipEl.style.display = 'none'
  }
  function moveTip(text, clientX, clientY) {
    if (!text) {
      hideTip()
      return
    }
    if (tipEl.textContent !== text) tipEl.textContent = text
    tipEl.style.display = 'block'
    tipEl.style.left = Math.min(clientX + 12, window.innerWidth - tipEl.offsetWidth - 8) + 'px'
    tipEl.style.top = Math.max(clientY - 30, 8) + 'px'
  }

  const state = {
    range: 0,
    theme: 0,
    service: -1,
    country: -1,
    svcMetric: 0,
    graphLayout: 0,
    crosshairX: null,
  }

  const views = PANELS.map(cfg => {
    const canvas = document.getElementById(cfg.id)
    const ctx = canvas.getContext('2d', { alpha: false })
    const back = cfg.sweep ? document.createElement('canvas') : null
    const backCtx = back ? back.getContext('2d', { alpha: false }) : null
    return { ...cfg, canvas, ctx, back, backCtx, sx: 1, sy: 1 }
  })

  function resizeView(v) {
    const rect = v.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return [1, 1]
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const cw = Math.round(rect.width * dpr)
    const ch = Math.round(rect.height * dpr)
    if (v.canvas.width !== cw || v.canvas.height !== ch) {
      v.canvas.width = cw
      v.canvas.height = ch
    }
    if (v.back && (v.back.width !== cw || v.back.height !== ch)) {
      v.back.width = cw
      v.back.height = ch
    }
    v.sx = cw / v.w
    v.sy = ch / v.h
    return [v.sx, v.sy]
  }

  function paintView(v) {
    const [sx, sy] = resizeView(v)
    const len = e.dash_read_frame(handle, v.slot, bufPtr, bufCap) >>> 0
    if (!len) return
    const frame = decodePacked(e, bufPtr, len)
    const targetCtx = v.backCtx || v.ctx
    targetCtx.setTransform(1, 0, 0, 1, 0, 0)
    targetCtx.clearRect(0, 0, v.canvas.width, v.canvas.height)
    paintPacked(targetCtx, frame.dv, frame.primCount, frame.strings, frame.polyBase, sx, sy)
    if (v.back) drawLatencyOverlay(v)
  }

  function drawLatencyOverlay(v) {
    v.ctx.setTransform(1, 0, 0, 1, 0, 0)
    v.ctx.drawImage(v.back, 0, 0)
    if (state.crosshairX === null) return
    const px = state.crosshairX * v.sx
    v.ctx.save()
    v.ctx.strokeStyle = 'rgba(255, 64, 87, 0.72)'
    v.ctx.lineWidth = Math.max(1, v.sx)
    v.ctx.setLineDash([4 * v.sx, 3 * v.sx])
    v.ctx.beginPath()
    v.ctx.moveTo(px, 14 * v.sy)
    v.ctx.lineTo(px, (v.h - 24) * v.sy)
    v.ctx.stroke()
    v.ctx.restore()
  }

  function updateSummary() {
    const n = e.dash_read_summary(handle, bufPtr, bufCap) >>> 0
    if (!n) return
    const info = JSON.parse(decoder.decode(new Uint8Array(e.memory.buffer, bufPtr, n)))
    if (p50El) p50El.textContent = info.p50
    if (p95El) p95El.textContent = info.p95
    if (dp95El) dp95El.textContent = info.dp95
    if (sloEl) {
      sloEl.textContent = info.slo
      sloEl.classList.toggle('warn', info.slo !== 'Within SLO')
    }
    if (rpsEl) rpsEl.textContent = Number(info.rps).toLocaleString()
    if (drpsEl) drpsEl.textContent = info.drps
    if (errEl) errEl.textContent = info.err
    if (svcLabel) svcLabel.textContent = info.service
    if (ctyLabel) ctyLabel.textContent = info.country
    if (svcPill) svcPill.dataset.active = state.service >= 0 ? '1' : '0'
    if (ctyPill) ctyPill.dataset.active = state.country >= 0 ? '1' : '0'
    if (clearSvcBtn) clearSvcBtn.hidden = state.service < 0
    if (clearCtyBtn) clearCtyBtn.hidden = state.country < 0
    if (regionsEl) regionsEl.textContent = `${info.regions} regions`
    statusEl.textContent = `Active slice: ${info.service} · ${info.country} · click any service bar, violin group, country, or mesh node to cross-filter`
  }

  function refresh() {
    hideTip()
    state.crosshairX = null
    const t0 = performance.now()
    e.dash_update(handle, state.range, state.theme, state.service, state.country, state.svcMetric, state.graphLayout)
    const us = (performance.now() - t0) * 1000
    if (usEl) usEl.textContent = us.toFixed(0)
    for (const v of views) paintView(v)
    updateSummary()
  }

  function logicalPoint(v, ev) {
    const rect = v.canvas.getBoundingClientRect()
    const x = Math.max(0, Math.min(v.w, (ev.clientX - rect.left) * v.w / rect.width))
    const y = Math.max(0, Math.min(v.h, (ev.clientY - rect.top) * v.h / rect.height))
    return { x, y }
  }

  function pickAt(v, ev) {
    const p = logicalPoint(v, ev)
    const tipCap = 256
    new Uint8Array(e.memory.buffer, bufPtr, tipCap).fill(0)
    const id = e.dash_pick(handle, v.slot, p.x, p.y, bufPtr, tipCap)
    const bytesView = new Uint8Array(e.memory.buffer, bufPtr, tipCap)
    let len = bytesView.indexOf(0)
    if (len < 0) len = tipCap
    const text = len > 0 ? decoder.decode(bytesView.subarray(0, len)) : ''
    return { id, text }
  }

  for (const v of views) {
    v.canvas.addEventListener('pointermove', ev => {
      const hit = pickAt(v, ev)
      if (v.sweep) {
        if (hit.id >= 0 && hit.text.includes('|')) {
          const sep = hit.text.indexOf('|')
          state.crosshairX = parseFloat(hit.text.slice(0, sep))
          drawLatencyOverlay(v)
          moveTip(hit.text.slice(sep + 1), ev.clientX, ev.clientY)
        } else {
          if (state.crosshairX !== null) {
            state.crosshairX = null
            drawLatencyOverlay(v)
          }
          hideTip()
        }
      } else {
        moveTip(hit.text, ev.clientX, ev.clientY)
      }
    })

    v.canvas.addEventListener('pointerleave', () => {
      if (v.sweep && state.crosshairX !== null) {
        state.crosshairX = null
        drawLatencyOverlay(v)
      }
      hideTip()
    })

    if (v.filter) {
      v.canvas.addEventListener('click', ev => {
        const hit = pickAt(v, ev)
        if (hit.id < 0) return
        if (v.filter === 'service') {
          state.service = state.service === hit.id ? -1 : hit.id
        } else if (v.filter === 'country') {
          state.country = state.country === hit.id ? -1 : hit.id
        }
        refresh()
      })
    }
  }

  document.querySelectorAll('[data-dash-range]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.range = parseInt(btn.dataset.dashRange, 10) || 0
      document.querySelectorAll('[data-dash-range]').forEach(b => {
        const on = b === btn
        b.classList.toggle('on', on)
        b.setAttribute('aria-pressed', on ? 'true' : 'false')
      })
      refresh()
    })
  })

  document.querySelectorAll('[data-dash-theme-btn]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.theme = parseInt(btn.dataset.dashThemeBtn, 10) || 0
      shell.dataset.dashTheme = btn.dataset.themeName || 'ink'
      document.querySelectorAll('[data-dash-theme-btn]').forEach(b => {
        const on = b === btn
        b.classList.toggle('on', on)
        b.setAttribute('aria-pressed', on ? 'true' : 'false')
      })
      refresh()
    })
  })

  document.querySelectorAll('[data-svc-metric]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.svcMetric = parseInt(btn.dataset.svcMetric, 10) || 0
      document.querySelectorAll('[data-svc-metric]').forEach(b => b.classList.toggle('on', b === btn))
      refresh()
    })
  })

  document.querySelectorAll('[data-graph-layout]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.graphLayout = parseInt(btn.dataset.graphLayout, 10) || 0
      document.querySelectorAll('[data-graph-layout]').forEach(b => b.classList.toggle('on', b === btn))
      refresh()
    })
  })

  clearSvcBtn?.addEventListener('click', () => {
    state.service = -1
    refresh()
  })
  clearCtyBtn?.addEventListener('click', () => {
    state.country = -1
    refresh()
  })
  resetBtn?.addEventListener('click', () => {
    state.range = 0
    state.service = -1
    state.country = -1
    state.svcMetric = 0
    state.graphLayout = 0
    document.querySelectorAll('[data-dash-range]').forEach(b => {
      const on = b.dataset.dashRange === '0'
      b.classList.toggle('on', on)
      b.setAttribute('aria-pressed', on ? 'true' : 'false')
    })
    document.querySelectorAll('[data-svc-metric]').forEach(b => b.classList.toggle('on', b.dataset.svcMetric === '0'))
    document.querySelectorAll('[data-graph-layout]').forEach(b => b.classList.toggle('on', b.dataset.graphLayout === '0'))
    refresh()
  })

  refresh()

  const geoUrl = window.__HC_GEOJSON_URL || './playground/europe-110m.geojson'
  fetch(geoUrl)
    .then(r => (r.ok ? r.arrayBuffer() : null))
    .then(ab => {
      if (!ab || !ab.byteLength) return
      const u8 = new Uint8Array(ab)
      const ptr = alloc(e, u8.length, 1)
      new Uint8Array(e.memory.buffer, ptr, u8.length).set(u8)
      const count = e.dash_load_geojson(handle, ptr, u8.length) >>> 0
      e.blood_free(ptr, u8.length)
      if (count > 0) refresh()
    })
    .catch(() => {})

  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      for (const v of views) paintView(v)
    })
    for (const v of views) ro.observe(v.canvas)
  }

  document.documentElement.dataset.dashReady = '1'
}

start().catch(err => {
  console.error('Dashboard init failed:', err)
  const statusEl = document.getElementById('dash-status')
  if (statusEl) statusEl.textContent = `Initialization failed: ${err?.message || err}`
  document.documentElement.dataset.dashError = String(err?.message || err)
})
