<p align="left">
  <img src="assets/hemocharts-lockup.svg" alt="HEMOCHARTS" height="64">
</p>

> [!NOTE]
> **Just an experiment.** Built out of curiosity to see what data visualization looks like in Blood — not necessarily the most natural use case for the language, and not intended as a serious production library (APIs, scales, and charts are unaudited). If people find it useful, happy to take it further; otherwise, enjoy exploring it for what it is.
>
> **Blood compatibility:** Blood itself is in active pre-alpha development and upstream language/stdlib changes may break this repository at any time. **Last tested Blood version:** `0.0.22` (`349/349` tests passing).
>
> **Live docs & WebAssembly playground:** https://fcaravaca.github.io/hemocharts/

A charting library written in Blood: a pure core turns data into a `Frame` of
renderer-independent drawing primitives, pluggable renderers draw that frame as
SVG or through Blood UI, and an interactive playground compiles to WebAssembly.

The library ships **32 chart types** across six families — Cartesian (12),
statistical (6), financial (2), radial (3), hierarchical/relational (6) and
temporal (3) — plus **2 interactive stress-test clouds** (`Bench 2k`,
`Bench 20k`) in the playground and gallery, with a themed palette system,
customizable `FillPattern` textures, eased animations, and native vector
rendering on Canvas 2D.

## Install

```sh
# 1. Create a Blood project and pin the tested toolchain
blood new demo && cd demo
blood toolchain use 0.0.22

# 2. Add the core package (zero external dependencies)
blood pkg add https://github.com/fcaravaca/hemocharts.git --tag=v0.2.1-blood0.0.22 --path=packages/core --name=hemocharts

# 3. Optional: standalone SVG renderer
blood pkg add https://github.com/fcaravaca/hemocharts.git --tag=v0.2.1-blood0.0.22 --path=packages/svg --name=hemocharts.svg

# 4. Resolve and lock dependencies
blood pkg lock
```

`blood pkg add` requires `--tag`, `--branch=main`, or `--rev` (verified on Blood `0.0.22`).

### Minimal runnable `main.blood`

```blood
namespace demo

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    let chart = hemocharts.Chart {
        series: [
            hemocharts.Series.bar("Compute", [28.0, 34.0, 26.0, 39.0]),
            hemocharts.Series.line("Target", [30.0, 32.0, 35.0, 38.0])
        ],
        x: hemocharts.Axis { kind: .Category },
        options: hemocharts.Options { width: 420, height: 240 }
    }
    let doc = hemocharts.svg.render_themed(chart, hemocharts.Theme.blood())
    std.sys.Stdio.write_out("${doc}\n")?
}
```

Run with `blood run > chart.svg`.

## 32 chart types

| Family | Chart types | Core entry points |
| --- | --- | --- |
| Cartesian (12) | Bars, grouped bars, stacked bars, horizontal bars, line, smooth, step, area, stem, scatter, bubble, dual Y | `categories_with`, `hbar`, `Series.bar`, `Series.line`, `Series.smooth`, `Series.step`, `Series.area`, `Series.scatter`, `.Stem`, `.Bubble`, `Series.secondary` + `Chart.y2` |
| Statistical (6) | Histogram, boxplot, error band, violin, ridgeline, hexbin | `histogram`, `boxplot`, `error_band`, `violin`, `ridgeline`, `hexbin` |
| Financial (2) | Candlestick, waterfall | `candlestick`, `waterfall` |
| Radial (3) | Pie, doughnut, radar | `pie`, `doughnut`, `radar`, `radar_labeled` |
| Hierarchical, relational & matrix (6) | Heatmap, treemap, node-link graph, wordcloud, Sankey, slopegraph | `heatmap`, `treemap`, `graph`, `wordcloud`, `sankey`, `slopegraph` |
| Temporal (3) | UTC time series, contribution calendar, streamgraph | `Axis.kind = .Time`, `calendar_matrix`, `streamgraph` |

### Interactive stress-test clouds (2)

`Bench 2k` and `Bench 20k` are interactive bubble-cloud stress tests built on
the `Bubble` series, not distinct chart types. SVG previews are sampled; the
full clouds run live in the Wasm playground and are labeled separately in the
gallery.

| Benchmark | Data and behavior |
| --- | --- |
| Bench 2k | 2,000 bubbles over a spatial `HitIndex` with zoom/pan. |
| Bench 20k | 20,000 bubbles rendered with batched Canvas 2D circles. |

