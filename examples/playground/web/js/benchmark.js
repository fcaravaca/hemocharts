// Live four-engine browser benchmark.
//
// One deterministic (x, y, radius) dataset is fed to all four engines on this
// page only; index.html and examples.html have zero external JS dependencies.
// Each card is timed sequentially with requestAnimationFrame between cards so
// the engines never compete for CPU or the Canvas 2D backend.

const LOGICAL_W = 420
const LOGICAL_H = 240
const HIT_QUERIES = 1000
const FP = 1024
const COLORS = ['#ff4057', '#4dabf7', '#69db7c']
const NAMES = ['Core', 'Edge', 'Cloud']
const ENGINE_COLORS = {
  hemocharts: '#ff4057',
  chartjs: '#4dabf7',
  echarts: '#69db7c',
  uplot: '#ffe6a3',
}
const SUM_ENGINES = [
  { id: 'hemocharts', label: 'hemocharts Wasm' },
  { id: 'chartjs', label: 'Chart.js 4.4.9' },
  { id: 'echarts', label: 'ECharts 5.6.0' },
  { id: 'uplot', label: 'uPlot 1.6.32' },
]
const BENCH_MAGIC = 0x4843424e

const CLUSTERS = [
  { cx: 1.6, cy: 68, rx: 0.9, ry: 16, rMin: 1.6, rSpan: 2.2 },
  { cx: 5.0, cy: 38, rx: 0.9, ry: 12, rMin: 1.6, rSpan: 2.2 },
  { cx: 8.4, cy: 80, rx: 0.9, ry: 15, rMin: 1.6, rSpan: 2.2 },
]

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

function lcg(state) {
  state = (state * 48271) % 2147483647
  return [state / 2147483647, state]
}

function makeDataset(count) {
  const g0 = Math.floor(count / 3)
  const g1 = Math.floor(count / 3)
  const sizes = [g0, g1, count - g0 - g1]
  const series = []
  let seed = 12345
  for (let g = 0; g < 3; g++) {
    const c = CLUSTERS[g]
    const pts = []
    for (let i = 0; i < sizes[g]; i++) {
      let u1, u2, u3, u4, ur
      ;[u1, seed] = lcg(seed)
      ;[u2, seed] = lcg(seed)
      ;[u3, seed] = lcg(seed)
      ;[u4, seed] = lcg(seed)
      ;[ur, seed] = lcg(seed)
      pts.push({
        x: c.cx + (u1 + u2 - 1) * c.rx,
        y: c.cy + (u3 + u4 - 1) * c.ry,
        r: c.rMin + ur * c.rSpan,
      })
    }
    pts.sort((a, b) => a.x - b.x)
    series.push(pts)
  }
  const flat = new Float64Array(count * 3)
  let k = 0
  for (let g = 0; g < 3; g++) {
    for (const p of series[g]) {
      flat[k++] = p.x
      flat[k++] = p.y
      flat[k++] = p.r
    }
  }
  return { series, flat }
}

// Same normalized query sequence as bench_hit1000 inside Wasm (seed 246813579).
function makeQueries() {
  const out = []
  let seed = 246813579
  let u1, u2
  for (let i = 0; i < HIT_QUERIES; i++) {
    ;[u1, seed] = lcg(seed)
    ;[u2, seed] = lcg(seed)
    out.push([u1, u2])
  }
  return out
}

const QUERIES = makeQueries()

function alloc(e, len, align = 16) {
  const ptr = e.blood_alloc(len, align) >>> 0
  if (!ptr || ptr + len > e.memory.buffer.byteLength) {
    throw Error(`Wasm allocation failed (${len} bytes)`)
  }
  return ptr
}

function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()))
}

function fmt(ms) {
  return ms.toFixed(2)
}

function mergeForUPlot(series) {
  const all = []
  for (let g = 0; g < 3; g++) {
    for (const p of series[g]) all.push({ x: p.x, y: p.y, r: p.r, g })
  }
  all.sort((a, b) => a.x - b.x)
  const xs = new Array(all.length)
  const ys = [[], [], []]
  const rs = [[], [], []]
  for (let i = 0; i < all.length; i++) {
    const p = all[i]
    xs[i] = p.x
    for (let g = 0; g < 3; g++) {
      ys[g].push(p.g === g ? p.y : null)
      rs[g].push(p.g === g ? p.r : 0)
    }
  }
  return { xs, ys, rs }
}

// ---------------------------------------------------------------------------
// hemocharts Wasm: Chart.render layout + spatial HitIndex + resolved axis maps
// ---------------------------------------------------------------------------

