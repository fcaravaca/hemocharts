# Static export benchmark — v0.7.4-blood0.0.28

Generated 2026-12-30T14:33:57Z · commit `166c9618a415` · Intel(R) Xeon(R) 6975P-C (4 cores) · Linux 7.0.0-1018-aws · median of 5 samples after warm-up.

## Versions

| Engine | Version |
|---|---|
| hemocharts (native) | native Blood (blood 0.0.28 (#de7e0ab5, store vintage #b6a0044a)) |
| matplotlib | 3.11.2 |
| pygal | 3.1.3 |
| ggplot2 | 3.4.4 |
| plotters | 0.3.7 |
| gonum/plot | v0.17.0 |

## Timing — median ms (× vs matplotlib in the same run)

### SVG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 0.40 (63.2×) | 25.30 | 46.27 (0.5×) | 51.26 (0.5×) | 0.43 (58.4×) | 2.48 (10.2×) |
| scatter_10k | 4.14 (20.4×) | 84.51 | 463.50 (0.2×) | 136.39 (0.6×) | 3.24 (26.1×) | 25.76 (3.3×) |
| scatter_20k | 8.27 (18.3×) | 151.67 | 937.44 (0.2×) | 231.93 (0.7×) | 6.39 (23.7×) | 50.32 (3.0×) |
| line_1k | 0.24 (91.5×) | 21.80 | 7.77 (2.8×) | 44.25 (0.5×) | 0.16 (133.0×) | 0.89 (24.4×) |
| line_10k | 2.20 (10.9×) | 23.83 | 60.37 (0.4×) | 52.93 (0.5×) | 0.68 (35.0×) | 8.27 (2.9×) |
| bars_100 | 0.08 (610.6×) | 46.97 | 6.97 (6.7×) | 48.65 (1.0×) | 0.14 (332.4×) | 0.34 (136.4×) |
| bars_1k | 0.54 (629.7×) | 342.11 | 52.34 (6.5×) | 112.92 (3.0×) | 0.44 (778.6×) | 2.82 (121.4×) |

### PDF

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 1.02 (25.9×) | 26.35 | — | 53.61 (0.5×) | — | 12.76 (2.1×) |
| scatter_10k | 10.20 (8.8×) | 90.12 | — | 198.87 (0.5×) | — | 121.52 (0.7×) |
| scatter_20k | 20.35 (8.0×) | 162.50 | — | 352.95 (0.5×) | — | 243.92 (0.7×) |
| line_1k | 0.35 (63.6×) | 22.42 | — | 41.68 (0.5×) | — | 1.81 (12.4×) |
| line_10k | 3.37 (7.4×) | 24.93 | — | 53.77 (0.5×) | — | 11.27 (2.2×) |
| bars_100 | 0.17 (284.8×) | 49.05 | — | 45.93 (1.1×) | — | 1.04 (47.3×) |
| bars_1k | 1.47 (251.1×) | 367.92 | — | 115.74 (3.2×) | — | 7.09 (51.9×) |

### PNG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 18.80 (2.4×) | 45.28 | — | 66.16 (0.7×) | 3.83 (11.8×) | 47.61 (1.0×) |
| scatter_10k | 36.30 (2.1×) | 74.49 | — | 108.38 (0.7×) | 8.04 (9.3×) | 109.53 (0.7×) |
| scatter_20k | 48.85 (1.7×) | 82.75 | — | 139.23 (0.6×) | 11.26 (7.3×) | 160.86 (0.5×) |
| line_1k | 30.62 (2.6×) | 80.64 | — | 107.87 (0.7×) | 6.68 (12.1×) | 182.96 (0.4×) |
| line_10k | 87.48 (1.9×) | 165.88 | — | 263.18 (0.6×) | 6.22 (26.7×) | 19066.83 (0.0×) |
| bars_100 | 20.69 (3.1×) | 63.20 | — | 69.91 (0.9×) | 2.87 (22.0×) | 23.71 (2.7×) |
| bars_1k | 38.85 (9.3×) | 360.83 | — | 149.61 (2.4×) | 4.04 (89.4×) | 44.75 (8.1×) |

## Output size — KB

| Workload | Format | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | svg | 146.9 | 100.1 | 259.7 | 398.2 | 116.3 | 110.0 |
| scatter_1k | pdf | 247.4 | 14.5 | — | 61.7 | — | 246.1 |
| scatter_1k | png | 113.4 | 44.9 | — | 24.8 | 259.2 | 120.4 |
| scatter_10k | svg | 1444.1 | 889.1 | 2460.3 | 3882.0 | 919.4 | 1070.5 |
| scatter_10k | pdf | 2441.1 | 95.1 | — | 571.0 | — | 544.6 |
| scatter_10k | png | 455.3 | 206.7 | — | 97.2 | 470.3 | 764.2 |
| scatter_20k | svg | 2885.4 | 1765.8 | 4905.8 | 7753.3 | 1818.4 | 2137.8 |
| scatter_20k | pdf | 4878.7 | 184.8 | — | 1141.7 | — | 880.4 |
| scatter_20k | png | 497.9 | 282.0 | — | 124.0 | 470.1 | 1069.9 |
| line_1k | svg | 89.3 | 18.2 | 35.4 | 17.1 | 32.4 | 16.8 |
| line_1k | pdf | 70.8 | 7.9 | — | 10.2 | — | 219.5 |
| line_1k | png | 420.7 | 136.0 | — | 145.6 | 521.4 | 126.3 |
| line_10k | svg | 875.0 | 73.1 | 228.0 | 129.8 | 103.2 | 137.8 |
| line_10k | pdf | 698.3 | 24.6 | — | 52.9 | — | 275.1 |
| line_10k | png | 25.0 | 44.5 | — | 77.4 | 184.9 | 43.9 |
| bars_100 | svg | 24.1 | 28.6 | 44.1 | 30.3 | 33.3 | 12.3 |
| bars_100 | pdf | 33.3 | 7.5 | — | 5.2 | — | 214.9 |
| bars_100 | png | 37.2 | 12.8 | — | 9.9 | 160.5 | 11.5 |
| bars_1k | svg | 199.1 | 198.0 | 314.3 | 213.9 | 110.7 | 92.5 |
| bars_1k | pdf | 297.6 | 30.0 | — | 11.3 | — | 235.9 |
| bars_1k | png | 43.4 | 13.7 | — | 12.3 | 281.8 | 25.1 |

> Methodology: same deterministic workloads, 1200×800 canvas at 100 dpi, axes/ticks/labels enabled, grid off, title/legend off, line charts without markers. Each sample builds a fresh chart/figure and exports it to bytes (in-memory for most adapters, temp file for R devices); timings include chart construction, layout and encoding on the same machine. Plotters has no native PDF backend; pygal emits SVG natively (PDF/PNG require external converters such as cairosvg). Different libraries produce visually different charts and file sizes; compare timings and sizes separately.
