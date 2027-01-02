# Changelog

All notable changes to this project are documented here, following
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.
Versions track the package release and, where applicable, the supported Blood
toolchain (`vX.Y.Z-bloodA.B.C`).

## [Unreleased]

## [v0.8.0-blood0.0.30] - 2027-01-02

### Added

- Official zero-dependency Canvas 2D host in `packages/web/js/canvas_host.js` (with `packages/web/README.md` and Node unit tests in `packages/web/js/canvas_host.test.mjs`) as the single source of truth for `hemocharts.web.pack_frame` v2, adding `PACK_VERSION`, `loadWasmBytes`, `decodePackedBytes`, `opts.fontFamily`, and thin-strip seam overlap for solid rasterized areas.

### Changed

- `hemocharts.export.svg` and `svg_named` now render `FillPattern.Halftone` directly as merged Bayer `<path>` geometry per color via `hemocharts.halftone_rects`, matching Canvas 2D output while shrinking halftone SVG size by ~65% and collapsing thousands of `<rect>` nodes into a handful of `<path>` elements.
- `examples/site/build_docs.sh` installs `packages/web/js/canvas_host.js` into `examples/playground/web/js/canvas_host.js` (untracked in git via `.gitignore`).

## [v0.7.6-blood0.0.30] - 2027-01-01

### Changed

- Updated the Blood toolchain and official dependencies to `0.0.30` across `workspace.blood`, `package.lock`, CI workflows, scripts, and documentation. Blood 0.0.30 has no `std`/`pkg` API changes; `blood check`, `blood lint`, and all 514 tests pass on the existing sources.
- Pinned the export benchmark workflow actions (`actions/setup-go`, `dtolnay/rust-toolchain`, `actions/upload-artifact`) to full commit SHAs and updated the Blood scan workflow to `blood-scanner` action `v0.20.1`, resolving the `GITHUB_ACTION_UNPINNED` findings.

## [v0.7.5-blood0.0.28] - 2026-12-30

### Changed

- Enabled `/Filter /FlateDecode` zlib stream compression and `PdfState` graphics-state deduplication in `hemocharts.export.pdf`, shrinking generated PDFs by 4×–8× across workloads while keeping full vector fidelity and updating PDF stream checks in `packages/export/export_tests.blood` and `examples/qa/verify_oracle.py`.
- Optimized `hemocharts.export.png` (opaque axis-aligned rectangle interior fast path, scanline-clipped line rasterizer with squared-distance early reject, opaque-destination blending fast path, 4-byte-step Sub-filter loop, lazy font decoding, and zero-clone 1× rendering) while keeping PNG output 100% byte-identical.
- Updated static export benchmark results (`benchmarks/RESULTS.md`) and benchmark documentation (`benchmarks/README.md`).

## [v0.7.4-blood0.0.28] - 2026-12-30

### Changed

- Benchmark result JSON is now a compact summary: one row per engine/workload/format with `median_ms`, `p95_ms` and `bytes` (plus `layout_ms`/`encode_ms` for hemocharts); raw per-sample arrays and redundant `min_ms` values are no longer written to the repository.
- Benchmark result PRs (`benchmarks/RESULTS.md` / `benchmarks/results/**`) no longer trigger `CI`, `Blood scan` or `Export benchmarks` workflow runs via `pull_request` path filters (in addition to skipping result branches in job guards).

## [v0.7.3-blood0.0.28] - 2026-12-30

### Changed

- Recorded the static export benchmark results for `v0.7.2-blood0.0.28` in `benchmarks/RESULTS.md` and `benchmarks/results/v0.7.2-blood0.0.28.json`.
- Benchmark result PRs (`benchmarks/*` branches) now skip the redundant `CI`, `Blood scan` and `Export benchmarks` PR validation runs; pushes to `main` that only update benchmark results also skip `CI` and `Blood scan`.

## [v0.7.2-blood0.0.28] - 2026-12-30

### Added

