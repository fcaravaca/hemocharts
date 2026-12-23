# Hemogram core

The `hemogram` package converts data into an environment-independent `Frame`.
Coordinates are expressed in canvas units with the origin at the top-left.
The screen Y axis grows downward. The package requires no DOM, GPU, SVG, or
Blood UI.

## Quick construction and validation

```blood
let line = hemogram.values([5.0, 7.0, 3.0])
let bars = hemogram.categories(["Jan", "Feb"], [12.0, 17.0])
let scatter = hemogram.xy([hemogram.Point { x: 1.5, y: 2.5 }])
let gaps = hemogram.gapped_values([.Some(3.0), .Some(1.0), .None, .Some(7.0), .Some(6.0)])
let issues = hemogram.validate(gaps)
```

The `values_with`, `categories_with`, and `xy_with` variants accept `Options` as
the last argument. Unnamed categories display their index. `validate` is
optional and returns a list of issues with `field` and `message`. Its display
profile warns on dimensions larger than 16,384 units and more than 1,000
requested ticks. It is not executed on every `layout` call.

For optional samples, `validate_values` checks present numbers and `segments`
returns half-open contiguous ranges. `gapped_values` produces a single line
series with breaks in `Series.breaks`. Hit indices refer to the compact point
vector. The X field preserves the original sample index. A single-point segment
draws no line segments.

## Bars and selection

```blood
let chart = hemogram.Chart {
    x: hemogram.Axis { kind: .Category, categories: ["Mon", "Tue"] }
    series: [
        hemogram.Series {
            kind: .Bar, stack: "sales", name: "Local",
            points: [hemogram.Point { x: 0.0, y: 3.0 }, hemogram.Point { x: 1.0, y: 5.0 }]
        },
        hemogram.Series {
            kind: .Bar, stack: "sales", name: "Web",
            points: [hemogram.Point { x: 0.0, y: 4.0 }, hemogram.Point { x: 1.0, y: 2.0 }]
        }
    ]
}
let frame = hemogram.themed(chart, hemogram.Theme.dark())
let selected = hemogram.hit_test(frame, 120.0, 100.0, 2.0)
```

- `layout(chart)` keeps the classic look. `themed(chart, theme)` lets you
  customize palette, background, axes, grid, and font size. The default colors
  `#b3001b` and `#ffffff` are what the theme replaces. Use an empty background
  for transparency.
- Each bar occupies the category of its **index**. Align series data by
  position. Series without a stack key are grouped side by side. Each non-empty
  key reserves an independent column and sums positives and negatives separately.
- `hit_test` takes frame coordinates and a tolerance in the same units. It
  returns `.None` or `.Some(hit)`. Zero-based indices `hit.series`, `hit.point`,
  and `hit.prim` identify the series, data point, and primitive. Segments map
  to the destination point. The last drawn element wins. Text, axes, legend,
  and background do not participate. Keep `frame.prims` order intact so indices
  remain valid.

## Themes

