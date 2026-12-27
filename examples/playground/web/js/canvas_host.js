// Thin Canvas 2D host for packed `hemocharts.Frame` display lists produced by
// `hemocharts.web.pack_frame` in Wasm. Zero external dependencies.

export const PACK_MAGIC = 0x4843424e
export const PACK_HEADER_BYTES = 72
export const PACK_FP = 1024

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

export async function loadWasm(url = new URL('../surface.wasm', import.meta.url)) {
  const bytes = await (await fetch(url)).arrayBuffer()
  const { instance: { exports: e } } = await WebAssembly.instantiate(bytes, {})
  if (WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length) {
    throw Error('Unexpected Wasm imports')
  }
  e.__wasm_call_ctors?.()
  return e
}

export function alloc(e, len, align = 16) {
  const ptr = e.blood_alloc(len, align) >>> 0
  if (!ptr || ptr + len > e.memory.buffer.byteLength) {
    throw Error(`Wasm allocation failed (${len} bytes)`)
  }
  return ptr
}

export function decodePacked(e, ptr, len) {
  const dv = new DataView(e.memory.buffer, ptr, len)
  if (dv.getUint32(0, true) !== PACK_MAGIC) throw Error('Invalid packed frame magic')
  const primCount = dv.getUint32(12, true)
  const hitCount = dv.getUint32(16, true)
  const indexSide = dv.getUint32(20, true)
  const polyBase = PACK_HEADER_BYTES + primCount * 48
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
  const axis = {
    xl: dv.getInt32(40, true) / PACK_FP,
    xh: dv.getInt32(44, true) / PACK_FP,
    xs: dv.getInt32(48, true) / PACK_FP,
    xe: dv.getInt32(52, true) / PACK_FP,
    yl: dv.getInt32(56, true) / PACK_FP,
    yh: dv.getInt32(60, true) / PACK_FP,
    ys: dv.getInt32(64, true) / PACK_FP,
    ye: dv.getInt32(68, true) / PACK_FP,
  }
  return { dv, primCount, hitCount, indexSide, strings, polyBase, axis }
}

function bayer4(gx, gy) {
  const b0 = 2 * ((gx & 1) ^ (gy & 1)) + (gy & 1)
  const b1 = 2 * (((gx >> 1) & 1) ^ ((gy >> 1) & 1)) + ((gy >> 1) & 1)
  return (4 * b0 + b1 + 0.5) / 16
}

function halftoneDensity(t) {
  if (t <= 0.25) return 1 - t * 0.6
  if (t <= 0.70) return 0.85 - (t - 0.25) * (0.50 / 0.45)
  return Math.max(0.18, 0.35 - (t - 0.70) * (0.17 / 0.30))
}

function paintHalftone(ctx, x, y, w, h, fill, ink, scale, horizontal, budget = 650, gridStep = 2.2) {
  ctx.fillStyle = ink || '#090909'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = fill
  const flipped = scale < 0
  const absScale = Math.abs(scale)
  const baseStep = Math.max(absScale > 0 ? Math.max(2.0, absScale) : 2.2, gridStep)
  const dotBudget = Math.max(1, budget)
  const ridge = Math.min(1.8, horizontal ? w : h)
  const gradFlipped = horizontal ? !flipped : flipped
  if (horizontal) {
    const ridgeX = gradFlipped ? x + w - ridge : x
    ctx.fillRect(ridgeX, y, ridge, h)
  } else {
    const ridgeY = gradFlipped ? y + h - ridge : y
    ctx.fillRect(x, ridgeY, w, ridge)
  }
  const p0 = horizontal
    ? (gradFlipped ? x + 0.4 : x + ridge + 0.6)
    : (gradFlipped ? y + 0.4 : y + ridge + 0.6)
  const p1 = horizontal
    ? (gradFlipped ? x + w - ridge - 0.6 : x + w - 0.4)
    : (gradFlipped ? y + h - ridge - 0.6 : y + h - 0.4)
  const cross0 = horizontal ? y : x
  const cross1 = horizontal ? y + h : x + w
  const span = p1 - p0
  if (span <= 0.5) return

  let count = 0
  const crossLen = cross1 - cross0
  if (crossLen < 6.0) {
    // Global-quantized square lattice for narrow Area/Band strips so adjacent
    // slices share one seamless 4x4 Bayer dot matrix without vertical stripes.
    const gp0 = Math.floor(p0 / baseStep)
    const gp1 = Math.ceil(p1 / baseStep)
    const gc0 = Math.floor(cross0 / baseStep)
    const gc1 = Math.ceil(cross1 / baseStep)
    for (let gp = gp0; gp < gp1 && count < dotBudget; gp++) {
      const dpRaw = gp * baseStep
      const rp0 = Math.max(p0, dpRaw)
      const d = gradFlipped ? p1 - rp0 : rp0 - p0
      const t = Math.min(1, Math.max(0, d / span))
      const density = halftoneDensity(t)
      const dot = Math.min(baseStep * 0.82, 1.2 + (1 - t) * 0.6)
      const rp1 = Math.min(p1, dpRaw + dot)
      if (rp1 - rp0 < 0.4) continue
      const gpu = gp < 0 ? 0 : gp
      for (let gc = gc0; gc < gc1 && count < dotBudget; gc++) {
        const dcRaw = gc * baseStep
        const rc0 = Math.max(cross0, dcRaw)
        const rc1 = Math.min(cross1, dcRaw + dot)
        if (rc1 - rc0 < 0.35) continue
        const gcu = gc < 0 ? 0 : gc
        const thresh = horizontal ? bayer4(gpu, gcu) : bayer4(gcu, gpu)
        if (density > thresh) {
          if (horizontal) ctx.fillRect(rp0, rc0, rp1 - rp0, rc1 - rc0)
          else ctx.fillRect(rc0, rp0, rc1 - rc0, rp1 - rp0)
          count++
        }
      }
    }
    return
  }

  const area = Math.max(0, (crossLen - 1) * span)
  const step = Math.max(baseStep, Math.sqrt((0.72 * area) / dotBudget))
  const scaleF = Math.min(step / 2.2, 1.8)
  const c0 = cross0 + 0.8
  const c1 = cross1 - 0.6
  for (let row = 0, rp = p0; rp + 0.6 <= p1 && count < dotBudget; row++, rp += step) {
    const d = gradFlipped ? p1 - rp : rp - p0
    const t = Math.min(1, Math.max(0, d / span))
    const density = halftoneDensity(t)
    const dot = Math.min(step * 0.82, Math.max(step * 0.72, (1.2 + (1 - t) * 0.6) * scaleF))
    const dp = Math.min(dot, p1 - rp)
    if (dp < 0.5) continue
    for (let col = 0, rc = c0; rc + 0.6 <= c1 && count < dotBudget; col++, rc += step) {
      const thresh = horizontal ? bayer4(row, col) : bayer4(col, row)
      if (density > thresh) {
        const dc = Math.min(dot, c1 - rc)
        if (dc >= 0.5) {
          if (horizontal) ctx.fillRect(rp, rc, dp, dc)
          else ctx.fillRect(rc, rp, dc, dp)
          count++
        }
      }
    }
  }
}

