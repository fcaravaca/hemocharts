<p align="left">
  <img src="assets/hemocharts-lockup.svg" alt="HEMOCHARTS" height="64">
</p>

> [!NOTE]
> **Pre-1.0 (active development).** Core scales, projections, statistical builders, and exporters are verified by the Blood test suite and an independent Python numerical oracle (`examples/qa/verify_oracle.py` against NumPy, SciPy, Decimal, and UTC), though APIs may still evolve before `1.0`.
>
> **Blood compatibility:** Blood itself is in active pre-1.0 development and upstream language/stdlib changes may break this repository. **Last tested Blood version:** `0.0.30`.
>
> **Live docs & WebAssembly playground:** https://fcaravaca.github.io/hemocharts/

A charting library written in Blood: a zero-dependency core turns data into a
renderer-independent `Frame`, pluggable renderers draw that frame as SVG, Canvas
2D, or WebGL2 (`hemocharts.fx`), and an interactive playground compiles to
WebAssembly.

## Install

```sh
blood new demo && cd demo
blood pkg add github:fcaravaca/hemocharts@v0.8.0-blood0.0.30 --path=packages/core --name=hemocharts
blood pkg add github:fcaravaca/hemocharts@v0.8.0-blood0.0.30 --path=packages/export --name=hemocharts.export
blood pkg lock
```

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
    let doc = hemocharts.export.render_themed(chart, hemocharts.Theme.blood())
    std.sys.Stdio.write_out("${doc}\n")?
}
```

Run with `blood run > chart.svg`.

`Series.line`, `Series.bar`, `Series.area`, `Series.smooth`, `Series.step` and
`Series.scatter` return ordinary `Series` structs (`name`, `color`, `stack`,
`secondary`, `hidden`, `bar_labels`, `breaks`), `Chart` accepts optional
`title` and `subtitle` headers, `chart.render(theme)` lays out a
`hemocharts.Frame` in one call, and `hemocharts.grid(frames, GridOptions { ... })`
composes multiple frames into a single multi-panel figure.

## 41 chart types

| Family | Chart types | Core entry points |
| --- | --- | --- |
| Cartesian (15) | Bars (vertical & horizontal), grouped bars, stacked bars, 100% stacked bars, line, smooth, step, area, stacked area, 100% stacked area, stem, scatter, bubble, logarithmic axis, dual Y | `categories_with`, `hbar`, `Series.bar`, `stacked_bar_100`, `Series.line`, `Series.smooth`, `Series.step`, `Series.area`, `stacked_area`, `stacked_area_100`, `Series.scatter`, `.Stem`, `.Bubble`, `Axis.kind = .Log`, `Series.secondary` + `Chart.y2` |
| Statistical (7) | Histogram, boxplot, error band, violin, ridgeline, hexbin, dumbbell | `histogram`, `boxplot`, `boxplot_with`, `error_band`, `violin`, `ridgeline`, `hexbin`, `dumbbell` |
| Financial (2) | Candlestick, waterfall | `candlestick`, `waterfall` |
| Radial (3) | Pie, doughnut, radar | `pie`, `doughnut`, `radar`, `radar_labeled` |
| Hierarchical, relational, matrix & geo (11) | Heatmap, treemap, node-link graph, wordcloud, Sankey, slopegraph, Venn, choropleth, Sunburst, Chord diagram, [parallel coordinates](packages/core/README.md#parallel-coordinates) | `heatmap`, `treemap`, `graph`, `wordcloud`, `sankey`, `slopegraph`, `venn`, `choropleth`, `sunburst`, `chord`, `parallel_coordinates` |
| Temporal (3) | UTC time series, contribution calendar, streamgraph | `Axis.kind = .Time`, `calendar_matrix`, `streamgraph` |

The live playground also includes two `Bubble` stress-test clouds
(`Bench 2k` with spatial `HitIndex` zoom/pan and `Bench 20k` with batched Canvas
2D circles).

## Themes and fill patterns

Built-in themes are `Theme.light()`, `Theme.dark()`, `Theme.blood()` (`#090909`
canvas with `#ff4057` accents), `Theme.blood_vault()` (dark editorial variant
with halftone bars), and `Theme.blood_paper()` (light print variant).