## Ergonomic API

Named constructors build `Series` values from plain sequences, and
`Chart.render(theme)` lays the chart out with a theme in one call:

```blood
let theme = hemocharts.Theme.blood()

let chart = hemocharts.Chart {
    series: [
        hemocharts.Series.bar("Compute", [28.0, 34.0, 26.0, 39.0]),
        hemocharts.Series.line("Target", [30.0, 32.0, 35.0, 38.0])
    ],
    x: hemocharts.Axis { kind: .Category },
    options: hemocharts.Options { width: 420, height: 240 }
}

let frame = chart.render(theme)          // hemocharts.Frame
let svg = hemocharts.svg.svg(frame)        // standalone SVG document
```

`Series.line`, `Series.bar`, `Series.area`, `Series.smooth`, `Series.step` and
`Series.scatter` cover the common Cartesian cases; returned values are ordinary
`Series` structs, so fields such as `name`, `color`, `stack`, `secondary`,
`hidden`, `bar_labels` and `breaks` can be set directly. Lower-level helpers
(`values`, `categories`, `xy`, `gapped_values`) and explicit `Series`/`Axis`
construction remain available for custom axes, annotations and missing data.

## Themes and fill patterns

`Theme` configures the palette, background, axes, grid, text, line/bar widths
and pattern texture. Built-in themes are `Theme.light()`, `Theme.dark()`,
`Theme.blood()` (black ink canvas `#090909` with blood-red `#ff4057` accents),
`Theme.blood_vault()` (dark editorial variant with halftone bars), and
`Theme.blood_paper()` (inverted stamp-paper variant for light backgrounds and
print).

`FillPattern` supports `.Solid`, `.Halftone`, `.Scanlines`, `.Stipple` and
`.Hatch`, with `pattern_ink` and `pattern_scale` to tune the texture:

```blood
let theme = hemocharts.Theme.blood()
theme.pattern = .Hatch
theme.pattern_ink = "#090909"
theme.pattern_scale = 2.0
let frame = chart.render(theme)
```

## Animation

`interpolate_eased(from, to, t, easing)` blends two compatible frames along an
`Easing` curve (`.Linear`, `.EaseIn`, `.EaseOut`, `.EaseInOut`), preserving hit
identity and rebuilding the spatial index; incompatible topologies switch
discretely at the midpoint. `reveal(frame, t, easing)` animates a single frame
from zero geometry, staggering bars, sectors and marks while keeping the
background, axes, grid, legend and text static.

```blood
let frame = hemocharts.reveal(chart.render(theme), t, .EaseInOut)
let next = hemocharts.interpolate_eased(previous_frame, frame, t, .EaseOut)
```

## Rendering

The core has no DOM, GPU or UI dependency. `Frame.prims` uses six primitives
(`Line`, `Rect`, `Text`, `Circle`, `Sector`, `Polygon`) plus a `Hit` index for
hover and rectangular selection:

- **Canvas 2D / WebGPU**: `hemocharts.ui.adapter_canvas.paint_colored` paints
  rounded rects, circles, triangulated strokes and annular sectors as vector
  triangles via `ui.engine.tri_solid`. In the playground's Canvas 2D renderer,
  `drawTris2d` batches triangles sharing a clip slot and color into a single
  path fill for seam-free edges. Plain opaque quads (including halftone dots)
  take a direct `fillRect` fast path, and consecutive same-color circles
  (bubbles) are batched into one path.
- **SVG**: `hemocharts.svg.svg(frame)` collects non-solid `FillPattern`s into
  `<defs>` with `<pattern>` elements (`.Halftone`, `.Scanlines`, `.Stipple`,
  `.Hatch`) and overlays them on the corresponding shapes.

## Structure

