# Changelog

All notable changes to this project are documented here, following
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.
Versions track the package release and, where applicable, the supported Blood
toolchain (`vX.Y.Z-bloodA.B.C`).

## [Unreleased]

### Added

- Extracted gallery fixtures into a standalone `packages/gallery` package.
- Added pure-Blood PNG and vector PDF exporters in `packages/svg`.
- `api.py` now fetches full function documentation for the API reference.

### Changed

- Improved wordcloud glyph width estimation and spiral packing.
- Updated the `blood-scanner` GitHub Action to v0.12.2.

### Fixed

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
