# hemocharts core performance results

Measured on 2026-12-23 in WSL2 Ubuntu on the checked-out tree at commit `b6126d6a2cd28c8393a370902416319dee4399da`. All numbers below are **measured**, not estimated. No JavaScript dependency was added to the repository: the comparison bundles live only in `/tmp/hc_bench_libs/`. No `git commit` was made.

## Executive summary

- **Native `layout` + 1000 indexed `hit_test` queries** (best of 3, `bench.sh`): **0.069 ms + 0.046 ms** at 1k points, **1.29 ms + 0.082 ms** at 10k, **7.35 ms + 0.33 ms** at 100k scatter points.
- **Indexed vs linear selection** (median of 21, `compare_index.py`): at 100k points, querying 1000 hits takes **0.17 ms indexed** vs **98.95 ms linear** (~570x), at the cost of **8.88 ms vs 3.67 ms** for layout (index build).
- **Chromium cross-library suite** (1200x800, DPR 1, 1 warmup + 21 samples, p50/p95): for 20k scatter points, `hit1000` p50 is **0.3 ms** for hemocharts Wasm vs **96.2 ms** Chart.js 4.4.9, **277.6 ms** ECharts 5.6.0 and **6.2 ms** uPlot 1.6.32 (uPlot via a documented JS hit-test adapter). All 1000 selected IDs match the native reference for every scatter and line workload on Chart.js and uPlot, and for every scatter workload on ECharts.
- **Honest caveat:** those ratios compare an indexed Wasm geometry/hit engine against JS libraries that mostly perform linear hit scans and/or synchronous canvas painting. hemocharts Wasm **does not draw pixels** in these measurements; its actual canvas/SVG renderer is a separate JS layer not timed here. Do not present these numbers as end-to-end frame time or FPS.

## Exact measured environment

| Item | Value |
|---|---|
| CPU | AMD Ryzen 9 8940HX with Radeon Graphics |
| Topology | 16 cores / 32 threads, x86_64, 32 logical CPUs; L1d 512 KiB (16x), L2 16 MiB (16x), L3 32 MiB |
| OS / kernel | Linux OMEN 6.18.33.2-microsoft-standard-WSL2 #1 SMP PREEMPT_DYNAMIC Thu Jun 18 21:54:43 UTC 2026 x86_64 GNU/Linux |
| Compiler | `blood 0.0.19 (#5e13f0cd, store vintage #c0ae8ad1)` |
| Browser | Playwright Chromium **151.0.7922.34** (`chromium-1234`, headless) |
| Python | 3.14.4 |
| Generated core Wasm fixture | 149313 bytes, SHA-256 `d896d277e17262a7c84764ae71f0458cd0a2c6e20434f7b314c2c12c3943270f` |
| Repo HEAD | `b6126d6a2cd28c8393a370902416319dee4399da` |

### Compared JS bundles (downloaded outside the repo to `/tmp/hc_bench_libs/`)

| Library | Version | File | Bytes | SHA-256 |
|---|---|---|---|---|
| Chart.js | 4.4.9 | `chart.umd.js` | 206670 | `de315773454b6076b63990bfa05ce5155a37f71992c87d7bb5f9a2ea698697ef` |
| ECharts | 5.6.0 | `echarts.min.js` | 1034102 | `bf4a223524e40b77c304bec67e1222cf551f14880cf42c69dc046558e11c07b1` |
| uPlot | 1.6.32 | `uPlot.iife.min.js` | 51081 | `19c8d4c6ad88929a79f4ae49d6f7161566dfd0ba3d15cc495e974f787eb78f1f` |

Download sources (bundles only; never installed into the repo):

```sh
mkdir -p /tmp/hc_bench_libs
curl -fsSL -o /tmp/hc_bench_libs/chart.umd.js https://cdn.jsdelivr.net/npm/chart.js@4.4.9/dist/chart.umd.js
curl -fsSL -o /tmp/hc_bench_libs/uPlot.iife.min.js https://cdn.jsdelivr.net/npm/uplot@1.6.32/dist/uPlot.iife.min.js
curl -fsSL -o /tmp/hc_bench_libs/echarts.min.js https://cdn.jsdelivr.net/npm/echarts@5.6.0/dist/echarts.min.js
```