| Path | Package | Contents |
| --- | --- | --- |
| `packages/core` | `hemocharts` | Model (`Chart`, `Series`, `Axis`, `Annotation`, `Theme`, `FillPattern`), scales, ticks, layout to `Frame`/`Prim`, all 32 chart builders, `hit_test`, `select_rect`, zoom/pan, patterns and interpolation. Zero dependencies or rendering. |
| `packages/svg` | `hemocharts.svg` | SVG renderer (`svg(Frame) -> str`) and helpers (`render`, `bar_chart`, `line_chart`). |
| `packages/ui` | `hemocharts.ui` | `Frame` -> `ui.View` adapters: `adapter_canvas` (`parse_color`, `paint_prim`, `paint_colored`) paints using the frame's colors and vector triangles, and `adapter` (`paint`) uses the app's own styles. |
| `packages/web` | `hemocharts.web` | Reusable bridge over `ui.web`: state in `std.hot` boxes and `open`/`close`/`step`/`edit`/`read_*` helpers for wasm `@export` entry points. |
| `examples/playground` | `playground` | interactive web app over `adapter_canvas`: 32 chart types + 2 stress-test clouds, 4 themes, zoom/pan, `FillPattern` textures, hover, clickable legend, JSON/code views, eased animations, and prims/hits benchmarks. |
| `examples/gallery` | `gallery` | SVG gallery of all 32 chart types plus 2 separately labeled stress clouds (`html()`; `web.html` is the generated page). |
| `examples/preview` | `preview` | Showcase page in Blood ink/paper style (`preview.html`) with prims/hits metrics. |

## Benchmarks

Formal native (`packages/core`, up to 100k points) and WebAssembly vs. Chart.js,
ECharts, and uPlot benchmark results — along with reproducible scripts — live in
[packages/core/perf/RESULTS.md](packages/core/perf/RESULTS.md).

## Dependencies

- [Blood](https://github.com/anomalyco/blood) `0.0.22` (compiler and stdlib)
- Native builds: `clang` 16+, `lld`, and `gcc` (for `crtbeginS.o` / `libgcc`)
- WebAssembly (`--target wasm32`) builds: `clang` 19+ and `wasm-ld` 19 (`BLOOD_WASM_LD`)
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
blood lint hemocharts && blood lint hemocharts.svg && blood lint hemocharts.ui && blood lint hemocharts.web && blood lint playground && blood lint gallery && blood lint preview

# WebAssembly build for the playground
blood build examples/playground --target wasm32 --emit cdylib -o examples/playground/web/surface.wasm

# Serve the playground (path relative to serve.py)
python3 examples/playground/serve.py 8124
# open http://127.0.0.1:8124/
```

SVG examples (no UI or Wasm required):

```sh
blood run gallery.main    # writes the 32-chart HTML gallery (+ 2 stress clouds) to stdout (examples/gallery/web.html)
blood run preview.main    # writes preview.html
```

Playground:

- `ink` / `vault` / `paper` / `light` themes and `JSON` view; `theme` button
  cycles through all four themes, `pattern` cycles halftone / hatch / solid.
- `<` / `>` step through the 32 chart types and 2 stress-test clouds; `prev week` / `this week`,
  `labels off` / `labels on`, `zoom +/-`, `pan </>`, `reset`, and `View code`
  control the view; `Replay` animates the chart with `reveal` / `interpolate_eased`.
- Hover over geometry and click legend items to toggle series; the bar strip
  and `prims`/`hits` counters reflect live frame data.

Smoke test (requires Playwright Chromium and Pillow; in this WSL setup use the libs in `/tmp/hg-browser-libs`):

```sh
LD_LIBRARY_PATH=/tmp/hg-browser-libs/usr/lib/x86_64-linux-gnu python3 examples/playground/smoke.py http://127.0.0.1:8124/
```

## Integrating the core

Stability note: the core IR (`Frame`, `Prim`, `Hit`, `Theme`) is the contract for
integrators; the 32 chart builders are experimental and subject to change.

To compute geometry, you only need the `hemocharts` package:

```blood
let theme = hemocharts.Theme.blood()
let frame = chart.render(theme)          // or hemocharts.themed(chart, theme)
```

`hemocharts.layout(chart)` returns a `Frame` with dimensions, `prims`, `hits`,
`legend_items`, and `x_map`/`y_map`/`y2_map`. A custom renderer can iterate
over `frame.prims` without importing Blood UI. To test only the core:
`blood test packages/core`.

SVG output lives in `hemocharts.svg`: `hemocharts.svg.render(chart)` for a `Chart`
or `hemocharts.svg.svg(frame)` for an already computed frame. The Blood UI adapter
(`hemocharts.ui.adapter_canvas.paint_colored`) preserves frame colors and ink
style; `hemocharts.ui.adapter.paint` lets you supply your own styles. See
`packages/core/README.md` for the API covering all chart builders, themes,
patterns, scales, animation, rectangular selection, and index ordering.

## License

MIT — see [LICENSE](LICENSE).