function paintPacked(ctx, dv, base, primCount, strings, polyBase, sx, sy, batchLines = false) {
  ctx.save()
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
  ctx.lineJoin = 'miter'
  const start = base
  const f = slot => dv.getInt32(base + slot * 4, true) / FP
  const u = slot => dv.getUint32(base + slot * 4, true)
  let pathStroke = ''
  let pathWidth = 0
  let hasPath = false
  let lastX = NaN
  let lastY = NaN
  const flushPath = () => {
    if (!hasPath) return
    ctx.strokeStyle = pathStroke
    ctx.lineWidth = Math.max(0.25, pathWidth)
    ctx.stroke()
    hasPath = false
    lastX = NaN
    lastY = NaN
  }
  for (let i = 0; i < primCount; i++) {
    base = start + i * 48
    const kind = u(0)
    if (kind === 0) {
      const stroke = strings[u(5)] || '#343230'
      const width = f(6)
      if (batchLines) {
        // Consecutive segments of the same color share one Canvas path: the
        // 1,000-point ECG needs a handful of strokes per frame, not 2,000.
        const x1 = f(1), y1 = f(2), x2 = f(3), y2 = f(4)
        if (hasPath && (stroke !== pathStroke || width !== pathWidth)) flushPath()
        if (!hasPath) {
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          pathStroke = stroke
          pathWidth = width
          hasPath = true
        } else if (Math.abs(x1 - lastX) > 0.5 || Math.abs(y1 - lastY) > 0.5) {
          ctx.moveTo(x1, y1)
        }
        ctx.lineTo(x2, y2)
        lastX = x2
        lastY = y2
        continue
      }
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(0.25, width)
      ctx.beginPath()
      ctx.moveTo(f(1), f(2))
      ctx.lineTo(f(3), f(4))
      ctx.stroke()
    } else if (kind === 1) {
      flushPath()
      const x = f(1), y = f(2), w = f(3), h = f(4)
      const fill = strings[u(5)] || ''
      const pat = u(9)
      if ((pat & 15) === 1 && fill && w > 2 && h > 3) {
        // Halftone: dark base, crisp 1.8px ridge, Bayer 4x4 fading dot matrix.
        // Bit 4 rotates the gradient 90° for horizontal (hbar) bars.
        const horizontal = (pat & 16) !== 0
        ctx.fillStyle = strings[u(10)] || '#090909'
        ctx.fillRect(x, y, w, h)
        ctx.fillStyle = fill
        const ridge = Math.min(1.8, horizontal ? w : h)
        if (horizontal) ctx.fillRect(x + w - ridge, y, ridge, h)
        else ctx.fillRect(x, y, w, ridge)
        const step = Math.max(2.0, f(11) > 0 ? f(11) : 2.2)
        const p0 = horizontal ? x + 0.4 : y + ridge + 0.6
        const pEnd = horizontal ? x + w - ridge - 0.6 : y + h - 0.4
        const c0 = horizontal ? y + 0.8 : x + 0.8
        const cEnd = horizontal ? y + h - 0.6 : x + w - 0.6
        const span = Math.max(0.5, pEnd - p0)
        for (let row = 0, rp = p0; rp + 0.6 <= pEnd; row++, rp += step) {
          const rawT = Math.min(1, Math.max(0, (rp - p0) / span))
          const t = horizontal ? 1 - rawT : rawT
          const density = t <= 0.25 ? 1 - t * 0.6
            : t <= 0.70 ? 0.85 - (t - 0.25) * (0.50 / 0.45)
              : Math.max(0.18, 0.35 - (t - 0.70) * (0.17 / 0.30))
          const dot = Math.min(step * 0.82, 1.2 + (1 - t) * 0.6)
          for (let col = 0, rc = c0; rc + 0.6 <= cEnd; col++, rc += step) {
            const bx = horizontal ? row & 3 : col & 3
            const by = horizontal ? col & 3 : row & 3
            const b0 = 2 * ((bx & 1) ^ (by & 1)) + (by & 1)
            const b1 = 2 * ((bx >> 1) ^ (by >> 1)) + ((by >> 1) & 1)
            if (density > (4 * b0 + b1 + 0.5) / 16) {
              const dp = Math.min(dot, pEnd - rp)
              const dc = Math.min(dot, cEnd - rc)
              if (horizontal) ctx.fillRect(rp, rc, dp, dc)
              else ctx.fillRect(rc, rp, dc, dp)
            }
          }
        }
      } else if (fill) {
        ctx.fillStyle = fill
        ctx.fillRect(x, y, w, h)
      }
      const stroke = strings[u(6)] || ''
      if (stroke && f(7) > 0) {
        ctx.strokeStyle = stroke
        ctx.lineWidth = f(7)
        ctx.strokeRect(x, y, w, h)
      }
    } else if (kind === 2) {
      flushPath()
      const size = f(4)
      ctx.font = `${size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
      ctx.fillStyle = strings[u(5)] || '#e3e1dd'
      ctx.textAlign = ['left', 'center', 'right'][u(6)] || 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(strings[u(3)] || '', f(1), f(2))
    } else if (kind === 3) {
      flushPath()
      ctx.fillStyle = strings[u(4)] || '#ff4057'
      ctx.beginPath()
      ctx.arc(f(1), f(2), Math.max(0.1, f(3)), 0, Math.PI * 2)
      ctx.fill()
    } else if (kind === 4) {
      flushPath()
      const cx = f(1), cy = f(2), inner = f(3), outer = f(4)
      const start = f(5), end = f(6)
      ctx.fillStyle = strings[u(7)] || '#ff4057'
      ctx.beginPath()
      ctx.arc(cx, cy, outer, start, end, false)
      ctx.arc(cx, cy, inner, end, start, true)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 5) {
      flushPath()
      const off = u(1) * 2, count = u(2)
      ctx.fillStyle = strings[u(3)] || '#ff4057'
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
  flushPath()
  ctx.restore()
}

function makeHemochartsRunner(e) {
  const hitPtr = alloc(e, HIT_QUERIES * 4, 4)
  let bufPtr = 0
  let bufCap = 0
  let ptsPtr = 0
  let ptsCap = 0
  let live = null
  let wired = false
  let pinned = false

  const tipEl = document.createElement('div')
  tipEl.className = 'hc-tip'
  document.body.appendChild(tipEl)

  function hideTip() {
    tipEl.style.display = 'none'
  }

  function moveTip(text, color, clientX, clientY) {
    if (!text) {
      hideTip()
      return
    }
    if (tipEl.textContent !== text) tipEl.textContent = text
    tipEl.style.borderColor = color
    tipEl.style.display = 'block'
    tipEl.style.left = Math.min(clientX + 12, window.innerWidth - tipEl.offsetWidth - 8) + 'px'
    tipEl.style.top = Math.max(clientY - 28, 8) + 'px'
  }

  function clearHover() {
    if (!live) return
    live.canvas.getContext('2d').drawImage(live.scene, 0, 0)
    live.hovered = -1
    hideTip()
  }

  function drawHighlight(hit) {
    const { canvas, scene, sx, sy, axis } = live
    const ctx = canvas.getContext('2d')
    ctx.drawImage(scene, 0, 0)
    const px = axis.xs + (hit.x - axis.xl) / (axis.xh - axis.xl) * (axis.xe - axis.xs)
    const py = axis.ys + (hit.y - axis.yl) / (axis.yh - axis.yl) * (axis.ye - axis.ys)
    ctx.save()
    ctx.setTransform(sx, 0, 0, sy, 0, 0)
    ctx.strokeStyle = COLORS[hit.series] || '#ff4057'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(px, py, 5.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#e3e1dd'
    ctx.beginPath()
    ctx.arc(px, py, 1.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // bench_pick packs hit_test's (series, point) as (series + 1) * 65536 + point.
  function pickAt(clientX, clientY) {
    if (!live) return null
    const { canvas, handle, flat, count } = live
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const lx = (clientX - rect.left) * LOGICAL_W / rect.width
    const ly = (clientY - rect.top) * LOGICAL_H / rect.height
    const code = e.bench_pick(handle, lx, ly)
    if (!code) return null
    const series = Math.floor(code / 65536) - 1
    const point = code % 65536
    const idx = series * Math.floor(count / 3) + point
    if (series < 0 || series > 2 || idx < 0 || idx >= count) return null
    return { idx, series, x: flat[idx * 3], y: flat[idx * 3 + 1] }
  }

  function showAt(clientX, clientY) {
    const hit = pickAt(clientX, clientY)
    if (!hit) {
      clearHover()
      return null
    }
    if (live.hovered !== hit.idx) {
      drawHighlight(hit)
      live.hovered = hit.idx
    }
    moveTip(`#${hit.idx + 1} · (${hit.x.toFixed(2)}, ${hit.y.toFixed(1)})`, COLORS[hit.series], clientX, clientY)
    return hit
  }

  function wireHover(canvas) {
    if (wired) return
    wired = true
    canvas.addEventListener('pointermove', ev => {
      if (!pinned) showAt(ev.clientX, ev.clientY)
    })
    canvas.addEventListener('pointerleave', () => {
      if (!pinned) clearHover()
    })
    canvas.addEventListener('click', ev => {
      const hit = showAt(ev.clientX, ev.clientY)
      pinned = Boolean(hit) && !(pinned && live && live.hovered === hit.idx)
      if (!pinned) clearHover()
    })
  }

  function runHemocharts(ctx) {
    const { canvas, cssW, cssH, dpr, flat, count } = ctx
    // Keep the Wasm Frame alive for interactive picks; close only on next run.
    if (live) e.bench_close(live.handle)
    live = null
    pinned = false
    hideTip()
    wireHover(canvas)
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
    const needPts = flat.length * 8
    if (needPts > ptsCap) {
      if (ptsPtr) e.blood_free(ptsPtr, ptsCap)
      ptsCap = Math.max(needPts, ptsCap * 2)
      ptsPtr = alloc(e, ptsCap, 8)
    }
    new Float64Array(e.memory.buffer, ptsPtr, flat.length).set(flat)
    const needBuf = count * 128 + 256 * 1024
    if (needBuf > bufCap) {
      if (bufPtr) e.blood_free(bufPtr, bufCap)
      bufCap = Math.max(needBuf, bufCap * 2)
      bufPtr = alloc(e, bufCap, 1)
    }

    const t0 = performance.now()
    const handle = e.bench_render(count, LOGICAL_W, LOGICAL_H, ptsPtr, flat.length, bufPtr, bufCap)
    if (!handle) throw Error('bench_render failed (output buffer too small)')
    const dv = new DataView(e.memory.buffer, bufPtr, bufCap)
    const primCount = dv.getUint32(12, true)
    const hitCount = dv.getUint32(16, true)
    const indexSide = dv.getUint32(20, true)
    const polyBase = 72 + primCount * 48
    const stringOffset = dv.getUint32(32, true)
    const stringBytes = dv.getUint32(36, true)
    const strings = []
    let p = stringOffset
    const end = stringOffset + stringBytes
    while (p < end) {
      const len = dv.getUint32(p, true)
      p += 4
      strings.push(decoder.decode(new Uint8Array(e.memory.buffer, bufPtr + p, len)))
      p += len
    }
    const sx = canvas.width / LOGICAL_W
    const sy = canvas.height / LOGICAL_H
    paintPacked(canvas.getContext('2d'), dv, 72, primCount, strings, polyBase, sx, sy)
    const renderMs = performance.now() - t0

    const t1 = performance.now()
    const found = e.bench_hit1000(handle, hitPtr, HIT_QUERIES)
    const hitMs = performance.now() - t1
    let checksum = 0
    const hitView = new Uint32Array(e.memory.buffer, hitPtr, HIT_QUERIES)
    for (let i = 0; i < HIT_QUERIES; i++) {
      checksum = (checksum + hitView[i] * (i + 1)) >>> 0
    }

    // Cache the painted frame so hover highlights never repaint the full cloud.
    const scene = document.createElement('canvas')
    scene.width = canvas.width
    scene.height = canvas.height
    scene.getContext('2d').drawImage(canvas, 0, 0)
    live = {
      handle, canvas, scene, flat, count, sx, sy, hovered: -1,
      axis: {
        xl: dv.getUint32(40, true) / FP,
        xh: dv.getUint32(44, true) / FP,
        xs: dv.getUint32(48, true) / FP,
        xe: dv.getUint32(52, true) / FP,
        yl: dv.getUint32(56, true) / FP,
        yh: dv.getUint32(60, true) / FP,
        ys: dv.getUint32(64, true) / FP,
        ye: dv.getUint32(68, true) / FP,
      },
    }
    return { renderMs, hitMs, hits: found, prims: primCount, indexedHits: hitCount, indexSide, checksum }
  }

  function reset() {
    if (live) e.bench_close(live.handle)
    live = null
    pinned = false
    hideTip()
  }

  return { run: runHemocharts, reset }
}

// ---------------------------------------------------------------------------
// Chart.js 4.4.9
// ---------------------------------------------------------------------------

let chartjsChart = null

function runChartjs(ctx) {
  const { canvas, cssW, cssH, dpr, series } = ctx
  canvas.width = Math.round(cssW * dpr)
  canvas.height = Math.round(cssH * dpr)
  canvas.style.width = `${cssW}px`
  canvas.style.height = `${cssH}px`
  if (chartjsChart) chartjsChart.destroy()
  const scale = cssW / LOGICAL_W
  const t0 = performance.now()
  chartjsChart = new window.Chart(canvas.getContext('2d'), {
    type: 'scatter',
    data: {
      datasets: series.map((pts, g) => ({
        label: NAMES[g],
        data: pts.map(p => ({ x: p.x, y: p.y, r: p.r })),
        backgroundColor: COLORS[g],
        borderWidth: 0,
        pointRadius: c => (c.raw ? c.raw.r : 2) * scale,
        pointHitRadius: 2,
        showLine: false,
        parsing: false,
      })),
    },
    responsive: false,
    maintainAspectRatio: false,
    devicePixelRatio: dpr,
    animation: false,
    events: [],
    backgroundColor: '#090909',
    color: '#e3e1dd',
    plugins: {
      legend: {
        display: true,
        position: 'right',
        labels: {
          color: '#e3e1dd',
          boxWidth: 8,
          boxHeight: 8,
          padding: 8,
          font: { family: 'ui-monospace, monospace', size: 9 },
        },
      },
      tooltip: { enabled: false },
    },
    scales: {
      x: {
        type: 'linear', min: 0, max: 10,
        grid: { color: '#23211e' },
        border: { color: '#343230' },
        ticks: { color: '#8f8c86', font: { family: 'ui-monospace, monospace', size: 9 }, maxTicksLimit: 6 },
      },
      y: {
        type: 'linear', min: 0, max: 100,
        grid: { color: '#23211e' },
        border: { color: '#343230' },
        ticks: { color: '#8f8c86', font: { family: 'ui-monospace, monospace', size: 9 }, maxTicksLimit: 6 },
      },
    },
  })
  if (chartjsChart._resize) chartjsChart._resize(cssW, cssH)
  else chartjsChart.resize(cssW, cssH)
  chartjsChart.update('none')
  const renderMs = performance.now() - t0

  const ca = chartjsChart.chartArea
  const t1 = performance.now()
  let hits = 0
  let checksum = 0
  for (let i = 0; i < HIT_QUERIES; i++) {
    const [u1, u2] = QUERIES[i]
    const x = ca.left + u1 * (ca.right - ca.left)
    const y = ca.top + u2 * (ca.bottom - ca.top)
    const els = chartjsChart.getElementsAtEventForMode(
      { native: true, x, y }, 'nearest', { intersect: false }, true,
    )
    if (els.length) {
      hits++
      checksum = (checksum + (els[0].index + 1) * (i + 1)) >>> 0
    }
  }
  const hitMs = performance.now() - t1
  return { renderMs, hitMs, hits, checksum }
}

// ---------------------------------------------------------------------------
// ECharts 5.6.0
// ---------------------------------------------------------------------------

let echartsChart = null

function runECharts(ctx) {
  const { canvas, cssW, cssH, dpr, series } = ctx
  canvas.style.width = `${cssW}px`
  canvas.style.height = `${cssH}px`
  if (echartsChart) echartsChart.dispose()
  const scale = cssW / LOGICAL_W
  const t0 = performance.now()
  echartsChart = window.echarts.init(canvas, null, {
    renderer: 'canvas', width: cssW, height: cssH, devicePixelRatio: dpr,
  })
  echartsChart.setOption({
    animation: false,
    backgroundColor: '#090909',
    grid: { left: 36, right: 12, top: 10, bottom: 32, containLabel: false },
    xAxis: {
      type: 'value', min: 0, max: 10,
      splitLine: { lineStyle: { color: '#23211e', width: 1 } },
      axisLine: { lineStyle: { color: '#343230', width: 1 } },
      axisTick: { show: false },
      axisLabel: { color: '#8f8c86', fontFamily: 'ui-monospace, monospace', fontSize: 9 },
    },
    yAxis: {
      type: 'value', min: 0, max: 100,
      splitLine: { lineStyle: { color: '#23211e', width: 1 } },
      axisLine: { lineStyle: { color: '#343230', width: 1 } },
      axisTick: { show: false },
      axisLabel: { color: '#8f8c86', fontFamily: 'ui-monospace, monospace', fontSize: 9 },
    },
    legend: {
      show: true, bottom: 0, itemWidth: 8, itemHeight: 8, icon: 'roundRect',
      textStyle: { color: '#e3e1dd', fontFamily: 'ui-monospace, monospace', fontSize: 9 },
    },
    series: series.map((pts, g) => ({
      name: NAMES[g],
      type: 'scatter',
      data: pts.map(p => [p.x, p.y, p.r]),
      symbolSize: v => v[2] * 2 * scale,
      itemStyle: { color: COLORS[g] },
      progressive: 0,
    })),
  }, { notMerge: true, lazyUpdate: false })
  echartsChart.getZr().flush()
  const renderMs = performance.now() - t0

  const p0 = echartsChart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [0, 100])
  const p1 = echartsChart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [10, 0])
  const handler = echartsChart.getZr().handler
  const t1 = performance.now()
  let hits = 0
  let checksum = 0
  for (let i = 0; i < HIT_QUERIES; i++) {
    const [u1, u2] = QUERIES[i]
    const x = p0[0] + u1 * (p1[0] - p0[0])
    const y = p0[1] + u2 * (p1[1] - p0[1])
    const hover = handler.findHover(x, y, null)
    if (hover && hover.target) {
      hits++
      checksum = (checksum + (i + 1)) >>> 0
    }
  }
  const hitMs = performance.now() - t1
  return { renderMs, hitMs, hits, checksum }
}