## 1. Native benchmark: `packages/core/perf/bench.sh`

Deterministic Park-Miller LCG scatter data, default `Options { pad: 20 }` on 1200x800, `index_hits` enabled, tolerance 2.0, 1000 random queries, **best of 3** repetitions. Reported times are in milliseconds (`layout_ns / 1e6`, `hit1000_ns / 1e6`).

| Points | Layout p(best) ms | Hit1000 p(best) ms | Prims | Hits (3x1000) | Checksum |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 0.0687 | 0.0464 | 1,037 | 735 | 1644633429 |
| 10,000 | 1.2889 | 0.0823 | 10,037 | 690 | 15079170654 |
| 100,000 | 7.3461 | 0.3263 | 100,037 | 768 | 149439732180 |

Build (warm Blood compiler cache): `build_ms=1065`, total process `run_ms=56`. A prior run gave `build_ms=1691`, layout `0.0715 / 1.3630 / 7.6724` ms and hit1000 `0.0513 / 0.0853 / 0.3726` ms; the checksums matched exactly.

**Fix applied to `bench.sh`:** `prim_key()` in the generated benchmark entry was non-exhaustive after `Prim` gained `Sector` and `Polygon`; Blood 0.0.19 rejected the build. Added deterministic checksum arms for both variants. Scatter checksums are unchanged.

## 2. Native index comparison: `packages/core/perf/compare_index.py`

1200x800 frame, scatter coordinates `(i*142857 % 100003, i*i*71 % 100043)`, radius 3, tolerance 1.0, 1000 fixed queries `(i*59 % 1200, i*97 % 800)`, alternating indexed/linear order, 1 warmup pair discarded, **median of 21 runs**. Layout includes index construction when enabled.

| Points | Mode | Layout p50 ms | Hit1000 p50 ms | Selection checksum |
|---:|---|---:|---:|---:|
| 1,000 | linear (`index_hits=false`) | 0.0302 | 1.7897 | 16195 |
| 1,000 | indexed (`index_hits=true`) | 0.0487 | 0.0498 | 16195 |
| 10,000 | linear | 0.3076 | 15.2978 | 1969042 |
| 10,000 | indexed | 0.7675 | 0.0816 | 1969042 |
| 100,000 | linear | 3.6650 | 98.9502 | 52363202 |
| 100,000 | indexed | 8.8781 | 0.1731 | 52363202 |

Selection checksums are identical across modes, confirming index/linear equivalence. Do not compare absolute times between `bench.sh` and `compare_index.py`: different datasets, tolerances and warm-up discipline.

## 3. Cross-library Chromium suite: `packages/core/perf/compare_suite.py`

### Shared fixture

- Viewport and canvas **1200x800**, **DPR 1**, identical plot rectangle **[64, 1168] x [20, 758]** for all engines.
- Explicit identical axis domains: scatter `[0, 120000]` on both axes with data `x = 5000 + (i*142857 % 100003)`, `y = 5000 + (i*i*71 % 100043)` (keeps every marker center >= 30 px inside the plot rectangle, avoiding clip-radius differences); line `x = i`, `y = 10 + ((i*7919) % 1000) * 0.08`, x domain `[-0.05(n-1), 1.05(n-1)]`, y `[0, 100]`; bars `x = i`, `y = 5 + ((i*2654435761) % 1000) * 0.09`, x domain `[-0.05n, 1.05n]`, y `[0, 100]`.
- 1000 fixed pixel queries `(i*59 % 1200, i*97 % 800)`, identical across engines.
- One discarded warmup + **21 measured iterations**. `p50` = median, `p95` = nearest-rank (19th of 21 sorted samples). All JS timings use `performance.now()`; Wasm layout/hit times are measured in the same page with the same clock.
- Marker geometry aligned: hemocharts `point_radius = 3.0` + tolerance `1.0` = 4 px reach; Chart.js `pointRadius: 3, pointHitRadius: 1` (its `inRange` uses `radius + hitRadius` = 4 px); ECharts `symbolSize: 8` (radius 4 px); uPlot `paths.points({size:[8]})`.
- Bar geometry aligned to `0.64 * plotWidth / domainWidth` px (Chart.js `offset: false, categoryPercentage: 0.8, barPercentage: 0.8`; ECharts `barWidth`; uPlot `paths.bars({size:[barPx]})`).
- ECharts uses `progressive: 0` so all elements are created synchronously; otherwise its default progressive rendering defers most symbols to later animation frames and `findHover` only sees a chunk.

