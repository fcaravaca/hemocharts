# Static export benchmark — v0.7.2-blood0.0.28

Generated 2026-12-30T13:55:51Z · commit `886bebdb3348` · Intel(R) Xeon(R) 6975P-C (4 cores) · Linux 7.0.0-1018-aws · median of 5 samples after warm-up.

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
| scatter_1k | 0.42 (59.9×) | 24.96 | 46.23 (0.5×) | 52.40 (0.5×) | 0.44 (57.0×) | 2.47 (10.1×) |
| scatter_10k | 4.16 (20.8×) | 86.26 | 460.07 (0.2×) | 135.46 (0.6×) | 3.22 (26.8×) | 25.23 (3.4×) |
| scatter_20k | 8.34 (18.1×) | 150.90 | 930.35 (0.2×) | 235.88 (0.6×) | 6.36 (23.7×) | 50.64 (3.0×) |
| line_1k | 0.24 (93.0×) | 21.99 | 7.59 (2.9×) | 46.89 (0.5×) | 0.16 (134.3×) | 0.72 (30.6×) |
| line_10k | 2.22 (10.7×) | 23.81 | 58.84 (0.4×) | 57.55 (0.4×) | 0.69 (34.7×) | 8.88 (2.7×) |
| bars_100 | 0.08 (580.8×) | 46.39 | 6.98 (6.6×) | 49.95 (0.9×) | 0.14 (329.7×) | 0.33 (138.5×) |
| bars_1k | 0.54 (634.7×) | 343.49 | 51.96 (6.6×) | 115.78 (3.0×) | 0.44 (786.1×) | 2.86 (120.0×) |

### PDF

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 1.01 (26.1×) | 26.43 | — | 51.68 (0.5×) | — | 12.72 (2.1×) |
| scatter_10k | 10.14 (8.9×) | 90.05 | — | 197.23 (0.5×) | — | 121.43 (0.7×) |
| scatter_20k | 20.19 (7.9×) | 158.65 | — | 355.21 (0.4×) | — | 242.72 (0.7×) |
| line_1k | 0.37 (60.7×) | 22.20 | — | 45.85 (0.5×) | — | 1.84 (12.0×) |
| line_10k | 3.37 (7.4×) | 25.02 | — | 55.20 (0.5×) | — | 12.25 (2.0×) |
| bars_100 | 0.18 (273.7×) | 48.26 | — | 47.58 (1.0×) | — | 1.05 (45.9×) |
| bars_1k | 1.47 (242.0×) | 356.50 | — | 125.96 (2.8×) | — | 6.83 (52.2×) |

### PNG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 18.73 (2.4×) | 45.33 | — | 66.12 (0.7×) | 3.91 (11.6×) | 47.76 (0.9×) |
| scatter_10k | 36.25 (2.1×) | 74.56 | — | 112.89 (0.7×) | 8.15 (9.1×) | 109.80 (0.7×) |
| scatter_20k | 49.15 (1.7×) | 82.67 | — | 148.37 (0.6×) | 11.40 (7.3×) | 165.41 (0.5×) |
| line_1k | 30.44 (2.6×) | 80.59 | — | 119.95 (0.7×) | 6.78 (11.9×) | 181.98 (0.4×) |
| line_10k | 87.51 (1.9×) | 163.33 | — | 266.48 (0.6×) | 6.26 (26.1×) | 20698.83 (0.0×) |
| bars_100 | 20.61 (3.0×) | 62.69 | — | 73.25 (0.9×) | 2.94 (21.3×) | 24.42 (2.6×) |
| bars_1k | 38.59 (9.3×) | 358.61 | — | 153.54 (2.3×) | 4.09 (87.6×) | 44.24 (8.1×) |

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