- Static export benchmark harness in `benchmarks/` comparing native `hemocharts.export` SVG/PDF/PNG output against matplotlib, pygal, ggplot2, plotters and gonum/plot, plus `.github/workflows/benchmark.yml` to run it on release tags/manual dispatch and open a PR with `benchmarks/results/<version>.json` and `benchmarks/RESULTS.md`.
- Live 60 fps ECG sliding-window panel in the European observability dashboard (`examples/playground/web/js/stream.js`, `examples/site/dashboard.blood`).

### Changed

- Removed browser Canvas 2D comparisons against Chart.js, ECharts and uPlot (`compare_suite.py`, `compare_chartjs.py`, the live `benchmark.html` demo and its CDN dependencies); cross-library performance tracking now focuses on static export.
- Updated the Blood toolchain and official dependencies to `0.0.28` across workspace, lockfile, CI workflows, scripts and documentation.
- Faster core layout/selection and Canvas host path handling: single-pass extents with explicit-bound short-circuit, hash-set deduplication in `select_rect`, typed-array packed-frame decoding, 64-segment round-cap line chunking and batched circle painting.

## [v0.7.1-blood0.0.27] - 2026-12-30

### Changed

- Updated the Blood toolchain and official dependencies to `0.0.27` across the workspace, `package.lock`, CI workflows, scripts, and documentation, and added explicit `.clone()` calls in `playground.hover_label` for Blood 0.0.27's stricter ownership checks.
- Eliminated 82 unnecessary `.clone()` calls in `packages/core` (fixing all `needless_clone`, `clone_in_loop`, and `clone_then_clear` lints in production code, hoisting loop-invariant color strings, and using `std.mem.take` in polygon clipping), plus `blood lint --fix` cleanups.
- Display the library version in the docs topbar using brand wordmark typography and drop stale test counts.

## [v0.7.0-blood0.0.26] - 2026-12-29

### Added

- New WebGL2 FX materials in `hemocharts.fx` (`Material.Mercury`, `Material.Caustics`, `Material.Thermal`) and contrast pill badges behind percentage/sector labels in `stacked_bar_100` and `sunburst`.
- Expanded the independent Python/NumPy oracle (`examples/qa`) from 14 to 34 checks covering sunburst, chord, parallel coordinates, stacked area, 100% stacked area/bar, `ErrorBar`, `HeatmapLabels`, hexbin, streamgraph, radar, Venn inclusion-exclusion, ridgeline KDE, candlestick OHLC + Doji, calendar matrix weekday indexing, `reveal`/`interpolate_eased` animation, PNG pixel/CRC/DPI decoding, PDF structural checks, deterministic SHA-256 export goldens (`examples/qa/goldens.json`), and a local gitignored visual preview (`examples/qa/out_goldens.html`).
- Optional heatmap row/column labels and in-cell value annotations (`HeatmapLabels`) in `heatmap` and `heatmap_themed`.
- Stacked area (`stacked_area`), 100% stacked area (`stacked_area_100`), and 100% stacked bar (`stacked_bar_100`) charts with clickable legend re-stacking/re-normalization, gallery cards, Playground and Studio support (41 chart types).
- Per-point vertical error bars (`ErrorBar`, `ErrorBar.symmetric`, `Series.error_bars`, `Series.error_color`, `Series.with_errors`, `Series.with_error_bars`) across bar, grouped bar, line and scatter series, with automatic Y-domain expansion and bar-label clearance.
- Mark highlight helpers (`highlight`, `highlight_with`, `HighlightStyle`, `HighlightStyle.for_theme`), frame-space tooltips (`tooltip`, `tooltip_with`, `TooltipStyle`, `TooltipStyle.for_theme`), `Interaction.highlight`, `zoom_pan_chart`, `apply_hidden` / `toggle_hidden`, `contrast_ink`, `prim_anchor` / `hit_anchor`, and `histogram_bins` (`HistBin`) in `hemocharts` core, reused by the gallery and Playground.
- Parallel coordinates with independent scales, row colors and segment tooltips.
- Sunburst and chord diagrams with selectable sectors and ribbons, gallery examples, and Playground and Studio support.