### What each `prepare` and `hit1000` actually times

| Engine | `prepare` | `hit1000` |
|---|---|---|
| hemocharts Wasm | `layout(Chart)` -> `Frame` + spatial hit index. **No pixels drawn.** | 1000 JS->Wasm `pick(frame,x,y)` calls executing `hit_test(f,x,y,1.0)` (topmost hit, point index+1 or 0). |
| Chart.js 4.4.9 | `chart.update('none')` + `chart.draw()` on a pre-existing chart; `parsing: false`, animations/events/tooltip disabled; **paints canvas synchronously** (no GPU wait). | 1000 `getElementsAtEventForMode(..., 'point', {intersect:true, includeInvisible:true})`; last (topmost) intersection's index+1. Linear per-query scan over elements. |
| ECharts 5.6.0 | `chart.setOption(..., {notMerge:true})` + `getZr().flush()` on a canvas-renderer instance; `animation: false`, `progressive: 0`; **paints canvas synchronously** (no GPU wait). | 1000 `zr.handler.findHover(x,y)` calls reading the element's `dataIndex+1` (ECharts/zrender hit path, internal API). |
| uPlot 1.6.32 | Only synchronous `u.setData([ux.slice(), uy.slice()])` (data copy + scale state). **uPlot defers canvas painting to `requestAnimationFrame`**, awaited outside the timed region; paint time is therefore **not included**. | **Custom documented JS adapter, not a uPlot built-in hit API:** `u.setCursor(...)` nearest-x lookup plus a bounded window over `u.valToPos` checking the 4 px radius / bar box, returning the topmost original data index+1. |

Agreement is the count of identical selected IDs out of 1000 versus the hemocharts Wasm output, computed outside the timed regions. `1000/1000` means exact ID equivalence for that workload.

### Results: p50 / p95 in milliseconds

