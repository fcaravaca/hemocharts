# hemocharts core performance results

Measured on 2026-12-23 in WSL2 Ubuntu on the checked-out tree at commit `b6126d6a2cd28c8393a370902416319dee4399da`. All numbers below are **measured**, not estimated. No `git commit` was made.

## Executive summary

- **Native `layout` + 1000 indexed `hit_test` queries** (best of 3, `bench.sh`): **0.069 ms + 0.046 ms** at 1k points, **1.29 ms + 0.082 ms** at 10k, **7.35 ms + 0.33 ms** at 100k scatter points.
- **Indexed vs linear selection** (median of 21, `compare_index.py`): at 100k points, querying 1000 hits takes **0.17 ms indexed** vs **98.95 ms linear** (~570x), at the cost of **8.88 ms vs 3.67 ms** for layout (index build).
- Cross-library **static export** results (SVG/PDF/PNG vs matplotlib, pygal, ggplot2, plotters, gonum/plot) are tracked separately in [`benchmarks/RESULTS.md`](../../benchmarks/RESULTS.md). Browser Canvas 2D comparisons were intentionally removed: they mix different render pipelines and are not comparable end-to-end.

## Exact measured environment

| Item | Value |
|---|---|
| CPU | AMD Ryzen 9 8940HX with Radeon Graphics |
| Topology | 16 cores / 32 threads, x86_64, 32 logical CPUs; L1d 512 KiB (16x), L2 16 MiB (16x), L3 32 MiB |
| OS / kernel | Linux OMEN 6.18.33.2-microsoft-standard-WSL2 #1 SMP PREEMPT_DYNAMIC Thu Jun 18 21:54:43 UTC 2026 x86_64 GNU/Linux |
| Compiler | `blood 0.0.19 (#5e13f0cd, store vintage #c0ae8ad1)` |
| Python | 3.14.4 |
| Repo HEAD | `b6126d6a2cd28c8393a370902416319dee4399da` |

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

## Reproduction commands

```sh
export BLOOD=/home/fran/.blood/bin/blood

# Native best-of-3 layout + 1000 hit_test (1k/10k/100k scatter)
BLOOD=$BLOOD packages/core/perf/bench.sh

# Native indexed vs linear selection (median of 21)
BLOOD=$BLOOD python3 packages/core/perf/compare_index.py
```

Static export benchmarks (matplotlib, pygal, ggplot2, plotters, gonum/plot) are run with:

```sh
python3 -B benchmarks/run.py --samples 5 \
    --out-json benchmarks/results/vX.Y.Z.json \
    --out-md benchmarks/RESULTS.md
```
