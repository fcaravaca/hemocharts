# Static export benchmark — v0.7.6-blood0.0.30

Generated 2027-01-01T11:14:48Z · commit `69e82050460e` · INTEL(R) XEON(R) PLATINUM 8573C (4 cores) · Linux 7.0.0-1020-azure · median of 5 samples after warm-up.

## Versions

| Engine | Version |
|---|---|
| hemocharts (native) | native Blood (blood 0.0.30 (#b47e811c, store vintage #0a10e4f8)) |
| matplotlib | 3.11.2 |
| pygal | 3.1.3 |
| ggplot2 | 3.4.4 |
| plotters | 0.3.7 |
| gonum/plot | v0.17.0 |

## Timing — median ms (× vs matplotlib in the same run)

### SVG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 0.55 (59.1×) | 32.69 | 59.31 (0.6×) | 68.36 (0.5×) | 0.57 (57.3×) | 3.34 (9.8×) |
| scatter_10k | 5.48 (20.1×) | 110.04 | 583.53 (0.2×) | 178.89 (0.6×) | 4.26 (25.8×) | 33.90 (3.2×) |
| scatter_20k | 11.20 (17.3×) | 193.64 | 1178.68 (0.2×) | 302.42 (0.6×) | 8.34 (23.2×) | 68.71 (2.8×) |
| line_1k | 0.32 (89.5×) | 28.28 | 9.84 (2.9×) | 78.68 (0.4×) | 0.20 (138.5×) | 1.07 (26.3×) |
| line_10k | 2.91 (10.6×) | 30.95 | 77.44 (0.4×) | 86.18 (0.4×) | 0.80 (38.8×) | 10.52 (2.9×) |
| bars_100 | 0.12 (512.2×) | 60.60 | 8.97 (6.8×) | 77.26 (0.8×) | 0.18 (333.5×) | 0.47 (130.2×) |
| bars_1k | 0.73 (627.6×) | 455.63 | 66.97 (6.8×) | 172.53 (2.6×) | 0.57 (792.8×) | 3.79 (120.3×) |

### PDF

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 3.62 (9.8×) | 35.49 | — | 75.53 (0.5×) | — | 14.98 (2.4×) |
| scatter_10k | 34.83 (3.3×) | 115.92 | — | 254.11 (0.5×) | — | 141.65 (0.8×) |
| scatter_20k | 70.85 (2.9×) | 206.10 | — | 454.03 (0.5×) | — | 282.91 (0.7×) |
| line_1k | 0.72 (41.4×) | 29.77 | — | 71.89 (0.4×) | — | 2.52 (11.8×) |
| line_10k | 6.43 (5.1×) | 32.78 | — | 77.47 (0.4×) | — | 14.00 (2.3×) |
| bars_100 | 0.59 (109.1×) | 63.87 | — | 72.63 (0.9×) | — | 1.28 (50.1×) |
| bars_1k | 4.59 (103.1×) | 473.10 | — | 186.76 (2.5×) | — | 8.63 (54.8×) |

### PNG

| Workload | hemocharts (native) | matplotlib | pygal | ggplot2 | plotters | gonum/plot |
|---|---:|---:|---:|---:|---:|---:|
| scatter_1k | 17.42 (3.4×) | 59.36 | — | 91.30 (0.7×) | 4.84 (12.3×) | 63.78 (0.9×) |
| scatter_10k | 36.28 (2.7×) | 97.08 | — | 147.95 (0.7×) | 10.15 (9.6×) | 155.07 (0.6×) |
| scatter_20k | 49.17 (2.2×) | 108.41 | — | 205.07 (0.5×) | 14.10 (7.7×) | 220.47 (0.5×) |
| line_1k | 32.65 (3.2×) | 104.39 | — | 158.00 (0.7×) | 8.42 (12.4×) | 261.58 (0.4×) |
| line_10k | 103.46 (2.0×) | 205.03 | — | 341.37 (0.6×) | 7.76 (26.4×) | 50603.80 (0.0×) |
| bars_100 | 19.47 (4.3×) | 83.14 | — | 106.94 (0.8×) | 3.65 (22.8×) | 31.17 (2.7×) |
| bars_1k | 37.46 (12.4×) | 463.28 | — | 232.61 (2.0×) | 5.11 (90.7×) | 59.36 (7.8×) |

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