| Workload | Engine | Prepare p50 | Prepare p95 | Hit1000 p50 | Hit1000 p95 | ID agreement |
|---|---|---:|---:|---:|---:|---:|
| scatter_1k | hemocharts Wasm | 0.10 | 0.20 | 0.30 | 0.40 | 1000/1000 |
| scatter_1k | Chart.js 4.4.9 | 1.10 | 2.10 | 4.80 | 5.10 | 1000/1000 |
| scatter_1k | ECharts 5.6.0 | 5.10 | 7.90 | 19.3 | 21.0 | 1000/1000 |
| scatter_1k | uPlot 1.6.32* | 0.00 | 0.10 | 2.90 | 3.40 | 1000/1000 |
| scatter_10k | hemocharts Wasm | 0.80 | 0.90 | 0.30 | 0.40 | 1000/1000 |
| scatter_10k | Chart.js 4.4.9 | 5.80 | 7.50 | 52.6 | 53.7 | 1000/1000 |
| scatter_10k | ECharts 5.6.0 | 49.3 | 56.0 | 197.0 | 201.2 | 1000/1000 |
| scatter_10k | uPlot 1.6.32* | 0.20 | 0.30 | 4.50 | 4.80 | 1000/1000 |
| scatter_20k | hemocharts Wasm | 1.50 | 1.60 | 0.30 | 0.40 | 1000/1000 |
| scatter_20k | Chart.js 4.4.9 | 10.2 | 11.1 | 96.2 | 96.8 | 1000/1000 |
| scatter_20k | ECharts 5.6.0 | 93.3 | 101.3 | 277.6 | 285.6 | 1000/1000 |
| scatter_20k | uPlot 1.6.32* | 0.10 | 0.20 | 6.20 | 6.50 | 1000/1000 |
| line_1k | hemocharts Wasm | 0.20 | 0.30 | 0.20 | 0.30 | 1000/1000 |
| line_1k | Chart.js 4.4.9 | 0.80 | 1.00 | 4.30 | 4.50 | 1000/1000 |
| line_1k | ECharts 5.6.0 | 6.50 | 7.80 | 80.1 | 81.9 | 972/1000 |
| line_1k | uPlot 1.6.32* | 0.00 | 0.10 | 3.40 | 4.20 | 1000/1000 |
| line_10k | hemocharts Wasm | 2.00 | 2.20 | 0.30 | 0.30 | 1000/1000 |
| line_10k | Chart.js 4.4.9 | 3.20 | 3.70 | 42.1 | 42.6 | 1000/1000 |
| line_10k | ECharts 5.6.0 | 75.5 | 79.9 | 578.4 | 592.3 | 704/1000 |
| line_10k | uPlot 1.6.32* | 0.10 | 0.10 | 4.60 | 4.80 | 1000/1000 |
| bars_100 | hemocharts Wasm | 0.00 | 0.10 | 0.30 | 0.40 | 1000/1000 |
| bars_100 | Chart.js 4.4.9 | 0.90 | 1.30 | 1.20 | 1.60 | 921/1000 |
| bars_100 | ECharts 5.6.0 | 1.20 | 2.00 | 5.30 | 6.20 | 921/1000 |
| bars_100 | uPlot 1.6.32* | 0.00 | 0.10 | 2.80 | 3.10 | 1000/1000 |
| bars_1k | hemocharts Wasm | 0.10 | 0.10 | 0.40 | 0.40 | 1000/1000 |
| bars_1k | Chart.js 4.4.9 | 5.20 | 6.00 | 11.1 | 12.1 | 511/1000 |
| bars_1k | ECharts 5.6.0 | 7.40 | 7.80 | 48.6 | 49.3 | 608/1000 |
| bars_1k | uPlot 1.6.32* | 0.00 | 0.10 | 2.80 | 3.10 | 1000/1000 |

*uPlot `prepare` excludes its rAF-deferred paint; uPlot `hit1000` uses a custom adapter over uPlot geometry. See the caveats below.

### Result equivalence and honest limitations

