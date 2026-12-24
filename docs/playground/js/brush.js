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
const FP = 1024
const MAGIC = 0x4843424e

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

function alloc(e, len, align = 16) {
  const ptr = e.blood_alloc(len, align) >>> 0
  if (!ptr || ptr + len > e.memory.buffer.byteLength) {
    throw Error(`Wasm allocation failed (${len} bytes)`)
  }
  return ptr
}

// Decode one packed Frame into Canvas 2D calls at logical Frame coordinates.
function paintPacked(ctx, dv, primCount, strings, polyBase, sx, sy) {
  ctx.save()
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
  ctx.lineJoin = 'miter'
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
  const scatter = document.getElementById('brush-scatter')
  const hist = document.getElementById('brush-hist')
  const selectedEl = document.querySelector('[data-brush-selected]')
  const usEl = document.querySelector('[data-brush-us]')
  const statusEl = document.getElementById('brush-status')
  const clearBtn = document.getElementById('brush-clear')
  if (!scatter || !hist || !selectedEl || !usEl || !clearBtn) return

  const wasmUrl = new URL('../surface.wasm', import.meta.url)
  const bytes = await (await fetch(wasmUrl)).arrayBuffer()
  const { instance: { exports: e } } = await WebAssembly.instantiate(bytes, {})
  if (WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length) {
    throw Error('Unexpected Wasm imports')
  }
  e.__wasm_call_ctors?.()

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
    tipEl.style.top = Math.max(clientY - 28, 8) + 'px'
  }

  const scatterCtx = scatter.getContext('2d', { alpha: false })
  const histCtx = hist.getContext('2d', { alpha: false })
  const scene = document.createElement('canvas')
  const sceneCtx = scene.getContext('2d', { alpha: false })
  let box = null
  let dragging = false
  let dragStart = null
  let pointerId = null

  function resizeCanvas(canvas) {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return [1, 1]
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.round(rect.width * dpr)
    const h = Math.round(rect.height * dpr)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    return [w / LOGICAL_W, h / LOGICAL_H]
  }

  function paintScene() {
    const [sx, sy] = resizeCanvas(scatter)
    if (scene.width !== scatter.width || scene.height !== scatter.height) {
      scene.width = scatter.width
      scene.height = scatter.height
    }
    const len = e.brush_read_scatter(handle, bufPtr, bufCap)
    if (!len) throw Error('brush_read_scatter failed')
    const frame = decodePacked(e, bufPtr, len)
    sceneCtx.setTransform(1, 0, 0, 1, 0, 0)
    sceneCtx.clearRect(0, 0, scene.width, scene.height)
    paintPacked(sceneCtx, frame.dv, frame.primCount, frame.strings, frame.polyBase, sx, sy)
  }

  function drawScatter() {
    scatterCtx.setTransform(1, 0, 0, 1, 0, 0)
    scatterCtx.drawImage(scene, 0, 0)
    if (!box) return
    const [sx, sy] = resizeCanvas(scatter)
    const x = Math.min(box.x0, box.x1) * sx
    const y = Math.min(box.y0, box.y1) * sy
    const w = Math.abs(box.x1 - box.x0) * sx
    const h = Math.abs(box.y1 - box.y0) * sy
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
    const [sx, sy] = resizeCanvas(hist)
    const len = e.brush_read_hist(handle, bufPtr, bufCap)
    if (!len) throw Error('brush_read_hist failed')
    const frame = decodePacked(e, bufPtr, len)
    histCtx.setTransform(1, 0, 0, 1, 0, 0)
    histCtx.clearRect(0, 0, hist.width, hist.height)
    paintPacked(histCtx, frame.dv, frame.primCount, frame.strings, frame.polyBase, sx, sy)
  }

  function applyBrush(x0, y0, x1, y1) {
    const t0 = performance.now()
    const selected = e.brush_select(handle, x0, y0, x1, y1)
    const us = (performance.now() - t0) * 1000
    selectedEl.textContent = `Selected: ${selected.toLocaleString()} / ${POINTS.toLocaleString()} pts`
    usEl.textContent = us.toFixed(0)
    box = { x0, y0, x1, y1 }
    paintHistogram()
    drawScatter()
    statusEl.textContent = selected
      ? `${selected.toLocaleString()} points inside brush · linked 16-bin histogram rebuilt`
      : 'No points inside brush · drag a rectangle to select'
  }

  function clearSelection() {
    // Full-frame select_rect restores the complete 2,000-point distribution.
    const t0 = performance.now()
    const selected = e.brush_select(handle, 0.0, 0.0, LOGICAL_W, LOGICAL_H)
    const us = (performance.now() - t0) * 1000
    selectedEl.textContent = `Selected: ${selected.toLocaleString()} / ${POINTS.toLocaleString()} pts`
    usEl.textContent = us.toFixed(0)
    box = null
    paintHistogram()
    drawScatter()
    statusEl.textContent = `Unbrushed · showing all ${POINTS.toLocaleString()} Y values`
  }

  function logicalPoint(ev) {
    const rect = scatter.getBoundingClientRect()
    const x = Math.max(0, Math.min(LOGICAL_W, (ev.clientX - rect.left) * LOGICAL_W / rect.width))
    const y = Math.max(0, Math.min(LOGICAL_H, (ev.clientY - rect.top) * LOGICAL_H / rect.height))
    return { x, y }
  }

  scatter.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return
    dragging = true
    dragStart = logicalPoint(ev)
    pointerId = ev.pointerId
    scatter.setPointerCapture(ev.pointerId)
    ev.preventDefault()
  })

  scatter.addEventListener('pointermove', ev => {
    if (!dragging || ev.pointerId !== pointerId) return
    const p = logicalPoint(ev)
    const dx = p.x - dragStart.x
    const dy = p.y - dragStart.y
    if (dx * dx + dy * dy < 9) return
    applyBrush(dragStart.x, dragStart.y, p.x, p.y)
  })

  function finishDrag(ev) {
    if (!dragging || ev.pointerId !== pointerId) return
    dragging = false
    pointerId = null
    if (scatter.hasPointerCapture(ev.pointerId)) scatter.releasePointerCapture(ev.pointerId)
    const p = logicalPoint(ev)
    const dx = p.x - dragStart.x
    const dy = p.y - dragStart.y
    if (dx * dx + dy * dy < 9) clearSelection()
  }

  scatter.addEventListener('pointerup', finishDrag)
  scatter.addEventListener('pointercancel', finishDrag)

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