// ---------------------------------------------------------------------------
// uPlot 1.6.32
// ---------------------------------------------------------------------------

let uplotChart = null

function runUPlot(ctx) {
  const { canvas, plot, cssW, cssH, dpr, series } = ctx
  if (canvas && canvas.parentNode === plot) canvas.remove()
  if (uplotChart) uplotChart.destroy()
  const merged = mergeForUPlot(series)
  const scale = cssW / LOGICAL_W
  const paths = (u, sidx) => {
    const path = new Path2D()
    const xs = u.data[0]
    const ys = u.data[sidx]
    const rs = merged.rs[sidx - 1]
    const pxRatio = uPlot.pxRatio || dpr
    const k = (u.bbox.width / LOGICAL_W) * pxRatio
    for (let i = 0; i < xs.length; i++) {
      const y = ys[i]
      if (y == null) continue
      const px = u.valToPos(xs[i], 'x', true)
      const py = u.valToPos(y, 'y', true)
      const r = Math.max(0.4, rs[i] * k)
      path.moveTo(px + r, py)
      path.arc(px, py, r, 0, Math.PI * 2)
    }
    return { fill: path }
  }
  const t0 = performance.now()
  uplotChart = new window.uPlot({
    width: cssW,
    height: cssH,
    padding: [8, 10, 0, 0],
    legend: { show: false },
    scales: {
      x: { time: false, range: () => [0, 10] },
      y: { range: () => [0, 100] },
    },
    axes: [
      {
        stroke: '#8f8c86', font: '9px ui-monospace, monospace', size: 30,
        grid: { stroke: '#23211e', width: 1 },
        ticks: { stroke: '#343230', width: 1 },
      },
      {
        stroke: '#8f8c86', font: '9px ui-monospace, monospace', size: 40,
        grid: { stroke: '#23211e', width: 1 },
        ticks: { stroke: '#343230', width: 1 },
      },
    ],
    series: [
      {},
      ...COLORS.map((color, g) => ({
        label: NAMES[g],
        stroke: color,
        fill: color,
        width: 0,
        paths,
        points: { show: false },
      })),
    ],
    cursor: { drag: { x: false, y: false, setScale: false }, points: { show: false } },
  }, [merged.xs, ...merged.ys], plot)
  // uPlot defers its first commit to a microtask; batch() forces a synchronous
  // scale resolve and Canvas 2D paint so the measured interval is complete.
  uplotChart.batch(() => {})
  const renderMs = performance.now() - t0

  const u = uplotChart
  const pxRatio = uPlot.pxRatio || dpr
  const offX = u.bbox.left / pxRatio
  const offY = u.bbox.top / pxRatio
  const radiusPx = 6 * scale
  const t1 = performance.now()
  let hits = 0
  let checksum = 0
  for (let i = 0; i < HIT_QUERIES; i++) {
    const [u1, u2] = QUERIES[i]
    const x = offX + u.valToPos(u1 * 10, 'x', false)
    const y = offY + u.valToPos((1 - u2) * 100, 'y', false)
    u.setCursor({ left: x, top: y }, false)
    const idx = u.cursor.idx
    if (idx != null) {
      let best = Infinity
      for (let g = 0; g < 3; g++) {
        const yv = merged.ys[g][idx]
        if (yv == null) continue
        best = Math.min(best, Math.abs(offY + u.valToPos(yv, 'y', false) - y))
      }
      if (best <= radiusPx) {
        hits++
        checksum = (checksum + (i + 1)) >>> 0
      }
    }
  }
  const hitMs = performance.now() - t1
  u.setCursor({ left: -10, top: -10 }, false)
  return { renderMs, hitMs, hits, checksum }
}

