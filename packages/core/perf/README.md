# hemocharts core perf

Reproducible native benchmark for the two hot paths of the core package:
`layout(Chart) -> Frame` and `hit_test(Frame, x, y, tolerance)`.

`bench.sh` is self-contained: it never writes into this checkout. It creates a
throwaway Blood package under `/tmp`, copies the core sources it needs into it,
generates the benchmark entry there, builds it natively and runs it.

## Run

From the repo root, from this directory, or from anywhere else:

```sh
packages/core/perf/bench.sh
```

Requirements:

- WSL2/Linux (tested on Ubuntu under WSL2) with `blood` 0.0.19+ on `PATH`
  (or point `BLOOD` at it), Clang 16+, and a POSIX shell.
- GNU `date` for nanosecond timestamps; other `date`s fall back to whole
  seconds for the build/run totals (the in-program timings are unaffected).

Environment overrides:

| Variable | Meaning |
|---|---|
| `BLOOD` | compiler to use (default `blood`) |
| `KEEP=1` | keep the generated package directory instead of deleting it |

The generated directory is `/tmp/hemocharts-perf.XXXXXX` (or under `$TMPDIR`);
it is removed on exit unless `KEEP=1`.

## What is measured

The benchmark entry builds scatter charts with **1k, 10k and 100k points**.
Coordinates come from a deterministic Park-Miller LCG, so every run draws the
same data. For each size:

- **`layout_ns`** - fastest of 3 timed `layout(Chart)` calls.
- **`hit1000_ns`** - fastest of 3 timed runs of 1000 `hit_test` queries over
  the frame produced by that layout, with query points drawn from the same
  LCG family and a tolerance of 2.0.
- **`prims`** - number of primitives in the frame (last repetition).
- **`hits`** - how many of the 3000 queries (1000 x 3 repetitions) returned a
  `Hit`.
- **`checksum`** - accumulated over all repetitions: the sum of prim
  coordinates (quantized to 1/1024 unit) plus a key built from each hit's
  `prim`, `point` and `series`. It is printed so the optimizer cannot drop the
  work, and two runs of the same binary produce the same value.

`layout` already records one `Hit` per drawn primitive for scatter series. The
entry also fills `Frame.hits` with one `Hit` per primitive if a frame ever
comes back without hits, so the hit benchmark always has work.

Timing inside Blood uses `std.sys.Clock.now()` (monotonic nanoseconds) with
`provide { std.sys.Clock.Live, std.sys.SystemStdio }` - the narrowest services
the entry actually needs; no `std.sys.Host` bundle is required.

## Indexed versus linear selection

Run `python3 packages/core/perf/compare_index.py` from the repository root.
This separate native comparison uses a 1200 by 800 frame, a radius of 3,
a tolerance of 1 and deterministic integer coordinates. The chart has no
legend. Each size alternates the order of the indexed and unindexed modes,
discards a warm-up pair and reports the median of 21 runs in milliseconds.
Layout includes the index build when enabled. Each query batch contains 1000
lookups. The script checks the sum of selected point indices plus one across
all modes and runs. It does not measure renderer performance.

The comparison uses a different dataset and viewport from `bench.sh`.
Compare modes within a script, not timings between the scripts.

## Limits

- Best-of-3 only: there is no long warm-up phase, so the first repetition still
  carries allocator and page-fault warm-up; the minimum hides most of it.
- `Clock.now()` resolution is platform dependent; very short phases (1k
  layout) may quantize on coarse clocks.
- Queries cover the whole frame, including margins. With indexing enabled,
  most misses only visit nearby buckets. Dense overlaps may still scan many hits.
- Build time includes compiler cache effects; a cold build is slower than a
  warm one.

## Cross-check in Chromium

Run `python3 -B packages/core/perf/compare_chartjs.py /path/to/chart.umd.js`
with Playwright Chromium, Blood, Clang and wasm-ld available. The comparison
uses a local UMD bundle, tested with Chart.js 4.4.9 from the npm distribution
(`dist/chart.umd.js`, SHA-256
`de315773454b6076b63990bfa05ce5155a37f71992c87d7bb5f9a2ea698697ef`).
No charting package is added to Hemocharts dependencies.

The dataset and queries match `compare_index.py`. The two browser workloads
run in the same page at DPR 1. Chart.js uses a fixed plot rectangle and bounds
matching the Hemocharts output, no animation, and point mode including margins.
Each engine gets one discarded iteration followed by 21 samples. The output
reports medians and nearest-rank p95 for batches in milliseconds. Each of the
1,000 selected IDs per size is checked against native output outside the timed
region. For overlaps the last intersecting index is used. Chart.js returns an
array of all intersections whereas Hemocharts returns only the topmost one.

Hemocharts Wasm layout returns a frame handle and builds the selection index.
The hit measurement includes 1,000 JavaScript-to-Wasm calls. Chart.js update
runs on a pre-existing chart and cancels drawing in beforeDraw. Its draw
measurement times the canvas API call, without waiting for presentation.
These are different preparation pipelines. Only Chart.js draws pixels here.
No GPU completion, end-to-end rendering speed or FPS is inferred.

## Playground chart benchmark

With the playground served (`python3 examples/playground/serve.py`), run:

```sh
LD_LIBRARY_PATH=/tmp/hg-browser-libs/usr/lib/x86_64-linux-gnu \
    python3 packages/core/perf/bench_playground.py http://127.0.0.1:8124/
```

The URL defaults to `http://127.0.0.1:8124/`; `--json` emits machine-readable
results for before/after optimization comparisons. Requires Playwright Chromium.

At a 960x740 viewport the script visits all 30 chart buttons and measures 5
steady-state full-frame renders (symmetric `pattern` toggles at a fixed
halftone pattern) and 5 `pointermove` hover renders per chart. It instruments
`CanvasRenderingContext2D.prototype` (`fillRect`, `roundRect`, `arc`, `fill`,
`stroke`, `fillText`) and `performance.now()`, reporting median times in ms,
median Canvas 2D call counts, and the `BENCHMARKS` HUD `prims` / `hits`
counters in a table sorted slowest first. Flags mark `SLOW_RENDER` and
`SLOW_HOVER` above 16.6 ms, `HIGH_FILLS` above 300 `fill`, and `HIGH_CALLS`
above 4000 `fillRect + roundRect + arc + fill`.
