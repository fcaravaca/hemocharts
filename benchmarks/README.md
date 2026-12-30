# Static export benchmarks

Cross-library comparison of **static chart export** (`chart -> SVG / PDF / PNG
bytes`) against libraries designed for the same job. Interactive JavaScript
browser renderers (Chart.js, ECharts, uPlot) are intentionally out of scope:
they optimise a different pipeline (live Canvas 2D) and cannot be compared
fairly end-to-end.

## Engines

| Adapter | Language | SVG | PDF | PNG | Notes |
|---|---|:---:|:---:|:---:|---|
| `hemocharts` | Blood (native) | yes | yes | yes | layout + `hemocharts.export` |
| `matplotlib` | Python | yes | yes | yes | reference baseline |
| `pygal` | Python | yes | — | — | native output is SVG; PDF/PNG need external converters |
| `ggplot2` | R | yes | yes | yes | base `svg`/`pdf`/`png` devices (or `svglite` if installed) |
| `plotters` | Rust | yes | — | yes | no native PDF backend |
| `gonum/plot` | Go | yes | yes | yes | `vg` backends |

## Workloads

Deterministic formulas, identical across adapters:

- `scatter_{1k,10k,20k}`: `x = 5000 + (i*142857 % 100003)`, `y = 5000 + (i*i*71 % 100043)`
- `line_{1k,10k}`: `x = i`, `y = 10 + ((i*7919) % 1000) * 0.08`
- `bars_{100,1k}`: `x = i`, `y = 5 + ((i*2654435761) % 1000) * 0.09`

Canvas is 1200×800 at 100 dpi, axes/ticks/labels enabled, grid off,
title/legend off, line charts without markers, scatter markers visually similar
(not pixel-identical), bar width 0.8 slot. Each sample builds a fresh
chart/figure and exports it to bytes (in-memory when possible; R uses temp
files); one warm-up pass is discarded; the report uses the median of
`--samples` (default 5). Data construction is excluded from the timed region in
every adapter.

Different libraries produce different visuals and output sizes. Compare
timings and sizes separately; the Markdown report includes both and shows the
ratio against matplotlib measured in the same run so hardware variance between
CI executions does not distort cross-library ranking.

## Run locally

```sh
# only adapters whose toolchains are installed
python3 -B benchmarks/run.py --only hemocharts,matplotlib,pygal

# full run (all adapters required)
python3 -B benchmarks/run.py --samples 5 \
  --out-json benchmarks/results/vX.Y.Z.json \
  --out-md benchmarks/RESULTS.md
```

`--allow-missing` skips adapters whose toolchain is unavailable. Rust (`cargo`),
Go, R (`Rscript` + ggplot2) and Python (`matplotlib`, `pygal`) are required for
a full run. The Blood compiler is required for the hemocharts adapter.

## CI

`.github/workflows/benchmark.yml` runs on release tags (`v*`), on manual
dispatch, and on pull requests touching `benchmarks/`, `packages/core/` or
`packages/export/` as validation. On a release tag it runs the full harness on
one Ubuntu runner, writes `benchmarks/results/<tag>.json` and updates
`benchmarks/RESULTS.md`, uploads both as artifacts, and opens a pull request
with the recorded numbers. Results PRs (`benchmarks/*` head branches) skip the
redundant `CI`, `Blood scan` and `Export benchmarks` PR checks; pushes to main
that only change `benchmarks/RESULTS.md` or `benchmarks/results/**` also skip
`CI` and `Blood scan`. Results are expected to be committed after review, so
`benchmarks/RESULTS.md` always reflects the latest recorded release. The JSON
stores a compact summary row per engine/workload/format (`median_ms`, `p95_ms`,
`bytes`, plus `layout_ms`/`encode_ms` for hemocharts); raw per-sample timings
stay out of the repo to keep diffs small.