In addition to `Theme.light()` and `Theme.dark()`, there are two themes
inspired by the ink palette of [blood-lang.org](https://blood-lang.org):

- `Theme.blood()`: black canvas `#090909`, fine grid `#23211e`, axes `#343230`,
  text `#e3e1dd`, and a palette led by blood red `#ff4057` (`#ff8fb1`,
  `#e3e1dd`, `#ffe6a3`, `#a2a2a2`, `#e84c61`). High contrast and generous
  negative space.
- `Theme.blood_paper()`: inverted "stamp paper" variant for light backgrounds or
  print: background `#eae8e2`, ink `#090909` on axes and text, grid `#cbc7bf`,
  and the same `#ff4057` accent.

```blood
let frame = hemogram.themed(chart, hemogram.Theme.blood())
let printed = hemogram.themed(chart, hemogram.Theme.blood_paper())
```

## Chart types

| API | Data and behavior |
| --- | --- |
| `.Line`, `.Step`, `.Smooth` | Connect points in received order with straight lines, steps, or cubic curves with horizontal tangents. |
| `.Area`, `.Stem` | Fill to baseline or individual stems with a marker. |
| `.Scatter`, `.Bubble` | Fixed-radius markers or radius given by `Point.radius` in screen units. |
| `.Bar` | Simple, grouped, stacked, or grouped-by-stack category bars. |
| `pie(slices, opts)`, `doughnut(slices, opts, hole)` | Clockwise sectors from the top. `Slice { value, color }`. Non-positive weights are skipped. `hole` is a fraction of the radius. |
| `radar(series, maximum, opts)` | Three or more axes with a common positive maximum. The first series sets the length. Series with a different length are skipped. |
| `heatmap(rows, palette, opts)` | Numeric matrix by rows and discrete palette. Selection returns row and column. |

Radial and matrix chart functions return a transparent frame with their own
colors. `Chart` axes and themes apply to Cartesian charts.

## Scales and geometry

- `.Log` uses base ten. In lines and scatter plots, non-positive values are
  omitted. An invalid point breaks the line. For bars, use categorical X.
- `.Time` uses Unix seconds in UTC. Ticks align to fixed intervals. Long
  intervals use approximate durations without calendar-month alignment.
- `project` transforms a value from the domain to the output range.
  `Axis.range` resolves domain and ticks. `Axis.tick_text` formats each label.
- `flatten(path)` converts `.Curve`, `.Polygon`, and `.Arc` into lines and
  rectangles compatible with `Prim`. Angles are in radians from the positive X
  axis. Curves are approximated with 16 segments. Orthogonal polygons compute
  exact intervals between vertices. Oblique edges sample the shorter axis in
  up to 256 strips. A strip can contain multiple rectangles in concave shapes.
  Area spans narrower than one pixel are approximated by their mean height,
  splitting parts on each side of the baseline.

## Dual axes and legend

`Series.secondary = true` binds a series to `Chart.y2`, with domain, ticks,
and stack keys independent of the left axis. The right axis appears when at
least one series selects it. `Frame` exposes `x_map`, `y_map`, and `y2_map` as
`AxisMap { kind, lo, hi, start, end }` to convert between data domain and pixels.

The legend reserves its own space before computing the plot area.
`Frame.legend_items` stores clickable regions and `legend_hit(frame, x, y)`
returns the series index under the cursor (or `.None`). Overly long names are
truncated to the available width.

## Viewport, rectangular selection, and animation

`Window { lo, hi }`, `zoom_window`, `pan_window`, `unproject`, and `view_chart`
implement anchored zoom, panning, and inverse projection for `.Linear`,
`.Category`, `.Log`, and `.Time`. Compose `view_chart` with `layout` to redraw
the resulting window:

```blood
let .Some(xm) = frame.x_map else { return }
let win = zoom_window(xm.kind, Window { lo: xm.lo, hi: xm.hi }, anchor, 2.0)
let zoomed = layout(view_chart(chart, win, Window { lo: y_lo, hi: y_hi }))
```

- `select_rect(frame, x0, y0, x1, y1)` returns the `Hit` entries whose
  primitives intersect the box, in paint order (the same order as `frame.hits`)
  and deduplicated by `(series, point)`, keeping the first `Hit` for each pair.
  Supports reverse dragging and does not select text or axes.
- `interpolate(from, to, t)` and `interpolate_eased(from, to, t, easing)`
  interpolate geometries with compatible topology, preserve `hits` identity, and
  rebuild the spatial index. Different topologies apply a discrete switch.
  `Easing` provides `Linear`, `EaseIn`, `EaseOut`, and `EaseInOut`.

## Spatial index

With 64 or more interactive elements, a multi-resolution grid index and bands
for elongated shapes are built. Each element occupies at most four cells.
Queries test the exact geometry of candidate primitives. Under dense overlaps
cost can still be linear. With few elements, large tolerances, or no index,
reverse linear scan is used.

For static output use `Chart { index_hits: false, .. }`. If you build a frame
manually or mutate its primitives or hit order, call `hemogram.reindex(mut frame)`
before querying. Length changes automatically invalidate indexed lookup. An
in-place edit keeping the same length requires rebuilding the index.

From the repository root run `blood check hemogram`, `blood test packages/core`,
and `blood lint hemogram`. Consumers exhaustively matching `SeriesKind` or
`AxisType` must handle all variants.
