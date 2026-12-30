# Static export benchmark — v0.7.5-blood0.0.28

Generated 2026-12-30T15:15:59Z · commit `5231e26587e6` · AMD EPYC 9V45 96-Core Processor (4 cores) · Linux 7.0.0-1020-azure · median of 5 samples after warm-up.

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
| scatter_1k | 0.38 (56.2×) | 21.42 | 44.35 (0.5×) | 47.93 (0.4×) | 0.36 (59.2×) | 2.04 (10.5×) |
| scatter_10k | 3.88 (19.2×) | 74.64 | 435.31 (0.2×) | 123.63 (0.6×) | 2.66 (28.0×) | 20.02 (3.7×) |
| scatter_20k | 7.76 (17.0×) | 131.67 | 844.00 (0.2×) | 202.17 (0.7×) | 5.49 (24.0×) | 47.27 (2.8×) |
| line_1k | 0.24 (77.9×) | 18.78 | 6.89 (2.7×) | 54.42 (0.3×) | 0.13 (147.0×) | 0.89 (21.0×) |
| line_10k | 2.14 (9.3×) | 20.01 | 53.31 (0.4×) | 62.67 (0.3×) | 0.50 (40.1×) | 7.95 (2.5×) |
| bars_100 | 0.09 (464.1×) | 39.67 | 6.13 (6.5×) | 55.18 (0.7×) | 0.12 (340.8×) | 0.29 (138.7×) |
| bars_1k | 0.51 (625.1×) | 321.77 | 49.52 (6.5×) | 151.39 (2.1×) | 0.37 (861.1×) | 2.35 (137.2×) |

### PDF

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 2.33 (9.6×) | 22.35 | — | 51.22 (0.4×) | — | 10.79 (2.1×) |
| scatter_10k | 22.96 (3.4×) | 78.71 | — | 176.12 (0.4×) | — | 94.42 (0.8×) |
| scatter_20k | 45.88 (3.0×) | 137.51 | — | 315.00 (0.4×) | — | 190.78 (0.7×) |
| line_1k | 0.46 (43.1×) | 19.89 | — | 49.37 (0.4×) | — | 1.53 (13.0×) |
| line_10k | 4.21 (5.3×) | 22.32 | — | 53.00 (0.4×) | — | 10.05 (2.2×) |
| bars_100 | 0.37 (108.7×) | 39.70 | — | 53.04 (0.7×) | — | 1.37 (29.0×) |
| bars_1k | 2.99 (120.5×) | 359.71 | — | 169.55 (2.1×) | — | 5.82 (61.9×) |

### PNG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 9.98 (4.1×) | 40.79 | — | 67.25 (0.6×) | 2.83 (14.4×) | 40.98 (1.0×) |
| scatter_10k | 22.52 (2.9×) | 65.80 | — | 104.62 (0.6×) | 6.91 (9.5×) | 98.13 (0.7×) |
| scatter_20k | 29.94 (2.4×) | 70.76 | — | 141.35 (0.5×) | 10.13 (7.0×) | 152.49 (0.5×) |
| line_1k | 19.71 (3.6×) | 70.69 | — | 110.19 (0.6×) | 5.47 (12.9×) | 159.77 (0.4×) |
| line_10k | 60.82 (1.8×) | 111.33 | — | 206.17 (0.5×) | 5.15 (21.6×) | 40329.08 (0.0×) |
| bars_100 | 10.89 (4.9×) | 53.06 | — | 75.92 (0.7×) | 2.04 (26.0×) | 23.79 (2.2×) |
| bars_1k | 21.65 (17.2×) | 372.32 | — | 215.22 (1.7×) | 3.10 (120.0×) | 39.90 (9.3×) |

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
