# `hemocharts.web`

WebAssembly display-list encoder and zero-dependency Canvas 2D browser host for
[`hemocharts`](../core/README.md).

## Contents

- `pack.blood` — `pack_frame(frame) -> Vec<u8>` and `copy_packed(packed, out) -> u32`:
  serializes a laid-out `hemocharts.Frame` into the packed binary v2 display list
  (all six primitives, interned strings, axis maps, and precomputed halftone marks).
- `bridge.blood` — generic `ui.web` host bridge helpers (`open`, `close`, `step`,
  `edit`, `read_*`) for Blood UI Wasm apps.
- `js/canvas_host.js` — zero-dependency ESM Canvas 2D host matching `PACK_VERSION = 2`.

## Using `js/canvas_host.js`

`packages/web/js/canvas_host.js` is the single source of truth used by the
Hemocharts playground and docs, and can be consumed directly by external web
apps, iframes, or agent plugins (e.g. via `blood pkg info hemocharts.web --json`
or by bundling `js/canvas_host.js`).

### Exports

- `PACK_MAGIC`, `PACK_VERSION`, `PACK_HEADER_BYTES`, `PACK_FP`
- `loadWasm(url)` — fetches, verifies zero imports, instantiates a Wasm module,
  and calls `__wasm_call_ctors?.()`.
- `loadWasmBytes(bytes)` — same as `loadWasm`, from an `ArrayBuffer` or `Uint8Array`
  (useful for base64/inline embeds).
- `alloc(exports, len, align = 16)` — allocates linear Wasm memory via `blood_alloc`.
- `decodePacked(exports, ptr, len)` — zero-copy decoder over Wasm linear memory.
- `decodePackedBytes(bytes)` — decoder over a standalone `ArrayBuffer` or `Uint8Array`.
- `paintPacked(ctx, frame, sx, sy, opts = {})` — paints all six primitives,
  halftone marks, and overlay fill patterns onto a Canvas 2D context. Supports
  `opts.batchLines`, `opts.batchCircles`, `opts.lineJoin`, `opts.lineCap`,
  `opts.x`, `opts.y`, and `opts.fontFamily`.
- `resizeCanvas(canvas, logicalW, logicalH, maxDpr = 2)` — HiDPI canvas sizing
  returning `[sx, sy]`.

### Minimal browser example

```js
import {
  loadWasm,
  alloc,
  decodePacked,
  paintPacked,
  resizeCanvas,
} from './canvas_host.js'

const e = await loadWasm('./chart.wasm')
// ...call your Wasm @export that invokes hemocharts.web.pack_frame + copy_packed...
const frame = decodePacked(e, ptr, byteLen)
const [sx, sy] = resizeCanvas(canvas, 900, 360)
paintPacked(canvas.getContext('2d'), frame, sx, sy)
```

## Tests

```sh
node --test packages/web/js/canvas_host.test.mjs
blood test
```
