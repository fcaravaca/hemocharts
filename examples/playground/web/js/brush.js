import { createTooltip } from './tooltip.js'
import { loadWasm, alloc, decodePacked, paintPacked, resizeCanvas } from './canvas_host.js'

// Brush + Linked Views: drag a rectangle on the left scatter canvas and watch
// the right histogram rebuild in Blood Wasm on every pointermove; hover any
// histogram bar for an exact hemocharts.hit_test tooltip.
//
// Wasm side: hemocharts.select_rect(frame, x0, y0, x1, y1) filters the 2,000
// selectable point hits, then hemocharts.histogram + hemocharts.layout rebuild
// the linked Y-value distribution. Both Frames use the packed display-list
// format shared with benchmark.js (72-byte header, 12 u32 slots per Prim).

const LOGICAL_W = 560
const LOGICAL_H = 340
const POINTS = 2000

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

async function start() {
  const scatter = document.getElementById('brush-scatter')
  const hist = document.getElementById('brush-hist')
  const selectedEl = document.querySelector('[data-brush-selected]')
  const usEl = document.querySelector('[data-brush-us]')
  const statusEl = document.getElementById('brush-status')
  const clearBtn = document.getElementById('brush-clear')
  if (!scatter || !hist || !selectedEl || !usEl || !clearBtn) return

  const e = await loadWasm()

  const handle = e.brush_open()
  if (!handle) throw Error('brush_open failed')

  let bufPtr = 0
  let bufCap = 0
  function ensureBuffer(need) {
    if (need <= bufCap) return
    const cap = Math.max(need, bufCap * 2, 64 * 1024)
    if (bufPtr) e.blood_free(bufPtr, bufCap)
    bufCap = cap
    bufPtr = alloc(e, bufCap, 1)
  }

  const { moveTip, hideTip } = createTooltip(e)

  const scatterCtx = scatter.getContext('2d', { alpha: false })
  const histCtx = hist.getContext('2d', { alpha: false })
  const scene = document.createElement('canvas')
  const sceneCtx = scene.getContext('2d', { alpha: false })
  let box = null
  const bounds = alloc(e, 32, 8)

  function paintScene() {
    const [sx, sy] = resizeCanvas(scatter, LOGICAL_W, LOGICAL_H)
    if (scene.width !== scatter.width || scene.height !== scatter.height) {
      scene.width = scatter.width
      scene.height = scatter.height
    }
    const len = e.brush_read_scatter(handle, bufPtr, bufCap)
    if (!len) throw Error('brush_read_scatter failed')
    const frame = decodePacked(e, bufPtr, len)
    sceneCtx.setTransform(1, 0, 0, 1, 0, 0)
    sceneCtx.clearRect(0, 0, scene.width, scene.height)
    paintPacked(sceneCtx, frame, sx, sy, { lineJoin: 'miter' })
  }

  function drawScatter() {
    scatterCtx.setTransform(1, 0, 0, 1, 0, 0)
    scatterCtx.drawImage(scene, 0, 0)
    if (!box) return
    const [sx, sy] = resizeCanvas(scatter, LOGICAL_W, LOGICAL_H)
    const x = box[0] * sx, y = box[1] * sy
    const w = box[2] * sx, h = box[3] * sy
    scatterCtx.save()
    scatterCtx.fillStyle = 'rgba(255, 64, 87, 0.16)'
    scatterCtx.fillRect(x, y, w, h)
    scatterCtx.strokeStyle = '#ff4057'
    scatterCtx.lineWidth = 1.5
    scatterCtx.setLineDash([5, 3])
    scatterCtx.strokeRect(x, y, w, h)
    scatterCtx.restore()
  }

  function paintHistogram() {
    hideTip()
    const [sx, sy] = resizeCanvas(hist, LOGICAL_W, LOGICAL_H)
    const len = e.brush_read_hist(handle, bufPtr, bufCap)
    if (!len) throw Error('brush_read_hist failed')
    const frame = decodePacked(e, bufPtr, len)
    histCtx.setTransform(1, 0, 0, 1, 0, 0)
    histCtx.clearRect(0, 0, hist.width, hist.height)
    paintPacked(histCtx, frame, sx, sy, { lineJoin: 'miter' })
  }

  function brush(action, ev) {
    const rect = scatter.getBoundingClientRect()
    const x = ev ? (ev.clientX - rect.left) * LOGICAL_W / rect.width : 0
    const y = ev ? (ev.clientY - rect.top) * LOGICAL_H / rect.height : 0
    const t0 = performance.now()
    const selected = e.brush_event(handle, action, ev?.pointerId ?? -1, x, y, bounds, 4)
    const us = (performance.now() - t0) * 1000
    if (selected === -2) {
      try {
        scatter.setPointerCapture(ev.pointerId)
      } catch (error) {
        brush(3, ev)
        if (!(error instanceof DOMException)) throw error
        return
      }
      if (!scatter.hasPointerCapture(ev.pointerId)) return brush(3, ev)
      ev.preventDefault()
    }
    if (selected < 0) return
    const result = new Float64Array(e.memory.buffer, bounds, 4)
    box = result[0] < 0 ? null : result.slice()
    selectedEl.textContent = `Selected: ${selected.toLocaleString()} / ${POINTS.toLocaleString()} pts`
    usEl.textContent = us.toFixed(0)
    paintHistogram()
    drawScatter()
    statusEl.textContent = !box
      ? `Unbrushed · showing all ${POINTS.toLocaleString()} Y values`
      : selected ? `${selected.toLocaleString()} points inside brush · linked 16-bin histogram rebuilt`
      : 'No points inside brush · drag a rectangle to select'
  }

  const clearSelection = () => brush(4)
  scatter.addEventListener('pointerdown', ev => {
    if (ev.button === 0) brush(0, ev)
  })
  scatter.addEventListener('pointermove', ev => {
    if (scatter.hasPointerCapture(ev.pointerId)) brush(1, ev)
  })
  scatter.addEventListener('pointerup', ev => brush(2, ev))
  scatter.addEventListener('pointercancel', ev => brush(3, ev))
  scatter.addEventListener('lostpointercapture', ev => brush(3, ev))

  function histLogicalPoint(ev) {
    const rect = hist.getBoundingClientRect()
    const x = Math.max(0, Math.min(LOGICAL_W, (ev.clientX - rect.left) * LOGICAL_W / rect.width))
    const y = Math.max(0, Math.min(LOGICAL_H, (ev.clientY - rect.top) * LOGICAL_H / rect.height))
    return { x, y }
  }

  hist.addEventListener('pointermove', ev => {
    if (typeof e.brush_hist_pick !== 'function') return
    const p = histLogicalPoint(ev)
    const len = e.brush_hist_pick(handle, p.x, p.y, bufPtr, bufCap) >>> 0
    const text = len > 0 && len <= bufCap
      ? decoder.decode(new Uint8Array(e.memory.buffer, bufPtr, len))
      : ''
    moveTip(text, ev.clientX, ev.clientY)
  })
  hist.addEventListener('pointerleave', hideTip)
  hist.addEventListener('pointercancel', hideTip)

  clearBtn.addEventListener('click', clearSelection)
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') clearSelection()
  })

  ensureBuffer(512 * 1024)
  paintScene()
  clearSelection()
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      paintScene()
      paintHistogram()
      drawScatter()
    })
    ro.observe(scatter)
    ro.observe(hist)
  }
  document.documentElement.dataset.brushReady = '1'
}

start().catch(err => {
  console.error('Brush init failed:', err)
  const statusEl = document.getElementById('brush-status')
  if (statusEl) statusEl.textContent = `Initialization failed: ${err?.message || err}`
  document.documentElement.dataset.brushError = String(err?.message || err)
})