### Changed

- Moved `packages/gallery` (`hemocharts.gallery`) to `examples/gallery` (replacing the legacy 30-chart static SVG gallery) so `packages/` contains only library packages.

## [v0.6.1-blood0.0.26] - 2026-12-28

### Changed

- Updated the Blood toolchain and official dependencies to 0.0.26 across the workspace, CI, and documentation.

## [v0.6.0-blood0.0.25] - 2026-12-28

### Breaking Changes

- **Renamed `packages/svg` (`hemocharts.svg`) to `packages/export` (`hemocharts.export`)** to reflect static SVG, PNG, and vector PDF export in one zero-dependency package.
  - **Migration:** update your dependency from `--path=packages/svg --name=hemocharts.svg` to `--path=packages/export --name=hemocharts.export`, and replace `hemocharts.svg.*` calls with `hemocharts.export.*`.
- **`boxplot` outlier markers** now default to each group's color instead of `theme.accent` so multi-group box plots remain distinguishable. Pass `BoxOptions { outlier_color: theme.accent }` to `boxplot_with` to keep a uniform accent color.

### Added

- **Pure-Blood PNG and vector PDF exporters** in `hemocharts.export` (`png`, `png_scaled`, `png_dpi`, `png_with`, `render_png*`, `PngOptions`, `pdf`, `pdf_named`, `render_pdf*`) with analytical SDF antialiasing, embedded 12×24 SDF monospace font, PNG `Sub` scanline filtering, and `pHYs` DPI metadata.
- **Chart titles and subtitles:** optional `Chart.title` and `Chart.subtitle` fields with automatic top-margin reservation above the legend and plot area.
- **Multi-panel subplot grid:** `hemocharts.grid(frames, GridOptions)` composes multiple `Frame`s into a single static composite `Frame` (compatible with SVG, PNG, PDF, Canvas 2D, and Web).
- **Enhanced box plots:** `BoxOptions` and `boxplot_with` add Y-axis labels (`value_label`), logarithmic value scales (`log: true`), and configurable outlier colors (`outlier_color`).
- Extracted gallery fixtures into a standalone `packages/gallery` package.
- `api.py` now fetches full function documentation for the generated API reference.

### Changed

- Enabled vertical X-sweep hover crosshair on the Logarithmic axis gallery card.
- Improved wordcloud glyph width estimation and spiral packing.
- GitHub Pages now deploys on stable `v*` release tags (and manual `workflow_dispatch`) after verifying `main` ancestry and `CHANGELOG.md`, so live docs stay aligned with the latest published tag.
- Updated the `blood-scanner` GitHub Action to v0.12.2.

### Fixed

- **Log and extreme-magnitude tick labels:** switched `tick_label` to scientific notation for extreme magnitudes (`|v| < 1e-4` or `|v| >= 1e6`) with step-driven mantissa precision and subnormal protection, and removed the 15-decimal cap in `snap_tick` so wide log axes (e.g. 32 decades) and tiny linear axes never collapse to duplicate `"0"` labels (reported in `AmiraliFirouzi/BLOOD-ML-LAB`).
- Fixed ridgeline edge KDE height and highlight recipe focus.

## [v0.5.0-blood0.0.25] - 2026-12-28

### Added

- Declarative `Interaction`, `Crosshair` guides, and `hemocharts.ui.show`.
- Per-series stroke and marker styles, demonstrated in the Cookbook.
- Shared Halftone geometry in Blood across UI and Canvas.
- Compiled Cookbook recipes and generated API reference.
- Full public API documentation across packages, with coverage enforced in CI
  and the README.

### Changed

- Playground charts now render from packed Frames using the locked Blood UI renderer.

## [v0.4.1-blood0.0.25] - 2026-12-27

### Added

- Shared packed Frame encoder in `packages/web` and a unified Canvas 2D host.
- Shared tooltip, cursor, brush, and selection logic extracted into `packages/core`.
- Interactive visual dependency tree in the showcase.

