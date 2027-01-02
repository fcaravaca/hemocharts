import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PACK_FP,
  PACK_HEADER_BYTES,
  PACK_MAGIC,
  PACK_VERSION,
  decodePacked,
  decodePackedBytes,
  paintPacked,
} from './canvas_host.js'

const encoder = new TextEncoder()

function fp(v) {
  return Math.round(v * PACK_FP) | 0
}

function buildSamplePackedFrame() {
  const strings = ['#ff4057', '#090909', 'Peak', '#e3e1dd']
  const primCount = 6
  const polyPoints = [0, 0, 10, 0, 5, 8]
  const halftoneMarks = [
    [10, 20, 30, 2],
    [12, 24, 3, 3],
  ]

  const stringChunks = strings.map(s => encoder.encode(s))
  const stringBytes = stringChunks.reduce((sum, b) => sum + 4 + b.length, 0)
  const polyOffset = PACK_HEADER_BYTES + primCount * 48
  const stringOffset = polyOffset + polyPoints.length * 4
  const marksOffset = stringOffset + stringBytes
  const totalBytes = marksOffset + 4 + halftoneMarks.length * 16

  const buf = new ArrayBuffer(totalBytes)
  const dv = new DataView(buf)
  const u8 = new Uint8Array(buf)

  dv.setUint32(0, PACK_MAGIC, true)
  dv.setUint32(4, PACK_VERSION, true)
  dv.setUint32(8, totalBytes, true)
  dv.setUint32(12, primCount, true)
  dv.setUint32(16, 2, true)
  dv.setUint32(20, 8, true)
  dv.setUint32(24, polyPoints.length / 2, true)
  dv.setUint32(28, polyOffset, true)
  dv.setUint32(32, stringOffset, true)
  dv.setUint32(36, stringBytes, true)
  dv.setInt32(40, fp(0), true)
  dv.setInt32(44, fp(10), true)
  dv.setInt32(48, fp(40), true)
  dv.setInt32(52, fp(400), true)
  dv.setInt32(56, fp(0), true)
  dv.setInt32(60, fp(100), true)
  dv.setInt32(64, fp(210), true)
  dv.setInt32(68, fp(20), true)

  const writePrim = (index, slots) => {
    const base = PACK_HEADER_BYTES + index * 48
    for (let i = 0; i < slots.length; i++) {
      dv.setInt32(base + i * 4, slots[i], true)
    }
  }

  // 0: Line
  writePrim(0, [0, fp(1), fp(2), fp(3), fp(4), 0, fp(1.5)])
  // 1: Rect with Halftone
  writePrim(1, [1, fp(10), fp(20), fp(30), fp(40), 0, 1, fp(1), fp(4), 1, 1, fp(2)])
  // 2: Text
  writePrim(2, [2, fp(5), fp(12), 2, fp(12), 3, 1, 1])
  // 3: Circle
  writePrim(3, [3, fp(50), fp(60), fp(3.5), 0])
  // 4: Sector
  writePrim(4, [4, fp(80), fp(80), fp(10), fp(25), fp(0), fp(1.5), 0])
  // 5: Polygon
  writePrim(5, [5, 0, 3, 0])

  for (let i = 0; i < polyPoints.length; i++) {
    dv.setInt32(polyOffset + i * 4, fp(polyPoints[i]), true)
  }

  let p = stringOffset
  for (const chunk of stringChunks) {
    dv.setUint32(p, chunk.length, true)
    p += 4
    u8.set(chunk, p)
    p += chunk.length
  }

  dv.setUint32(marksOffset, halftoneMarks.length, true)
  let mp = marksOffset + 4
  for (const [x, y, w, h] of halftoneMarks) {
    dv.setInt32(mp, fp(x), true)
    dv.setInt32(mp + 4, fp(y), true)
    dv.setInt32(mp + 8, fp(w), true)
    dv.setInt32(mp + 12, fp(h), true)
    mp += 16
  }

  return u8
}

function mockCanvasContext() {
  const ops = []
  return {
    ops,
    save() { ops.push('save') },
    restore() { ops.push('restore') },
    setTransform(...args) { ops.push(['setTransform', ...args]) },
    beginPath() { ops.push('beginPath') },
    closePath() { ops.push('closePath') },
    moveTo(x, y) { ops.push(['moveTo', x, y]) },
    lineTo(x, y) { ops.push(['lineTo', x, y]) },
    arc(...args) { ops.push(['arc', ...args]) },
    rect(...args) { ops.push(['rect', ...args]) },
    roundRect(...args) { ops.push(['roundRect', ...args]) },
    clip() { ops.push('clip') },
    fill() { ops.push('fill') },
    stroke() { ops.push('stroke') },
    fillRect(...args) { ops.push(['fillRect', ...args]) },
    strokeRect(...args) { ops.push(['strokeRect', ...args]) },
    fillText(...args) { ops.push(['fillText', ...args]) },
  }
}

