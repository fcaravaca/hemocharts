import { createTooltip } from './tooltip.js'
import { loadWasm, alloc, decodePacked, paintPacked, resizeCanvas } from './canvas_host.js'
import { startStream } from './stream.js'

// Live European Edge Observability Dashboard: 6 cross-filtered hemocharts
// views computed in Blood Wasm (`dash_*` exports on surface.wasm) and painted
// onto Canvas 2D with zero external charting libraries.

const PANELS = [
  { slot: 0, id: 'dash-latency', w: 760, h: 310, sweep: true, filter: null },
  { slot: 1, id: 'dash-services', w: 420, h: 310, sweep: false, filter: 'service' },
  { slot: 2, id: 'dash-map', w: 580, h: 340, sweep: false, filter: 'country' },
  { slot: 3, id: 'dash-heatmap', w: 580, h: 340, sweep: false, filter: null },
  { slot: 4, id: 'dash-violin', w: 480, h: 300, sweep: false, filter: 'service' },
  { slot: 5, id: 'dash-graph', w: 680, h: 300, sweep: false, filter: 'service' },
]

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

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

  const e = await loadWasm()

  startStream(e)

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

  const { moveTip, hideTip } = createTooltip(e)

  const actions = { range: 1, theme: 2, metric: 3, layout: 4, service: 5, country: 6, reset: 7 }
  const controls = [
    ['data-dash-range', 'range'], ['data-dash-theme-btn', 'theme'],
    ['data-svc-metric', 'metric'], ['data-graph-layout', 'layout'],
  ]
  let crosshairX = null


  const views = PANELS.map(cfg => {
    const canvas = document.getElementById(cfg.id)
    const ctx = canvas.getContext('2d', { alpha: false })
    const back = cfg.sweep ? document.createElement('canvas') : null
    const backCtx = back ? back.getContext('2d', { alpha: false }) : null
    return { ...cfg, canvas, ctx, back, backCtx, sx: 1, sy: 1 }
  })

  function resizeView(v) {
    const [sx, sy] = resizeCanvas(v.canvas, v.w, v.h)
    if (v.back && (v.back.width !== v.canvas.width || v.back.height !== v.canvas.height)) {
      v.back.width = v.canvas.width
      v.back.height = v.canvas.height
    }
    v.sx = sx
    v.sy = sy
    return [sx, sy]
  }

  function paintView(v) {
    const [sx, sy] = resizeView(v)
    const len = e.dash_read_frame(handle, v.slot, bufPtr, bufCap) >>> 0
    if (!len) return
    const frame = decodePacked(e, bufPtr, len)
    const targetCtx = v.backCtx || v.ctx
    targetCtx.setTransform(1, 0, 0, 1, 0, 0)
    targetCtx.clearRect(0, 0, v.canvas.width, v.canvas.height)
    paintPacked(targetCtx, frame, sx, sy)
    if (v.back) drawLatencyOverlay(v)
  }

  function drawLatencyOverlay(v) {
    v.ctx.setTransform(1, 0, 0, 1, 0, 0)
    v.ctx.drawImage(v.back, 0, 0)
    if (crosshairX === null) return
    const px = crosshairX * v.sx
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
    for (const [attr, key] of controls) {
      for (const button of document.querySelectorAll('[' + attr + ']')) {
        const active = Number(button.getAttribute(attr)) === info[key]
        button.classList.toggle('on', active)
        button.setAttribute('aria-pressed', String(active))
        if (active && key === 'theme') shell.dataset.dashTheme = button.dataset.themeName
      }
    }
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
    if (svcPill) svcPill.dataset.active = info.serviceId >= 0 ? '1' : '0'
    if (ctyPill) ctyPill.dataset.active = info.countryId >= 0 ? '1' : '0'
    if (clearSvcBtn) clearSvcBtn.hidden = info.serviceId < 0
    if (clearCtyBtn) clearCtyBtn.hidden = info.countryId < 0
    if (regionsEl) regionsEl.textContent = `${info.regions} regions`
    statusEl.textContent = `Active slice: ${info.service} · ${info.country} · click any service bar, violin group, country, or mesh node to cross-filter`
  }

  function refresh(action, value = -1) {
    const t0 = performance.now()
    if (action && e.dash_action(handle, action, value) === 0) return
    const us = (performance.now() - t0) * 1000
    hideTip()
    crosshairX = null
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
        crosshairX = hit.id < 0 ? null : e.dash_crosshair(handle)
        drawLatencyOverlay(v)
      }
      moveTip(hit.text, ev.clientX, ev.clientY)
    })

    v.canvas.addEventListener('pointerleave', () => {
      if (v.sweep) {
        crosshairX = null
        drawLatencyOverlay(v)
      }
      hideTip()
    })

    if (v.filter) {
      v.canvas.addEventListener('click', ev => {
        const hit = pickAt(v, ev)
        if (hit.id < 0) return
        refresh(actions[v.filter], hit.id)
      })
    }
  }

  for (const [attr, key] of controls) {
    for (const button of document.querySelectorAll('[' + attr + ']')) {
      button.addEventListener('click', () => refresh(actions[key], Number(button.getAttribute(attr))))
    }
  }
  clearSvcBtn?.addEventListener('click', () => refresh(actions.service))
  clearCtyBtn?.addEventListener('click', () => refresh(actions.country))
  resetBtn?.addEventListener('click', () => refresh(actions.reset))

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
