import { alloc, decodePacked, paintPacked } from './canvas_host.js'

// Live 60 fps sliding-window ECG from a Blood Wasm ring-buffer.
// Shared by the European dashboard: surface.wasm exports stream_open/tick/read/close.

export function startStream(e) {
  const shell = document.getElementById('live-stream')
  const canvas = document.getElementById('stream-canvas')
  const toggleBtn = document.getElementById('stream-toggle')
  const fpsEl = document.querySelector('[data-stream-fps]')
  const wasmEl = document.querySelector('[data-stream-wasm]')
  const totalEl = document.querySelector('[data-stream-total]')
  const stateEl = document.querySelector('[data-stream-state]')
  const sizeBtns = Array.from(document.querySelectorAll('[data-window]'))
  if (!shell || !canvas || !toggleBtn || !fpsEl || !wasmEl || !totalEl) return

  const plot = shell.querySelector('.stream-plot')
  const ctx = canvas.getContext('2d', { alpha: false })
  let handle = 0
  let bufPtr = 0
  let bufCap = 0
  let running = true
  let visible = true
  let rafId = 0
  let last = 0
  let emaFps = 60
  let emaWasmUs = 0
  let emaTotalMs = 0
  let lastReadout = 0
  let cssW = 0
  let cssH = 0
  let sx = 1
  let sy = 1

  function ensureBuffer(need) {
    if (need <= bufCap) return
    const cap = Math.max(need, bufCap * 2, 64 * 1024)
    if (bufPtr) e.blood_free(bufPtr, bufCap)
    bufCap = cap
    bufPtr = alloc(e, bufCap, 1)
  }

  function resizeCanvas() {
    const rect = plot.getBoundingClientRect()
    cssW = Math.max(320, Math.round(rect.width - 20))
    cssH = Math.max(180, Math.min(260, Math.round(cssW * 0.22)))
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
    canvas.style.width = `${cssW}px`
    canvas.style.height = `${cssH}px`
    sx = canvas.width / cssW
    sy = canvas.height / cssH
  }

  function clearCanvas() {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#090909'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  function drawFrame(dt, now) {
    const t0 = performance.now()
    const byteLen = e.stream_tick(handle, dt, cssW, cssH, 0)
    if (!byteLen) throw Error('stream_tick failed')
    ensureBuffer(byteLen)
    const got = e.stream_read(handle, bufPtr, bufCap)
    if (got !== byteLen) throw Error('stream_read returned a short buffer')
    const wasmUs = (performance.now() - t0) * 1000

    const frame = decodePacked(e, bufPtr, got)
    paintPacked(ctx, frame, sx, sy, { batchLines: true, lineJoin: 'miter' })
    const totalMs = performance.now() - t0

    emaFps = emaFps * 0.9 + (1000 / dt) * 0.1
    emaWasmUs = emaWasmUs ? emaWasmUs * 0.9 + wasmUs * 0.1 : wasmUs
    emaTotalMs = emaTotalMs ? emaTotalMs * 0.9 + totalMs * 0.1 : totalMs
    if (now - lastReadout >= 200) {
      lastReadout = now
      fpsEl.textContent = emaFps.toFixed(0)
      wasmEl.textContent = emaWasmUs.toFixed(0)
      totalEl.textContent = emaTotalMs.toFixed(2)
    }
  }

  function openWindow(size) {
    cancel()
    if (handle) e.stream_close(handle)
    handle = e.stream_open(size)
    if (!handle) throw Error(`stream_open(${size}) failed`)
    resizeCanvas()
    clearCanvas()
    last = 0
    // Paint one fresh frame immediately so the new tight x-axis and waveform
    // replace the previous window cleanly, with no stale canvas or axis jump.
    drawFrame(1000 / 60, performance.now())
    if (stateEl) {
      stateEl.textContent = running
        ? `Running · ${size.toLocaleString()} pt ring-buffer`
        : 'Paused'
    }
  }

  function frame(now) {
    rafId = 0
    if (!running || !visible || document.hidden) return
    const dt = last ? Math.min(100, Math.max(1, now - last)) : 1000 / 60
    last = now
    drawFrame(dt, now)
    rafId = requestAnimationFrame(frame)
  }

  function schedule() {
    if (rafId || !running || !visible || document.hidden) return
    last = 0
    rafId = requestAnimationFrame(frame)
  }

  function cancel() {
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
  }

  toggleBtn.addEventListener('click', () => {
    running = !running
    toggleBtn.textContent = running ? 'Pause' : 'Resume'
    if (stateEl) stateEl.textContent = running ? 'Running · 60 fps target' : 'Paused'
    if (running) schedule()
    else cancel()
  })

  sizeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const size = Number(btn.dataset.window)
      sizeBtns.forEach(b => {
        const on = b === btn
        b.classList.toggle('on', on)
        b.setAttribute('aria-pressed', on ? 'true' : 'false')
      })
      openWindow(size)
      schedule()
    })
  })

  // Keep the backing store crisp on layout changes without polling per frame.
  if (window.ResizeObserver) new ResizeObserver(resizeCanvas).observe(plot)

  // Zero idle CPU when the live section scrolls out of view.
  if (window.IntersectionObserver) {
    new IntersectionObserver(entries => {
      for (const entry of entries) {
        visible = entry.isIntersecting
        if (visible) schedule()
        else cancel()
      }
    }, { threshold: 0.01 }).observe(shell)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel()
    else schedule()
  })

  openWindow(200)
  schedule()
}