test('decodePackedBytes and decodePacked decode v2 frames identically', () => {
  const bytes = buildSamplePackedFrame()
  const fromBytes = decodePackedBytes(bytes)
  const fromWasm = decodePacked({ memory: { buffer: bytes.buffer } }, bytes.byteOffset, bytes.byteLength)

  assert.equal(fromBytes.primCount, 6)
  assert.equal(fromBytes.hitCount, 2)
  assert.deepEqual(fromBytes.strings, ['#ff4057', '#090909', 'Peak', '#e3e1dd'])
  assert.deepEqual(fromBytes.axis, { xl: 0, xh: 10, xs: 40, xe: 400, yl: 0, yh: 100, ys: 210, ye: 20 })
  assert.deepEqual(fromWasm.strings, fromBytes.strings)
  assert.deepEqual(fromWasm.axis, fromBytes.axis)
})

test('decodePackedBytes rejects invalid headers', () => {
  assert.throws(() => decodePackedBytes(new Uint8Array(8)), /Truncated packed frame header/)
  const badMagic = buildSamplePackedFrame()
  badMagic[0] = 0
  assert.throws(() => decodePackedBytes(badMagic), /Invalid packed frame magic/)
  const badVersion = buildSamplePackedFrame()
  new DataView(badVersion.buffer).setUint32(4, 99, true)
  assert.throws(() => decodePackedBytes(badVersion), /Unsupported packed frame version/)
})

test('paintPacked draws all primitives, halftone marks, and custom fontFamily', () => {
  const frame = decodePackedBytes(buildSamplePackedFrame())
  const ctx = mockCanvasContext()
  paintPacked(ctx, frame, 2, 2, { batchLines: true, batchCircles: true, fontFamily: 'CustomMono' })

  assert.equal(ctx.font, '700 12px CustomMono')
  assert.ok(ctx.ops.some(op => Array.isArray(op) && op[0] === 'fillText' && op[1] === 'Peak'))
  const fillRects = ctx.ops.filter(op => Array.isArray(op) && op[0] === 'fillRect')
  assert.equal(fillRects.length, 3) // 1 halftone background + 2 halftone marks
  assert.ok(ctx.ops.some(op => Array.isArray(op) && op[0] === 'arc'))
})

test('paintPacked overlaps thin solid strip rects to avoid antialiasing seams', () => {
  const primCount = 2
  const strings = ['#ff4057', '']
  const stringChunks = strings.map(s => encoder.encode(s))
  const stringBytes = stringChunks.reduce((sum, b) => sum + 4 + b.length, 0)
  const polyOffset = PACK_HEADER_BYTES + primCount * 48
  const stringOffset = polyOffset
  const totalBytes = stringOffset + stringBytes
  const buf = new ArrayBuffer(totalBytes)
  const dv = new DataView(buf)
  const u8 = new Uint8Array(buf)

  dv.setUint32(0, PACK_MAGIC, true)
  dv.setUint32(4, PACK_VERSION, true)
  dv.setUint32(8, totalBytes, true)
  dv.setUint32(12, primCount, true)
  dv.setUint32(28, polyOffset, true)
  dv.setUint32(32, stringOffset, true)
  dv.setUint32(36, stringBytes, true)

  const writePrim = (index, slots) => {
    const base = PACK_HEADER_BYTES + index * 48
    for (let i = 0; i < slots.length; i++) dv.setInt32(base + i * 4, slots[i], true)
  }
  // Vertical 1px strip + Horizontal 1px strip (solid, no stroke, radius 0)
  writePrim(0, [1, fp(10), fp(20), fp(1), fp(50), 0, 1, 0, 0, 0, 1, 0])
  writePrim(1, [1, fp(10), fp(20), fp(50), fp(1), 0, 1, 0, 0, 0, 1, 0])

  let p = stringOffset
  for (const chunk of stringChunks) {
    dv.setUint32(p, chunk.length, true)
    p += 4
    u8.set(chunk, p)
    p += chunk.length
  }

  const frame = decodePackedBytes(u8)
  const ctx = mockCanvasContext()
  paintPacked(ctx, frame, 1, 1)
  const fillRects = ctx.ops.filter(op => Array.isArray(op) && op[0] === 'fillRect')
  assert.equal(fillRects.length, 2)
  assert.ok(fillRects[0][3] > 1.8) // widened vertical strip
  assert.ok(fillRects[1][4] > 1.8) // heightened horizontal strip
})