function paintOverlayPattern(ctx, x, y, w, h, pat, ink, scale) {
  if (!ink || w <= 1 || h <= 1) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const step = Math.max(3, scale > 0 ? scale : 5)
  if (pat === 2) {
    ctx.strokeStyle = ink
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let gy = y + step * 0.5; gy < y + h; gy += step) {
      ctx.moveTo(x, gy)
      ctx.lineTo(x + w, gy)
    }
    ctx.stroke()
  } else if (pat === 3) {
    ctx.fillStyle = ink
    for (let gy = y + step * 0.5; gy < y + h; gy += step) {
      for (let gx = x + step * 0.5; gx < x + w; gx += step) {
        ctx.fillRect(gx - 0.6, gy - 0.6, 1.2, 1.2)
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

function rectPath(ctx, x, y, w, h, radius) {
  if (radius > 0.05 && typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, Math.min(radius, w * 0.5, h * 0.5))
    return true
  }
  return false
}

export function paintPacked(ctx, frame, sx, sy, opts = {}) {
  const { dv, primCount, strings, polyBase } = frame
  const batchLines = Boolean(opts.batchLines)
  let htCount = 0
  for (let i = 0; i < primCount; i++) {
    const off = PACK_HEADER_BYTES + i * 48
    if (dv.getUint32(off, true) === 1 && (dv.getUint32(off + 36, true) & 15) === 1) htCount++
  }
  const htGridStep = htCount > 30 ? 3.0 : 2.2
  const htPerRect = htCount <= 12 ? 650 : Math.max(12, Math.floor(2400 / htCount))
  ctx.save()
  ctx.setTransform(sx, 0, 0, sy, 0, 0)
  ctx.lineJoin = opts.lineJoin || 'round'
  let base = PACK_HEADER_BYTES
  const f = slot => dv.getInt32(base + slot * 4, true) / PACK_FP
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
    base = PACK_HEADER_BYTES + i * 48
    const kind = u(0)
    if (kind === 0) {
      const stroke = strings[u(5)] || '#343230'
      const width = f(6)
      if (batchLines) {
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
      const radius = f(8)
      const pat = u(9)
      const patKind = pat & 15
      if (patKind === 1 && fill && w > 0.25 && h > 0.25) {
        paintHalftone(ctx, x, y, w, h, fill, strings[u(10)] || '#090909', f(11), (pat & 16) !== 0, htPerRect, htGridStep)
      } else if (fill) {
        ctx.fillStyle = fill
        if (rectPath(ctx, x, y, w, h, radius)) ctx.fill()
        else ctx.fillRect(x, y, w, h)
        if (patKind >= 2) {
          paintOverlayPattern(ctx, x, y, w, h, patKind, strings[u(10)] || '#090909', f(11))
        }
      }
      const stroke = strings[u(6)] || ''
      if (stroke && f(7) > 0) {
        ctx.strokeStyle = stroke
        ctx.lineWidth = f(7)
        if (rectPath(ctx, x, y, w, h, radius)) ctx.stroke()
        else ctx.strokeRect(x, y, w, h)
      }
    } else if (kind === 2) {
      flushPath()
      const size = f(4)
      const weight = u(7) ? '700 ' : ''
      ctx.font = `${weight}${size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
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
      ctx.fillStyle = strings[u(7)] || '#ff4057'
      ctx.beginPath()
      ctx.arc(cx, cy, outer, f(5), f(6), false)
      ctx.arc(cx, cy, inner, f(6), f(5), true)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 5) {
      flushPath()
      const off = u(1) * 2, count = u(2)
      ctx.fillStyle = strings[u(3)] || '#ff4057'
      ctx.beginPath()
      for (let j = 0; j < count; j++) {
        const x = dv.getInt32(polyBase + (off + j * 2) * 4, true) / PACK_FP
        const y = dv.getInt32(polyBase + (off + j * 2 + 1) * 4, true) / PACK_FP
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

export function resizeCanvas(canvas, logicalW, logicalH, maxDpr = 2) {
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return [1, 1]
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
  const w = Math.max(1, Math.round(rect.width * dpr))
  const h = Math.max(1, Math.round(rect.height * dpr))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  return [w / logicalW, h / logicalH]
}
