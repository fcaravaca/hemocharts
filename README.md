# hemogram

Charting library written in Blood: a pure core that turns data into a `Frame`
of drawing primitives, pluggable renderers (SVG, Blood UI), and an interactive
playground compiled to WebAssembly.

Twelve chart types in the playground: bars, grouped, stacked, line, smooth,
step, area, scatter, bubble, dual Y, doughnut, and heatmap. The core also
includes stem, pie, radar, linear/categorical/logarithmic/time axes, and the
`Theme.blood()` and `Theme.blood_paper()` themes (in addition to `light()` and
`dark()`).

## Structure

| Path | Package | Contents |
| --- | --- | --- |
| `packages/core` | `hemogram` | Model (`Chart`, `Series`, `Axis`, `Annotation`), scales, ticks, themes, layout to `Frame`/`Prim`, `hit_test`, `select_rect`, zoom/pan, and interpolation. Zero dependencies or rendering. |
| `packages/svg` | `hemogram.svg` | SVG renderer (`svg(Frame) -> str`) and helpers (`render`, `bar_chart`, `line_chart`). |
| `packages/ui` | `hemogram.ui` | `Frame` -> `ui.View` adapters: `adapter_canvas` (`parse_color`, `paint_prim`, `paint_colored`) paints using the frame's colors, and `adapter` (`paint`) uses the app's own styles. |
| `packages/web` | `hemogram.web` | Reusable bridge over `ui.web`: state in `std.hot` boxes and `open`/`close`/`step`/`edit`/`read_*` helpers for wasm `@export` entry points. |
| `examples/playground` | `playground` | Interactive web app over `adapter_canvas`: 12 charts, 4 themes, zoom/pan, pattern textures, hover, clickable legend, JSON/code views, and prims/hits benchmarks. |
| `examples/gallery` | `gallery` | SVG gallery of core chart types (`html()`; `web.html` is the generated page). |
| `examples/preview` | `preview` | Showcase page in Blood ink/paper style (`preview.html`) with prims/hits metrics. |

## Dependencies

- [Blood](https://github.com/anomalyco/blood) `0.0.19` (compiler and stdlib)
- Clang 16+ and `lld` (native compilation; `wasm-ld` for the wasm32 target)
- Python 3 only to serve the playground and run the smoke test

Blood packages are declared in each `package.blood`; `blood pkg lock` resolves
the workspace `package.lock`.

## Reproducible commands

From the repo root in WSL (Ubuntu), **serially** (do not parallelize Blood builds):

```sh
export PATH="$HOME/.blood/bin:$PATH"

# Full workspace check
blood check
blood test
blood lint hemogram && blood lint hemogram.svg && blood lint hemogram.ui && blood lint hemogram.web && blood lint playground && blood lint gallery && blood lint preview

# WebAssembly build for the playground
blood build examples/playground --target wasm32 --emit cdylib -o examples/playground/web/surface.wasm

# Serve the playground (path relative to serve.py)
python3 examples/playground/serve.py 8124
# open http://127.0.0.1:8124/
```

SVG examples (no UI or Wasm required):

```sh
blood run gallery.main    # writes the HTML gallery to stdout (examples/gallery/web.html)
blood run preview.main    # writes preview.html
```

Playground:

- `ink` / `paper` / `light` tabs and `JSON` view; `theme` button cycles through all four themes.
- `<` / `>` step through the 12 chart types; `prev week` / `this week`,
  `labels off` / `labels on`, `zoom +/-`, `pan </>`, `reset`, `pattern`, and
  `View code` control the view.
- Hover over geometry and click legend items to toggle series; the bar strip
  and `prims`/`hits` counters reflect live frame data.

Smoke test (requires Playwright Chromium and Pillow; in this WSL setup use the libs in `/tmp/hg-browser-libs`):

```sh
LD_LIBRARY_PATH=/tmp/hg-browser-libs/usr/lib/x86_64-linux-gnu python3 examples/playground/smoke.py http://127.0.0.1:8124/
```

## Integrating the core

To compute geometry, you only need the `hemogram` package:

```blood
let theme = hemogram.Theme.blood()
let frame = hemogram.themed(chart, theme)
```

`hemogram.layout(chart)` returns a `Frame` with dimensions, `prims`, `hits`,
`legend_items`, and `x_map`/`y_map`/`y2_map`. A custom renderer can iterate
over `frame.prims` without importing Blood UI. To test only the core:
`blood test packages/core`.

SVG output lives in `hemogram.svg`: `hemogram.svg.render(chart)` for a `Chart`
or `hemogram.svg.svg(frame)` for an already computed frame. The Blood UI adapter
(`hemogram.ui.adapter_canvas.paint_colored`) preserves frame colors and ink
style; `hemogram.ui.adapter.paint` lets you supply your own styles. See
`packages/core/README.md` for the API covering themes, scales, rectangular
selection, and index ordering.