### Changed

- Moved FX palettes, GPU buffers, and animation clock into `packages/fx`.
- Clarified the thin JS host role and corrected primitive counts in site docs.

### Fixed

- Halftone area strips in `canvas_host.js` and the violin pick index in the dashboard.
- Matched `adapter_canvas` halftone grid step and dot budget in `canvas_host.js`.

## [v0.4.0-blood0.0.25] - 2026-12-27

### Added

- Python numerical oracle (NumPy/SciPy/Decimal/UTC) with a CI verification check.
- Core mathematical invariant and hostile-input property tests.
- Six-panel cross-filtered European observability dashboard demo.
- `GraphLayout` (Force, Layered, Circular, Grid), `GraphOptions`, and `graph_with`.
- `TickFormat` (Compact, Percent, Affix), rich annotations (`YBand`, `XBand`,
  `Callout`), and log minor ticks.
- Vertical crosshair X-sweep hover and compact matte tooltips.
- Continuous translucent `error_band` confidence ribbon and bold text in `Prim.Text`.
- Analytic antialiasing, C1 monotone cubic curve smoothing, and cleaner FX styling in `hemocharts.fx`.

### Changed

- Upgraded workspace, lockfile, CI, and docs to Blood 0.0.25.
- Moved playground interaction, brush, and dashboard state to Blood Wasm.
- Moved studio FX picking, buffers, palettes, and clock to Blood Wasm.
- Built GitHub Pages docs and `surface.wasm` in CI instead of committing them.
- Added a SHA-pinned Blood scan workflow and `SECURITY.md`.

### Fixed

- Missing gallery hover crosshair and highlight quads.
- Annotation `Callout` legibility (contrast pill and side placement).

## [v0.3.0-blood0.0.23] - 2026-12-26

### Added

- Optional `hemocharts.fx` WebGL2 materials package with `custom_material_fragment`
  and a studio playground.
- Accessible SVG titles and descriptions plus keyboard navigation for gallery charts.
- FX documentation page.

### Changed

- Upgraded workspace, CI, playground Wasm, and docs to Blood 0.0.23.

## [v0.2.3-blood0.0.22] - 2026-12-24

- Added Choropleth (35 chart types) with Equirectangular/Mercator projections and a
  `from_geojson` helper, plus statistical oracles and edge-case tests.
- Fixed violin IQR/median rendering, HBar halftone orientation, Venn labels, and
  Sankey duplicate-link aggregation.

## [v0.2.2-blood0.0.22] - 2026-12-24

- Added Venn and Dumbbell builders (34+ chart types), `FillPattern.Crosshatch`, and
  a Demos hub page.
- Added interactive Brush + Linked Views demo and pinned the Blood 0.0.22 toolchain.

## [v0.2.1-blood0.0.22] - 2026-12-24

- Added a live four-engine browser benchmark page, a 60 fps ECG streaming demo, and
  `svg.render_themed` with an external-consumer CI check.
- Upgraded to Blood 0.0.22 and rebuilt docs, CI, and the Wasm playground.

## [v0.2.0-blood0.0.21] - 2026-12-24

- Reached 32 chart types (Ridgeline, Streamgraph, Slopegraph, Hexbin) with a
  Cookbook examples page and shared Wasm gallery.
- Upgraded to Blood 0.0.21 with true alpha (`#rrggbbaa`) support and added the first
  `blood check` / `blood test` CI workflow.

## [v0.1.1] - 2026-12-23

- Updated to Blood 0.0.20 and rebuilt the docs site and Wasm playground.

## [v0.1.0] - 2026-12-23

- Initial experimental pre-alpha release of hemocharts (renamed from Hemogram).
- Core, SVG, UI, and Wasm bridge split into packages with 30 chart types, themes,
  fill patterns, animations, and an interactive playground.
- Added a Blood-generated GitHub Pages site, MIT license, and a multi-library
  benchmark suite (Chart.js, ECharts, uPlot).