// ---------------------------------------------------------------------------
// Live streaming: 60 fps sliding-window ECG from a Blood Wasm ring-buffer
// ---------------------------------------------------------------------------

function startStream(e) {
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

    const dv = new DataView(e.memory.buffer, bufPtr, bufCap)
    const primCount = dv.getUint32(12, true)
    const polyBase = 72 + primCount * 48
    const stringOffset = dv.getUint32(32, true)
    const stringBytes = dv.getUint32(36, true)
    const strings = []
    let p = stringOffset
    const end = stringOffset + stringBytes
    while (p < end) {
      const len = dv.getUint32(p, true)
      p += 4
      strings.push(decoder.decode(new Uint8Array(e.memory.buffer, bufPtr + p, len)))
      p += len
    }
    paintPacked(ctx, dv, 72, primCount, strings, polyBase, sx, sy, true)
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

// ---------------------------------------------------------------------------
// Summary charts: real hemocharts.hbar frames laid out in Wasm and painted
// into the two summary <canvas> elements with the same packed display list.
// ---------------------------------------------------------------------------

function makeSummaryPainter(e) {
  const canvases = {
    render: document.querySelector('[data-sum-canvas="render"]'),
    hit: document.querySelector('[data-sum-canvas="hit"]'),
  }
  const badges = {
    render: document.querySelector('[data-sum-fastest="render"]'),
    hit: document.querySelector('[data-sum-fastest="hit"]'),
  }
  let bufPtr = 0
  let bufCap = 0

  function clear() {
    for (const metric of ['render', 'hit']) {
      const canvas = canvases[metric]
      if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
      if (badges[metric]) badges[metric].textContent = 'Fastest: —'
    }
  }

  function paintOne(metric, key, results) {
    const canvas = canvases[metric]
    if (!canvas) return
    const badge = badges[metric]
    const vals = SUM_ENGINES.map(eng => results[eng.id]?.[key])
    if (vals.every(v => typeof v !== 'number')) {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
      if (badge) badge.textContent = 'Fastest: —'
      return
    }
    let best = Infinity
    let bestLabel = ''
    for (let i = 0; i < SUM_ENGINES.length; i++) {
      if (typeof vals[i] === 'number' && vals[i] < best) {
        best = vals[i]
        bestLabel = SUM_ENGINES[i].label
      }
    }
    if (badge) badge.textContent = `Fastest: ${bestLabel} (${fmt(best)} ms)`
    const v = vals.map(x => typeof x === 'number' ? x : 0)
    const cssW = Math.max(280, Math.round(canvas.clientWidth || 520))
    const cssH = Math.max(140, Math.round(canvas.clientHeight || 176))
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
    const len = e.bench_hbar(v[0], v[1], v[2], v[3], cssW, cssH) >>> 0
    if (!len) return
    if (len > bufCap) {
      if (bufPtr) e.blood_free(bufPtr, bufCap)
      bufCap = Math.max(len, bufCap * 2)
      bufPtr = alloc(e, bufCap, 1)
    }
    const got = e.bench_hbar_read(v[0], v[1], v[2], v[3], cssW, cssH, bufPtr, len) >>> 0
    if (got < 72) return
    const dv = new DataView(e.memory.buffer, bufPtr, got)
    if (dv.getUint32(0, true) !== BENCH_MAGIC) return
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
      strings.push(decoder.decode(new Uint8Array(e.memory.buffer, bufPtr + p, slen)))
      p += slen
    }
    paintPacked(canvas.getContext('2d'), dv, 72, primCount, strings, polyBase,
      canvas.width / cssW, canvas.height / cssH)
  }

  return {
    update(results) {
      paintOne('render', 'renderMs', results)
      paintOne('hit', 'hitMs', results)
    },
    clear,
  }
}