- **Exact 1000/1000 ID agreement**: Chart.js and uPlot on all scatter and line workloads; ECharts on all scatter workloads; hemocharts Wasm is the reference by construction.
- **ECharts line**: 972/1000 at 1k and 704/1000 at 10k. Its line symbols use a square hit region and a different z-order tie-break on overlapping markers; hit costs are real ECharts work but not a strictly identical selection predicate.
- **Bars**: uPlot's adapter matches 1000/1000 because it mirrors native's 1 px tolerance. Chart.js and ECharts bar hit testing uses exact bar rectangles with no tolerance: 921/1000 at 100 bars (~79 boundary hits), and 511/1000 (Chart.js) / 608/1000 (ECharts) at 1000 bars, where each bar is only **0.64 px wide** while native's tolerance widens it to 2.64 px. Treat bar `hit1000` comparisons as indicative, not equivalence-verified.
- **Not measured**: GPU completion / presentation, browser compositing, FPS, end-to-end pointer-event dispatch, DOM/layout overhead, data generation/copy outside `prepare` (except uPlot's typed-array copy), text/axis label rendering quality, or the hemocharts JS renderer that consumes `Frame.prims`. `chart.draw()` and `getZr().flush()` only time canvas API calls, not rasterization on the GPU.
- **Repeatability**: a second complete independent run (`/tmp/hc_suite_results2.json`) reproduced all medians within ~0.1 ms for Wasm, Chart.js and uPlot, and confirmed the same ID agreement counts. ECharts scatter `hit1000` p50 showed larger run-to-run variance: 135.8 ms vs 197.0 ms at 10k points, and 204.0 ms vs 277.6 ms at 20k points (same order of magnitude; treat ECharts scatter hit numbers as approximate).
- **Legacy `compare_chartjs.py`**: with the current core its fixed `[0,120000]` scale/padding alignment raises `Geometry or selection mismatch at 10000 points` (it checks 1000 exact IDs). `compare_suite.py` supersedes it with geometry aligned to the native plot rectangle and verified 1000/1000 ID agreement for Chart.js.

## 4. Independent reproduction (Debian 12 QEMU VM, Blood 0.0.20)

Measured on 2026-12-23 on a separate virtualized Linux machine at commit `31c3e0a978eacbaa5ad1f9c93dd6f233002c7132` (`main`) using Blood `0.0.20` (`#46d1449e`), Clang `16.0.6` (native) / `19.1.7` + `wasm-ld` `19` (Wasm), Python `3.11.2`, and Playwright Chromium `161.0.8219.4` on a 4-vCPU QEMU Virtual CPU (`3.8 GiB` RAM, Debian 12 kernel `6.1.0-43-amd64`).

> **Note:** Because this is a 4-vCPU virtual machine, treat these numbers as an internal comparison on that host and as a determinism/reproducibility check, not as bare-metal absolutes.

### Native (`bench.sh`, 2 runs, best of 3) & index comparison (`compare_index.py`, p50 of 21)

- **`bench.sh` (`layout` / `hit1000` ms)**:
  - `1,000` pts: `0.141 / 0.103` (run 1), `0.168 / 0.110` (run 2) — checksum `1644633429` (exact match)
  - `10,000` pts: `2.062 / 0.166` (run 1), `1.871 / 0.158` (run 2) — checksum `15079170654` (exact match)
  - `100,000` pts: `18.040 / 0.862` (run 1), `14.501 / 0.818` (run 2) — checksum `149439732180` (exact match)
- **`compare_index.py` (linear vs. indexed `hit1000` p50 ms)**:
  - `1,000` pts: `3.952` vs `0.108` (~37x) — checksum `16195`
  - `10,000` pts: `38.693` vs `0.177` (~219x) — checksum `1969042`
  - `100,000` pts: `611.520` vs `0.451` (~1,355x) — checksum `52363202`

### Cross-library Chromium suite (`compare_suite.py`, p50 / p95 ms)

Same JS bundle SHA-256s as above; Wasm fixture `148,518` bytes (`SHA-256: 8683a0423b14901592e1f05bb1287a4857f95d1e3defa2b773c49493b4d20752`).

| Workload | Engine | Prepare p50 | Prepare p95 | Hit1000 p50 | Hit1000 p95 | ID agreement |
|---|---|---:|---:|---:|---:|---:|
| scatter_1k | hemocharts Wasm | 0.2 | 0.4 | 0.6 | 1.8 | 1000/1000 |
| scatter_1k | Chart.js 4.4.9 | 2.7 | 4.3 | 10.2 | 18.4 | 1000/1000 |
| scatter_1k | ECharts 5.6.0 | 11.7 | 21.9 | 56.7 | 63.1 | 1000/1000 |
| scatter_1k | uPlot 1.6.32* | 0.1 | 0.2 | 7.2 | 9.6 | 1000/1000 |
| scatter_10k | hemocharts Wasm | 1.7 | 1.9 | 0.6 | 0.8 | 1000/1000 |
| scatter_10k | Chart.js 4.4.9 | 13.2 | 22.5 | 128.0 | 139.2 | 1000/1000 |
| scatter_10k | ECharts 5.6.0 | 121.7 | 144.8 | 679.7 | 795.6 | 1000/1000 |
| scatter_10k | uPlot 1.6.32* | 0.1 | 0.2 | 11.1 | 12.6 | 1000/1000 |
| scatter_20k | hemocharts Wasm | 3.3 | 3.5 | 0.7 | 0.8 | 1000/1000 |
| scatter_20k | Chart.js 4.4.9 | 24.6 | 37.4 | 278.9 | 329.9 | 1000/1000 |
| scatter_20k | ECharts 5.6.0 | 245.1 | 273.5 | 1242.4 | 1413.4 | 1000/1000 |
| scatter_20k | uPlot 1.6.32* | 0.2 | 0.2 | 15.1 | 17.8 | 1000/1000 |
| line_1k | hemocharts Wasm | 0.4 | 0.5 | 0.6 | 0.6 | 1000/1000 |
| line_1k | Chart.js 4.4.9 | 2.0 | 2.5 | 9.3 | 18.1 | 1000/1000 |
| line_1k | ECharts 5.6.0 | 14.1 | 23.1 | 218.4 | 230.0 | 972/1000 |
| line_1k | uPlot 1.6.32* | 0.1 | 0.1 | 7.1 | 7.5 | 1000/1000 |
| line_10k | hemocharts Wasm | 4.3 | 4.5 | 0.6 | 0.7 | 1000/1000 |
| line_10k | Chart.js 4.4.9 | 7.5 | 11.3 | 99.3 | 114.5 | 1000/1000 |
| line_10k | ECharts 5.6.0 | 187.2 | 229.8 | 1765.6 | 2152.6 | 704/1000 |
| line_10k | uPlot 1.6.32* | 0.1 | 0.2 | 11.3 | 12.7 | 1000/1000 |
| bars_100 | hemocharts Wasm | 0.0 | 0.1 | 0.8 | 0.9 | 1000/1000 |
| bars_100 | Chart.js 4.4.9 | 2.3 | 3.1 | 2.7 | 3.4 | 921/1000 |
| bars_100 | ECharts 5.6.0 | 2.9 | 4.8 | 15.4 | 24.0 | 921/1000 |
| bars_100 | uPlot 1.6.32* | 0.0 | 0.1 | 7.2 | 9.0 | 1000/1000 |
| bars_1k | hemocharts Wasm | 0.1 | 0.2 | 0.8 | 1.1 | 1000/1000 |
| bars_1k | Chart.js 4.4.9 | 11.0 | 19.5 | 21.8 | 34.1 | 511/1000 |
| bars_1k | ECharts 5.6.0 | 13.2 | 23.1 | 148.7 | 157.3 | 608/1000 |
| bars_1k | uPlot 1.6.32* | 0.0 | 0.1 | 7.0 | 12.8 | 1000/1000 |

- **Toolchain note (Debian 12):** compiling the `wasm32` fixture on Blood `0.0.20` requires **Clang 19+ and `wasm-ld` 19** (Clang 16/18 reject `getelementptr nuw` emitted by Blood; use `BLOOD_WASM_LD` to point to `wasm-ld-19`).

## Reproduction commands

From `/home/fran/repos/hemogram` (WSL2):

```sh
export BLOOD=/home/fran/.blood/bin/blood
export LD_LIBRARY_PATH=/tmp/hg-browser-libs/usr/lib/x86_64-linux-gnu

# 1. Native best-of-3 layout + 1000 hit_test (1k/10k/100k scatter)
BLOOD=$BLOOD packages/core/perf/bench.sh

# 2. Native indexed vs linear selection (median of 21)
BLOOD=$BLOOD python3 packages/core/perf/compare_index.py

# 3. Cross-library Chromium suite (requires local bundles in /tmp/hc_bench_libs/)
BLOOD=$BLOOD python3 -B packages/core/perf/compare_suite.py \
    --libs /tmp/hc_bench_libs --json /tmp/hc_suite_results.json
```

`compare_suite.py` recompiles its core-only Wasm fixture into a temporary directory on every run and prints the measured environment (`ENV`), library versions, the generated Wasm SHA-256, bundle SHA-256s, and one `RESULT` JSON line per workload. It never writes outside `/tmp` unless `--json` is given. No files in the repo are modified by the benchmarks.
