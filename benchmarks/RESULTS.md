# Static export benchmark — v0.7.4-blood0.0.28-cef602a

Generated 2026-12-30T14:55:17Z · commit `cef602a9c6fd` · AMD EPYC 7763 64-Core Processor (4 cores) · Linux 7.0.0-1020-azure · median of 5 samples after warm-up.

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
| scatter_1k | 0.57 (66.9×) | 38.38 | 75.09 (0.5×) | 75.71 (0.5×) | 0.65 (58.6×) | 3.77 (10.2×) |
| scatter_10k | 6.12 (22.0×) | 134.31 | 733.69 (0.2×) | 191.63 (0.7×) | 4.81 (27.9×) | 36.66 (3.7×) |
| scatter_20k | 12.11 (19.8×) | 239.64 | 1467.28 (0.2×) | 322.11 (0.7×) | 9.53 (25.1×) | 75.16 (3.2×) |
| line_1k | 0.37 (90.5×) | 33.59 | 12.26 (2.7×) | 75.05 (0.4×) | 0.24 (137.5×) | 1.20 (28.1×) |
| line_10k | 3.49 (10.3×) | 35.89 | 96.45 (0.4×) | 92.28 (0.4×) | 0.93 (38.6×) | 12.13 (3.0×) |
| bars_100 | 0.11 (716.4×) | 79.07 | 11.62 (6.8×) | 81.76 (1.0×) | 0.22 (363.4×) | 0.50 (157.6×) |
| bars_1k | 0.82 (726.0×) | 597.23 | 89.38 (6.7×) | 213.26 (2.8×) | 0.68 (875.8×) | 3.88 (153.9×) |

### PDF

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 4.02 (10.1×) | 40.39 | — | 80.88 (0.5×) | — | 17.23 (2.3×) |
| scatter_10k | 39.07 (3.6×) | 139.07 | — | 259.84 (0.5×) | — | 160.57 (0.9×) |
| scatter_20k | 78.17 (3.2×) | 249.14 | — | 459.28 (0.5×) | — | 334.81 (0.7×) |
| line_1k | 0.76 (44.9×) | 34.19 | — | 71.22 (0.5×) | — | 2.30 (14.8×) |
| line_10k | 7.15 (5.3×) | 37.88 | — | 82.47 (0.5×) | — | 15.79 (2.4×) |
| bars_100 | 0.62 (134.2×) | 82.61 | — | 78.14 (1.1×) | — | 1.31 (63.1×) |
| bars_1k | 5.19 (119.5×) | 620.22 | — | 214.44 (2.9×) | — | 9.71 (63.9×) |

### PNG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 19.45 (3.7×) | 71.57 | — | 105.59 (0.7×) | 4.26 (16.8×) | 68.86 (1.0×) |
| scatter_10k | 41.45 (2.6×) | 109.58 | — | 157.82 (0.7×) | 10.30 (10.6×) | 157.17 (0.7×) |
| scatter_20k | 54.84 (2.2×) | 118.46 | — | 205.61 (0.6×) | 15.23 (7.8×) | 232.07 (0.5×) |
| line_1k | 34.53 (3.3×) | 114.35 | — | 160.30 (0.7×) | 7.96 (14.4×) | 236.92 (0.5×) |
| line_10k | 101.43 (1.8×) | 177.92 | — | 458.18 (0.4×) | 7.65 (23.2×) | 15340.92 (0.0×) |
| bars_100 | 21.87 (4.9×) | 106.21 | — | 118.25 (0.9×) | 3.14 (33.8×) | 36.09 (2.9×) |
| bars_1k | 38.81 (15.7×) | 611.10 | — | 264.91 (2.3×) | 4.56 (134.1×) | 66.56 (9.2×) |

## Output size — KB

| Workload | Format | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | svg | 146.9 | 100.1 | 259.7 | 398.2 | 116.3 | 110.0 |
| scatter_1k | pdf | 56.0 | 14.5 | — | 61.7 | — | 246.1 |
| scatter_1k | png | 113.4 | 44.9 | — | 24.8 | 259.2 | 120.4 |
| scatter_10k | svg | 1444.1 | 889.1 | 2460.3 | 3882.0 | 919.4 | 1070.5 |
| scatter_10k | pdf | 540.7 | 95.1 | — | 571.0 | — | 544.6 |
| scatter_10k | png | 455.3 | 206.7 | — | 97.2 | 470.3 | 764.2 |
| scatter_20k | svg | 2885.4 | 1765.8 | 4905.8 | 7753.3 | 1818.4 | 2137.8 |
| scatter_20k | pdf | 1079.5 | 184.8 | — | 1141.7 | — | 880.4 |
| scatter_20k | png | 497.9 | 282.0 | — | 124.0 | 470.1 | 1069.9 |
| line_1k | svg | 89.3 | 18.2 | 35.4 | 17.1 | 32.4 | 16.8 |
| line_1k | pdf | 11.0 | 7.9 | — | 10.2 | — | 219.5 |
| line_1k | png | 420.7 | 136.0 | — | 145.6 | 521.4 | 126.3 |
| line_10k | svg | 875.0 | 73.1 | 228.0 | 129.8 | 103.2 | 137.8 |
| line_10k | pdf | 87.5 | 24.6 | — | 52.9 | — | 275.1 |
| line_10k | png | 25.0 | 44.5 | — | 77.4 | 184.9 | 43.9 |
| bars_100 | svg | 24.1 | 28.6 | 44.1 | 30.3 | 33.3 | 12.3 |
| bars_100 | pdf | 9.1 | 7.5 | — | 5.2 | — | 214.9 |
| bars_100 | png | 37.2 | 12.8 | — | 9.9 | 160.5 | 11.5 |
| bars_1k | svg | 199.1 | 198.0 | 314.3 | 213.9 | 110.7 | 92.5 |
| bars_1k | pdf | 64.2 | 30.0 | — | 11.3 | — | 235.9 |
| bars_1k | png | 43.4 | 13.7 | — | 12.3 | 281.8 | 25.1 |

> Methodology: same deterministic workloads, 1200×800 canvas at 100 dpi, axes/ticks/labels enabled, grid off, title/legend off, line charts without markers. Each sample builds a fresh chart/figure and exports it to bytes (in-memory for most adapters, temp file for R devices); timings include chart construction, layout and encoding on the same machine. Plotters has no native PDF backend; pygal emits SVG natively (PDF/PNG require external converters such as cairosvg). Different libraries produce visually different charts and file sizes; compare timings and sizes separately.