`FillPattern` supports `.Solid`, `.Halftone`, `.Scanlines`, `.Stipple`,
`.Hatch`, and `.Crosshatch`, configurable via `theme.pattern`, `theme.pattern_ink`, and
`theme.pattern_scale`:

```blood
let theme = hemocharts.Theme.blood()
theme.pattern = .Hatch
theme.pattern_ink = "#090909"
theme.pattern_scale = 2.0
let frame = chart.render(theme)
```

## Animation and FX

### Frame transitions (`packages/core`)

`reveal(frame, t, easing)` animates a single frame from zero geometry while
keeping axes, grid, legend, and labels static. `interpolate_eased(from, to, t,
easing)` blends two compatible frames along `.Linear`, `.EaseIn`, `.EaseOut`, or
`.EaseInOut` while preserving hit identity and rebuilding the spatial index.

```blood
let frame = hemocharts.reveal(chart.render(theme), t, .EaseInOut)
let next = hemocharts.interpolate_eased(previous_frame, frame, t, .EaseOut)
```

### Animated materials (`hemocharts.fx`)

[Open the FX playground](https://fcaravaca.github.io/hemocharts/fx.html) to try
animated WebGL2 materials on gallery charts. `packages/fx` reuses geometry from
a Blood `Frame`: Blood prepares palettes and GPU buffers at build time, a small
Blood WebAssembly module (`examples/studio/interaction.blood`) handles picking,
hover, keyboard navigation, pinned selections, and the animation clock, and the
browser host uploads geometry/masks and compiles the GLSL shaders. Switch
materials without changing the layout or the selected mark.

Add `packages/fx` with
`blood pkg add github:fcaravaca/hemocharts@v0.8.0-blood0.0.30 --path=packages/fx --name=hemocharts.fx`
(or use a workspace checkout).

## Structure

Start with [the package guide](https://fcaravaca.github.io/hemocharts/#packages).

### Library packages

| Path | Package | Contents |
| --- | --- | --- |
| `packages/core` | `hemocharts` | Pure model (`Chart`, `Series`, `Axis`, `Annotation`, `Theme`, `FillPattern`), titles/subtitles, scales, ticks, layout to `Frame`/`Prim`, multi-panel `grid`, builders for all chart types, `hit_test`, `select_rect`, highlights/tooltips, zoom/pan, patterns, and frame interpolation. Zero dependencies. |
| `packages/export` | `hemocharts.export` | Static exporters: SVG (`svg`, `svg_named`), PNG (`png`, `png_dpi`, `png_scaled`, `png_with`, `render_png*`) and vector PDF (`pdf`, `pdf_named`, `render_pdf*`). Zero external dependencies. |
| `packages/ui` | `hemocharts.ui` | `Frame` -> `ui.View` adapters (`adapter_canvas` for vector-triangle Canvas 2D / WebGPU rendering and `adapter` for custom styles). |
| `packages/web` | `hemocharts.web` | Binary `Frame` encoder for Canvas 2D (`pack_frame`), the official zero-dependency JS Canvas 2D host ([`packages/web/js/canvas_host.js`](packages/web/js/canvas_host.js), see [packages/web/README.md](packages/web/README.md)), and a bridge over `ui.web` (`open`/`close`/`step`/`edit`/`read_*` helpers for Wasm `@export` entry points). |
| `packages/fx` | `hemocharts.fx` | Optional animated materials and GLSL ES 3.00 shader sources for WebGL2. |

### Workspace examples

Internal demos and site generators under `examples/` (not meant to be consumed as library dependencies):

- `examples/playground` — interactive Wasm playground, 41-card gallery, brush + linked histogram, 6-panel dashboard, and 4-engine benchmark.
- `examples/studio` — WebGL2 FX lab and Wasm interaction module (`interaction.wasm`).
- `examples/site` — static documentation and showcase site generator (`docs/`).
- `examples/gallery` — shared deterministic fixtures for the 41 gallery cards used by `site`, `playground`, and `studio`.
- `examples/preview` — standalone HTML/SVG gallery (no UI or Wasm required).
- `examples/qa` — numerical verification dump for the NumPy/SciPy oracle.

## PNG and PDF export

`hemocharts.export` also exports static PNG and vector PDF from a `Frame` or `Chart`:

```blood
let frame = chart.render(hemocharts.Theme.blood())
let png_bytes = hemocharts.export.png_dpi(frame.clone(), 192u32) // 2× Retina PNG with pHYs DPI
std.sys.Fs.write("chart.png", png_bytes)?

let pdf_bytes = hemocharts.export.pdf(frame)
std.sys.Fs.write("chart.pdf", pdf_bytes)?
```

`png(frame)` and `pdf(frame)` take a laid-out `Frame`; `png_dpi(frame, 192u32)`, `png_scaled(frame, 2.0)` and `png_with(frame, PngOptions { scale: 2.0, dpi: 192u32 })` render at higher pixel density with `pHYs` DPI metadata. PNG uses analytical SDF antialiasing and an embedded SDF font; PDF remains vector and uses standard Helvetica fonts.

## Integrating the core

The core IR (`Frame`, `Prim`, `Hit`, `Theme`) is the contract for integrators;
chart builders are pre-1.0 and APIs may still evolve before `1.0`.

`Frame.prims` uses six primitives (`Line`, `Rect`, `Text`, `Circle`, `Sector`,
`Polygon`) plus a `Hit` spatial index (`hit_test`, `select_rect`) and axis maps
(`x_map`, `y_map`, `y2_map`). A custom renderer can iterate `frame.prims`
without importing Blood UI or SVG. See [packages/core/README.md](packages/core/README.md)
for the full core API.

## Accessibility

Use `hemocharts.export.svg_named(frame, title, description)` for a localized SVG
title and description, and provide equivalent `alt` text when embedding via
`<img>`. In the showcase and cookbook, Tab focuses each chart, arrow keys move
the cursor (Shift for fine steps), Enter/Space toggles legend items, and Escape
dismisses the cursor.

## Benchmarks

Native core layout/hit benchmarks live in
[packages/core/perf/README.md](packages/core/perf/README.md). Cross-library
static export benchmarks (SVG/PDF/PNG against matplotlib, pygal, ggplot2,
plotters and gonum/plot) live in [benchmarks/README.md](benchmarks/README.md);
latest recorded numbers and per-release JSON live under `benchmarks/results/`
and [benchmarks/RESULTS.md](benchmarks/RESULTS.md).

## Development

Requires [Blood](https://github.com/anomalyco/blood) `0.0.30`, `clang` 16+ /
`lld` / `gcc` for native builds, `clang` 19+ and `wasm-ld` 19 (`BLOOD_WASM_LD`)
for `--target wasm32`, and Python 3.9+ for the API reference, local server
and numerical oracle.

Document public declarations, struct fields and enum variants with `///`
comments in English, before any `@derive` attributes. CI checks the metadata
reported by `blood map` and `blood show`. Edit the package sources and
`examples/site/`, then regenerate the site instead of editing `docs/`.

```sh
# Check and test the workspace
blood check
blood test

# Check public API documentation without building the site
python3 examples/site/api.py --check

# Fetch the locked runtime and build the site, including both Wasm modules
blood pkg fetch
bash examples/site/build_docs.sh

# Run the numerical oracle (requires numpy and scipy)
blood run qa.main && python3 examples/qa/verify_oracle.py

# Serve the local playground at http://127.0.0.1:8124/
python3 examples/playground/serve.py 8124
```

Standalone SVG preview:

```sh
blood run preview.main    # writes examples/preview/preview.html
```

## License

MIT — see [LICENSE](LICENSE).
