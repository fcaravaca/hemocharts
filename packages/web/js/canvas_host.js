// Thin Canvas 2D host for packed `hemocharts.Frame` display lists produced by
// `hemocharts.web.pack_frame` in Wasm. Zero external dependencies.

export const PACK_MAGIC = 0x4843424e
export const PACK_VERSION = 2
export const PACK_HEADER_BYTES = 72
export const PACK_FP = 1024

const DEFAULT_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

export async function loadWasmBytes(bytes) {
  const module = await WebAssembly.compile(bytes)
  if (WebAssembly.Module.imports(module).length) {
    throw Error('Unexpected Wasm imports')
  }
  const { exports: e } = await WebAssembly.instantiate(module, {})
  e.__wasm_call_ctors?.()
  return e
}

export async function loadWasm(url = new URL('../surface.wasm', import.meta.url)) {
  const bytes = await (await fetch(url)).arrayBuffer()
  return loadWasmBytes(bytes)
}

export function alloc(e, len, align = 16) {
  const ptr = e.blood_alloc(len, align) >>> 0
  if (!ptr || ptr + len > e.memory.buffer.byteLength) {
    throw Error(`Wasm allocation failed (${len} bytes)`)
  }
  return ptr
}

function decodePackedBuffer(buffer, byteOffset, byteLength) {
  if (byteLength < PACK_HEADER_BYTES) throw Error('Truncated packed frame header')
  const dv = new DataView(buffer, byteOffset, byteLength)
  if (dv.getUint32(0, true) !== PACK_MAGIC) throw Error('Invalid packed frame magic')
  if (dv.getUint32(4, true) !== PACK_VERSION) throw Error('Unsupported packed frame version')
  if (dv.getUint32(8, true) > byteLength) throw Error('Truncated packed frame')
  const primCount = dv.getUint32(12, true)
  const hitCount = dv.getUint32(16, true)
  const indexSide = dv.getUint32(20, true)
  const polyBase = PACK_HEADER_BYTES + primCount * 48
  if (polyBase > byteLength) throw Error('Truncated packed primitives')
  const stringOffset = dv.getUint32(32, true)
  const stringBytes = dv.getUint32(36, true)
  const end = stringOffset + stringBytes
  if (end > byteLength) throw Error('Truncated packed strings')
  const strings = []
  let p = stringOffset
  while (p < end) {
    const slen = dv.getUint32(p, true)
    p += 4
    strings.push(decoder.decode(new Uint8Array(buffer, byteOffset + p, slen)))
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
  const aligned = (byteOffset & 3) === 0
  const i32 = aligned ? new Int32Array(buffer, byteOffset, byteLength >>> 2) : null
  const u32 = aligned ? new Uint32Array(buffer, byteOffset, byteLength >>> 2) : null
  return { dv, i32, u32, primCount, hitCount, indexSide, strings, polyBase, axis, marksBase: end }
}

export function decodePackedBytes(bytes) {
  if (bytes instanceof ArrayBuffer) {
    return decodePackedBuffer(bytes, 0, bytes.byteLength)
  }
  if (ArrayBuffer.isView(bytes)) {
    return decodePackedBuffer(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }
  throw Error('Expected ArrayBuffer or TypedArray')
}

export function decodePacked(e, ptr, len) {
  return decodePackedBuffer(e.memory.buffer, ptr, len)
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
  const { dv, i32, u32, primCount, strings, polyBase } = frame
  const batchLines = Boolean(opts.batchLines)
  const fontFamily = opts.fontFamily || DEFAULT_FONT
  let markOffset = frame.marksBase
  ctx.save()
  ctx.setTransform(sx, 0, 0, sy, (opts.x ?? 0) * sx, (opts.y ?? 0) * sy)
  ctx.lineJoin = opts.lineJoin || 'round'
  ctx.lineCap = opts.lineCap || 'round'
  let base = PACK_HEADER_BYTES
  let baseW = PACK_HEADER_BYTES >>> 2
  const invFp = 1 / PACK_FP
  const f = i32
    ? slot => i32[baseW + slot] * invFp
    : slot => dv.getInt32(base + slot * 4, true) * invFp
  const u = u32
    ? slot => u32[baseW + slot]
    : slot => dv.getUint32(base + slot * 4, true)
  let pathStroke = ''
  let pathWidth = 0
  let hasPath = false
  let pathSegs = 0
  let lastX = NaN
  let lastY = NaN
  const flushPath = () => {
    if (!hasPath) return
    ctx.strokeStyle = pathStroke
    ctx.lineWidth = Math.max(0.25, pathWidth)
    ctx.stroke()
    hasPath = false
    pathSegs = 0
    lastX = NaN
    lastY = NaN
  }
  for (let i = 0; i < primCount; i++) {
    base = PACK_HEADER_BYTES + i * 48
    baseW = base >>> 2
    const kind = u(0)
    if (kind === 0) {
      const stroke = strings[u(5)] || '#343230'
      const width = f(6)
      if (batchLines) {
        const x1 = f(1), y1 = f(2), x2 = f(3), y2 = f(4)
        if (hasPath && (stroke !== pathStroke || width !== pathWidth || pathSegs >= 64)) flushPath()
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
        pathSegs++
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
      if (patKind === 1) {
        const count = dv.getUint32(markOffset, true)
        markOffset += 4
        if (fill) {
          ctx.fillStyle = strings[u(10)] || '#090909'
          ctx.fillRect(x, y, w, h)
          ctx.fillStyle = fill
          for (let j = 0; j < count; j++) {
            const off = markOffset + j * 16
            ctx.fillRect(dv.getInt32(off, true) / PACK_FP, dv.getInt32(off + 4, true) / PACK_FP,
              dv.getInt32(off + 8, true) / PACK_FP, dv.getInt32(off + 12, true) / PACK_FP)
          }
        }
        markOffset += count * 16
      } else if (fill) {
        const stroke = strings[u(6)] || ''
        ctx.fillStyle = fill
        if (rectPath(ctx, x, y, w, h, radius)) {
          ctx.fill()
        } else if (patKind === 0 && !stroke && radius <= 0.05 && w <= 2 && h > 2) {
          ctx.fillRect(x - 0.45, y, w + 0.9, h)
        } else if (patKind === 0 && !stroke && radius <= 0.05 && h <= 2 && w > 2) {
          ctx.fillRect(x, y - 0.45, w, h + 0.9)
        } else {
          ctx.fillRect(x, y, w, h)
        }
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
      ctx.font = `${weight}${size}px ${fontFamily}`
      ctx.fillStyle = strings[u(5)] || '#e3e1dd'
      ctx.textAlign = ['left', 'center', 'right'][u(6)] || 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(strings[u(3)] || '', f(1), f(2))
    } else if (kind === 3) {
      flushPath()
      const color = u(4)
      const fill = strings[color] || '#ff4057'
      const batch = opts.batchCircles && /^#[0-9a-f]{6}$/i.test(fill)
      ctx.fillStyle = fill
      ctx.beginPath()
      let count = 0
      for (;;) {
        const x = f(1), y = f(2), radius = Math.max(0.1, f(3))
        ctx.moveTo(x + radius, y)
        ctx.arc(x, y, radius, 0, Math.PI * 2)
        count++
        if (!batch || count >= 512 || i + 1 >= primCount) break
        const next = base + 48
        const nextW = next >>> 2
        const nextKind = u32 ? u32[nextW] : dv.getUint32(next, true)
        const nextColor = u32 ? u32[nextW + 4] : dv.getUint32(next + 16, true)
        if (nextKind !== 3 || nextColor !== color) break
        base = next
        baseW = nextW
        i++
      }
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