// ---------------------------------------------------------------------------
// Page orchestration
// ---------------------------------------------------------------------------

async function start() {
  const runBtn = document.getElementById('run-bench')
  const statusEl = document.getElementById('bench-status')
  const sizeBtns = Array.from(document.querySelectorAll('[data-size]'))
  const cards = {}
  for (const el of document.querySelectorAll('.bench-card[data-engine]')) {
    cards[el.dataset.engine] = {
      el,
      canvas: el.querySelector('canvas'),
      plot: el.querySelector('.bench-plot'),
      status: el.querySelector('[data-status]'),
      render: el.querySelector('[data-render]'),
      hit: el.querySelector('[data-hit]'),
      detail: el.querySelector('[data-detail]'),
    }
  }
  if (!runBtn || !statusEl || Object.keys(cards).length !== 4) return

  const wasmUrl = new URL('../surface.wasm', import.meta.url)
  const bytes = await (await fetch(wasmUrl)).arrayBuffer()
  const { instance: { exports: e } } = await WebAssembly.instantiate(bytes, {})
  if (WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length) {
    throw Error('Unexpected Wasm imports')
  }
  e.__wasm_call_ctors?.()

  startStream(e)

  const hemocharts = makeHemochartsRunner(e)
  const summary = makeSummaryPainter(e)
  const engines = [
    { id: 'hemocharts', run: hemocharts.run },
    { id: 'chartjs', run: runChartjs },
    { id: 'echarts', run: runECharts },
    { id: 'uplot', run: runUPlot },
  ]

  let selected = 1000
  let running = false
  const results = {}

  function setCardStatus(id, text) {
    cards[id].status.textContent = text
    cards[id].el.dataset.state = text.toLowerCase().replace(/[^a-z]/g, '')
  }

  function resetCards() {
    hemocharts.reset()
    for (const eng of engines) {
      setCardStatus(eng.id, 'Idle')
      cards[eng.id].render.textContent = '—'
      cards[eng.id].hit.textContent = '—'
      cards[eng.id].detail.textContent = 'Waiting for run'
    }
    summary.clear()
  }

  function updateSummary() {
    summary.update(results)
  }

  async function runAll() {
    if (running) return
    running = true
    runBtn.disabled = true
    resetCards()
    const dataset = makeDataset(selected)
    const cssW = Math.max(240, Math.min(460, Math.floor(cards.hemocharts.plot.clientWidth)))
    const cssH = Math.round(cssW * LOGICAL_H / LOGICAL_W)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const ctx = {
      series: dataset.series,
      flat: dataset.flat,
      count: selected,
      cssW,
      cssH,
      dpr,
    }
    statusEl.textContent = `Running ${selected.toLocaleString()} points · sequential, one engine at a time`

    for (let i = 0; i < engines.length; i++) {
      const eng = engines[i]
      const card = cards[eng.id]
      if (i > 0) {
        // Let GC and browser compositing from the previous engine settle before
        // timing the next one.
        statusEl.textContent = `500 ms cooldown before ${eng.id} · settling GC and compositing`
        await new Promise(r => setTimeout(r, 500))
        await nextFrame()
      }
      ctx.canvas = card.canvas
      ctx.plot = card.plot
      setCardStatus(eng.id, 'Running...')
      card.detail.textContent = 'Preparing + painting...'
      await nextFrame()
      try {
        const res = eng.run(ctx)
        results[eng.id] = res
        card.render.textContent = fmt(res.renderMs)
        card.hit.textContent = fmt(res.hitMs)
        const extra = res.indexSide
          ? `${res.prims.toLocaleString()} prims · index side ${res.indexSide}`
          : `${res.hits} / ${HIT_QUERIES} nearest hits`
        card.detail.textContent = `${extra} · checksum ${res.checksum}`
        setCardStatus(eng.id, 'Done')
        updateSummary()
      } catch (err) {
        results[eng.id] = null
        card.detail.textContent = String(err?.message || err)
        setCardStatus(eng.id, 'Error')
        console.error(`Benchmark engine ${eng.id} failed:`, err)
      }
      await nextFrame()
    }
    updateSummary()
    statusEl.textContent = `Done · ${selected.toLocaleString()} identical points · 4 sequential runs`
    running = false
    runBtn.disabled = false
  }

  sizeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (running) return
      selected = Number(btn.dataset.size)
      sizeBtns.forEach(b => {
        const on = b === btn
        b.classList.toggle('on', on)
        b.setAttribute('aria-pressed', on ? 'true' : 'false')
      })
      resetCards()
      statusEl.textContent = `Ready · ${selected.toLocaleString()} points · click Run benchmark`
    })
  })
  runBtn.addEventListener('click', () => { runAll() })

  resetCards()
  statusEl.textContent = `Ready · ${selected.toLocaleString()} points · click Run benchmark`
  document.documentElement.dataset.benchReady = '1'
}

start().catch(err => {
  console.error('Benchmark init failed:', err)
  const statusEl = document.getElementById('bench-status')
  if (statusEl) statusEl.textContent = `Initialization failed: ${err?.message || err}`
  document.documentElement.dataset.benchError = String(err?.message || err)
})
