# Static export benchmark — v0.7.3-blood0.0.28

Generated 2026-12-30T14:11:30Z · commit `fb0785e8dd36` · AMD EPYC 7763 64-Core Processor (4 cores) · Linux 7.0.0-1020-azure · median of 5 samples after warm-up.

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
| scatter_1k | 0.59 (65.6×) | 38.44 | 74.54 (0.5×) | 74.89 (0.5×) | 0.65 (59.3×) | 3.50 (11.0×) |
| scatter_10k | 5.96 (22.6×) | 134.65 | 727.33 (0.2×) | 190.52 (0.7×) | 4.84 (27.8×) | 37.82 (3.6×) |
| scatter_20k | 11.86 (20.2×) | 240.06 | 1454.93 (0.2×) | 322.06 (0.7×) | 9.61 (25.0×) | 73.89 (3.2×) |
| line_1k | 0.35 (96.1×) | 33.66 | 12.29 (2.7×) | 75.33 (0.4×) | 0.23 (143.6×) | 1.18 (28.6×) |
| line_10k | 3.36 (10.8×) | 36.14 | 96.92 (0.4×) | 87.98 (0.4×) | 0.93 (39.0×) | 11.83 (3.1×) |
| bars_100 | 0.11 (712.4×) | 77.80 | 11.42 (6.8×) | 83.14 (0.9×) | 0.21 (373.2×) | 0.50 (155.2×) |
| bars_1k | 0.79 (754.5×) | 594.94 | 86.40 (6.9×) | 208.19 (2.9×) | 0.68 (879.9×) | 3.97 (150.0×) |

### PDF

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 1.55 (25.8×) | 40.04 | — | 79.52 (0.5×) | — | 17.65 (2.3×) |
| scatter_10k | 15.46 (9.0×) | 139.46 | — | 257.82 (0.5×) | — | 166.56 (0.8×) |
| scatter_20k | 30.86 (8.0×) | 248.11 | — | 456.37 (0.5×) | — | 327.32 (0.8×) |
| line_1k | 0.53 (65.7×) | 34.73 | — | 69.82 (0.5×) | — | 2.88 (12.0×) |
| line_10k | 4.99 (7.6×) | 38.08 | — | 81.77 (0.5×) | — | 15.26 (2.5×) |
| bars_100 | 0.26 (319.6×) | 81.56 | — | 78.26 (1.0×) | — | 1.28 (63.8×) |
| bars_1k | 2.18 (279.8×) | 609.12 | — | 213.98 (2.8×) | — | 9.64 (63.2×) |

### PNG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 30.13 (2.4×) | 70.80 | — | 106.03 (0.7×) | 4.23 (16.7×) | 68.45 (1.0×) |
| scatter_10k | 54.16 (2.0×) | 106.66 | — | 156.94 (0.7×) | 10.17 (10.5×) | 151.82 (0.7×) |
| scatter_20k | 72.32 (1.6×) | 118.28 | — | 205.32 (0.6×) | 15.07 (7.8×) | 226.06 (0.5×) |
| line_1k | 46.71 (2.4×) | 111.17 | — | 159.93 (0.7×) | 8.04 (13.8×) | 229.10 (0.5×) |
| line_10k | 128.36 (1.3×) | 171.42 | — | 456.70 (0.4×) | 7.63 (22.5×) | 13140.42 (0.0×) |
| bars_100 | 32.43 (3.2×) | 104.48 | — | 120.31 (0.9×) | 3.11 (33.6×) | 34.71 (3.0×) |
| bars_1k | 53.52 (11.1×) | 595.65 | — | 259.74 (2.3×) | 4.53 (131.6×) | 64.84 (9.2×) |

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
