# Hemocharts core

The `hemocharts` package converts data into an environment-independent `Frame`.
Coordinates are expressed in canvas units with the origin at the top-left; the
screen Y axis grows downward. The package has no DOM, GPU, SVG or Blood UI
dependency and provides builders for 41 chart types, themes and `FillPattern`
textures, hit testing, viewport math and frame animation. The 2k/20k stress-test clouds in the live playground are `Bubble` series, not
distinct chart types.

## Quick construction and validation

```blood
let line = hemocharts.values([5.0, 7.0, 3.0])
let bars = hemocharts.categories(["Jan", "Feb"], [12.0, 17.0])
let scatter = hemocharts.xy([hemocharts.Point { x: 1.5, y: 2.5 }])
let gaps = hemocharts.gapped_values([.Some(3.0), .Some(1.0), .None, .Some(7.0), .Some(6.0)])
let issues = hemocharts.validate(gaps)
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

## Ergonomic series API

Named `Series` constructors build sequence-indexed series from plain numbers;
`Chart.render(theme)` applies a theme and produces a `Frame` in one step:

```blood
let ink = hemocharts.Theme.blood()
let chart = hemocharts.Chart {
    series: [
        hemocharts.Series.bar("Compute", [28.0, 34.0, 26.0, 39.0]),
        hemocharts.Series.line("Target", [30.0, 32.0, 35.0, 38.0])
    ],
    x: hemocharts.Axis { kind: .Category },
    options: hemocharts.Options { width: 420, height: 240 }
}
let frame = chart.render(ink)
```

| Constructor | Input |
| --- | --- |
| `Series.line(name, ys)` | Y values at indices `0..n-1`, connected by straight segments. |
| `Series.bar(name, ys)` | Y values at indices `0..n-1`, drawn as bars (grouped or stacked via `Series.stack`). |
| `Series.area(name, ys)` | Y values filled down to the baseline. |
| `Series.smooth(name, ys)` | Y values joined by cubic curves with horizontal tangents. |
| `Series.step(name, ys)` | Y values joined by orthogonal steps. |
| `Series.scatter(name, pts)` | Explicit `Vec<Point>` coordinates. |
| `Chart.render(c, theme)` | Equivalent to `themed(c, theme)`: assigns palette colors, applies the background and returns a laid-out `Frame`. |

Every constructor returns an ordinary `Series` struct, so `name`, `color`,
`stack`, `secondary`, `hidden`, `bar_labels` and `breaks` can be adjusted before
rendering. `Chart.title` and `Chart.subtitle` add optional headers above the
legend and plot area, and `grid(frames, GridOptions { cols, gap, pad, title, subtitle, background, .. })`
composes multiple frames into one static multi-panel `Frame`. `layout(chart)`
keeps the classic look; `themed(chart, theme)` is the function behind
`Chart.render`.

## Series strokes and markers

Use `stroke_style` on line, smooth, step and stem series, or on an area outline.
Choose `.Solid` (default), `.Dashed`, `.Dotted`, `.ShortDash`, `.LongDash`,
`.DashDot`, `.DashDotDot` or `.Custom`. A positive `stroke_width` overrides
the theme width for this series. Set `markers: false` on a
trend line to omit its sample markers and hits while keeping its legend entry.

```blood
let trend = hemocharts.Series {
    name: "Trend", kind: .Line, stroke_style: .Dashed, markers: false,
    points: [
        hemocharts.Point { x: 0.0, y: 1.0 },
        hemocharts.Point { x: 10.0, y: 21.0 }
    ]
}
```

Choose `.Circle` (default), `.Square`, `.Diamond`, `.Triangle` or `.Cross` for `marker_style`. Scatter and bubble series also support these shapes.

```blood
let model = hemocharts.Series.line("Model", [3.0, 7.0, 5.0])
model.marker_style = .Diamond
model.stroke_width = 2.5
model.stroke_style = .Custom { segments: [8.0, 4.0, 2.0, 4.0] }
```

Custom lengths alternate between paint and gap in logical chart units.
Supply one or more pairs of finite values of at least 0.25 units each.
Invalid lists fall back to a solid stroke. Presets scale with line width.
The core emits ordinary primitives in chart coordinates. A pattern
continues across connected segments and restarts at gaps and each new stem.
Stroke patterns do not apply to bars, scatter or bubble series.

## Bars and selection

```blood
let chart = hemocharts.Chart {
    x: hemocharts.Axis { kind: .Category, categories: ["Mon", "Tue"] },
    series: [
        hemocharts.Series { kind: .Bar, stack: "sales", name: "Local",
            points: [hemocharts.Point { x: 0.0, y: 3.0 }, hemocharts.Point { x: 1.0, y: 5.0 }] },
        hemocharts.Series { kind: .Bar, stack: "sales", name: "Web",
            points: [hemocharts.Point { x: 0.0, y: 4.0 }, hemocharts.Point { x: 1.0, y: 2.0 }] }
    ]
}
let frame = hemocharts.themed(chart, hemocharts.Theme.dark())
let selected = hemocharts.hit_test(frame, 120.0, 100.0, 2.0)
```

- The default colors `#b3001b` and `#ffffff` are replaced by the theme, unless
  a series or chart sets a custom one. Use an empty `Theme.background` for
  transparency.
- Each bar occupies the category of its **index**. Align series data by
  position. Series without a stack key are grouped side by side. Each non-empty
  key reserves an independent column and sums positives and negatives separately.
- `hit_test` takes frame coordinates and a tolerance in the same units. It
  returns `.None` or `.Some(hit)`. Zero-based indices `hit.series`, `hit.point`,
  and `hit.prim` identify the series, data point, and primitive. Segments map
  to the destination point. The last drawn element wins. Text, axes, legend,
  and background do not participate. Keep `frame.prims` order intact so indices
  remain valid.

## Pointer guides

Pass pointer coordinates in logical frame units. On each move, start with a
fresh copy of the plotted frame. Restore the original on pointer leave.

```blood
let overlay = frame.clone()
let hit = hemocharts.crosshair_at(mut overlay, mouse_x, mouse_y)
```

The returned `Option<Hit>` can drive a tooltip. Pass a fourth argument
`Crosshair { vertical: false, horizontal: true }` to snap by Y instead.
For selection without drawing, use `nearest_x` or `nearest_y`. Both queries scan selectable marks,
break ties on the other axis and return `.None` outside the plot or without
both axis maps. Pass a fourth argument to limit the snap distance in logical
units. The anchor is the center of the mark's bounds or the end of a line.
Sectors and text are ignored. For direct shape picking use `hit_test`.

```blood
if hemocharts.nearest_y(frame, mouse_x, mouse_y, 24.0) is .Some(hit) {
    hemocharts.crosshair_with(mut overlay, hit, hemocharts.Crosshair {
        vertical: false, horizontal: true, stroke_style: .Dashed,
        width: 1.5, color: "#ff4057", highlight: false
    })
}
```

## Mark highlights

`highlight_with(mut overlay, hit, HighlightStyle { ink, accent, guide })` appends
a non-selectable hover highlight for the primitive behind `hit`. It supports
lines, rectangles, circles, sectors, polygons and bars with adjacent bold value
labels. `highlight(mut overlay, hit)` uses the default dark-background colors,
and `HighlightStyle.for_theme(theme, guide)` derives contrasting inks and an
optional vertical crosshair from a `Theme`. Pass `guide: .Some(Crosshair { ... })`
to draw pointer guide lines before the mark highlight (the crosshair center dot
is suppressed automatically). Call it on a fresh copy of the frame before the
next pointer move; appended primitives do not add hits. Use `prim_anchor(prim)`
or `hit_anchor(frame, hit)` to locate a representative point for tooltips.

```blood
let overlay = frame.clone()
hemocharts.highlight_with(mut overlay, hit, hemocharts.HighlightStyle.for_theme(theme, true))
```

## Declarative interaction

Enable guides, mark highlights and tooltips on the chart. Static renderers
ignore these settings, so SVG export stays unchanged.

```blood
let theme = hemocharts.Theme.blood()
let chart = hemocharts.Chart {
    series: [visits],
    interaction: hemocharts.Interaction {
        crosshair: true,
        tooltip: true,
        highlight: true,
        crosshair_style: hemocharts.Crosshair { horizontal: true },
        highlight_style: hemocharts.HighlightStyle.for_theme(theme),
        tooltip_style: hemocharts.TooltipStyle.for_theme(theme)
    }
}
```

`Frame.interaction` carries the settings out of `Chart.render`. Interactive hosts
call `hemocharts.hover_hit(frame, x, y)` to resolve the pointer,
`hemocharts.hover_text(frame, hit)` for the formatted label, and
`hemocharts.draw_hover(mut overlay, hit, false)` to draw the guide and highlight
without an inline tooltip. Standalone tooltips can be drawn directly with
`tooltip(mut overlay, x, y, text)` or
`tooltip_with(mut overlay, x, y, text, TooltipStyle.for_theme(theme))`.
`hemocharts.ui.show(move frame)` runs that loop in a native window from a
`provide { ui.WindowHost }` block. Browser hosts can use the same core functions
from their Wasm module.

## Themes and fill patterns

`Theme` configures `palette`, `background`, `axis`, `text`, `muted_text`,
`grid`, `accent`, `font_size`, `show_grid`, `grid_width`, `axis_width`,
`bar_radius`, `line_width`, `point_radius`, `pattern`, `pattern_ink` and
`pattern_scale`:

- `Theme.light()` and `Theme.dark()`: neutral light and charcoal variants.
- `Theme.blood()`: black canvas `#090909`, fine grid `#23211e`, axes `#343230`,
  text `#e3e1dd`, and a palette led by blood red `#ff4057`
  (`#ff8fb1`, `#e3e1dd`, `#ffe6a3`, `#a2a2a2`, `#e84c61`).
- `Theme.blood_vault()`: dark editorial variant with muted stone ink and
  `.Halftone` bars (`pattern_ink = "#090909"`, `bar_radius = 0`).
- `Theme.blood_paper()`: inverted "stamp paper" variant for light backgrounds or
  print: background `#eae8e2`, ink `#090909` on axes and text, grid `#cbc7bf`,
  and the same `#ff4057` accent.

`FillPattern` textures filled rectangles (bars, areas, violin silhouettes,
treemap tiles, error bands, Sankey nodes):

| Variant | Texture |
| --- | --- |
| `.Solid` | Plain fill (default). |
| `.Halftone` | Bayer 4x4 dot matrix fading from a bright ridge; negative `pattern_scale` flips the gradient for downward waterfall bars. |
| `.Scanlines` | Horizontal rule lines. |
| `.Stipple` | Staggered dot grid. |
| `.Hatch` | Diagonal vector hatch lines. |
| `.Crosshatch` | Engraving lattice of crossing +45° and -45° lines. |

Empty `pattern_ink` resolves from `theme.background` when rendering; zero
`pattern_scale` uses the renderer's default spacing. Consumers can mix and
match any theme with any pattern:

```blood
let theme = hemocharts.Theme.blood()
theme.pattern = .Hatch
theme.pattern_ink = "#090909"
theme.pattern_scale = 2.0
let frame = chart.render(theme)
```

## Chart types

### Cartesian (15)

| API | Data and behavior |
| --- | --- |
| `.Line`, `.Step`, `.Smooth` | Connect points in received order with straight lines, steps, or cubic curves with horizontal tangents. |
| `.Area`, `.Stem`, `stacked_area`, `stacked_area_100` | Fill to baseline, cumulative or 100%-normalized stacked area bands with clickable legends, or individual stems with a marker. |
| `.Scatter`, `.Bubble` | Fixed-radius markers or radius given by `Point.radius` in screen units. |
| `.Bar` / `hbar(categories, values, opts, theme)` / `stacked_bar_100(categories, series, opts, theme)` | Vertical, horizontal, grouped, stacked, 100%-normalized stacked, or grouped-by-stack category bars. |
| `Series.with_errors` / `Series.with_error_bars` | Per-point vertical `ErrorBar { lo, hi }` intervals (symmetric `±delta` or asymmetric `[lo, hi]`) on bar, grouped bar, line and scatter series; automatically expands the Y domain and clears `bar_labels`. |
| `Axis { kind: .Log }` | Logarithmic value axis with base-ten ticks. |
| `Series.secondary = true` + `Chart.y2` | Dual Y axis with an independent domain, ticks and stack keys. |

```blood
let control = hemocharts.Series.bar("Control", [24.0, 31.0, 28.0, 35.0]).with_errors([3.5, 4.0, 2.8, 4.5])
let variant = hemocharts.Series.bar("Variant", [29.0, 38.0, 33.0, 44.0]).with_error_bars([
    hemocharts.ErrorBar { lo: 25.0, hi: 34.0 },
    hemocharts.ErrorBar { lo: 33.0, hi: 45.0 },
    hemocharts.ErrorBar { lo: 29.0, hi: 38.0 },
    hemocharts.ErrorBar { lo: 38.0, hi: 52.0 }
])
```

### Statistical (7)

| API | Data and behavior |
| --- | --- |
| `histogram(values, bins, opts)` | Equal-width bin counts (clamped to 1..200) as a `.Bar` `Chart` with range labels. |
| `boxplot(groups, opts, theme)` / `boxplot_with(groups, opts, theme, BoxOptions)` | Whiskers, caps, patterned IQR box, high-contrast median line and group-colored outlier markers from `BoxGroup` values (`min`, `q1`, `median`, `q3`, `max`, `outliers`). `boxplot_with` adds `value_label`, `log: true` and `outlier_color`. |
| `error_band(points, labels, opts, theme)` | Patterned vertical `lo..hi` confidence strips, caps, center line and markers from `BandPoint` values. |
| `violin(groups, opts, theme)` | Gaussian KDE density silhouettes with inner IQR whiskers, high-contrast median dot and 1 hit per `ViolinGroup`. |
| `ridgeline(groups, opts, theme)` | Compares distributions using overlapping density curves. |
| `hexbin(points, cols, opts, theme)` | Groups points into hexagonal cells and colors them by density. |
| `dumbbell(items, opts, theme)` | Connects two values per category to show the gap between them. |

### Financial (2)

| API | Data and behavior |
| --- | --- |
| `candlestick(candles, opts, theme)` | OHLC wicks and bullish/bearish bodies from `Candle` values (`open`, `high`, `low`, `close`), with 1 hit per candle. |
| `waterfall(steps, opts, theme)` | Running cumulative total with positive, negative and total bars, horizontal connectors, value labels and 1 hit per `WaterfallStep`. |

### Radial (3)

| API | Data and behavior |
| --- | --- |
| `pie(slices, opts)`, `doughnut(slices, opts, hole)` | Clockwise sectors from the top. `Slice { value, color }`. Non-positive weights are skipped. `hole` is a fraction of the radius. |
| `radar(series, maximum, opts)`, `radar_labeled(series, labels, maximum, opts, theme)` | Three or more axes with a common positive maximum; the labeled variant adds axis names and themed rings. |

### Hierarchical, relational, matrix & geo (11)

| API | Data and behavior |
| --- | --- |
| `heatmap(rows, palette, opts, labels?)`, `heatmap_themed(rows, opts, theme, labels?)` | Numeric matrix by rows and discrete palette. Optional `HeatmapLabels { rows, columns, values }` reserves margins for row/column labels and annotations. Selection returns row and column. |
| `sunburst(nodes, opts, theme)` | Supply `SunburstNode` parents before children. Each ring partitions its parent by the sum of positive leaf weights. Hits return depth and node index. |
| `parallel_coordinates(labels, rows, opts, theme)` | One line per `ParallelRow { label, values, color }`. Each axis spans the finite range of complete rows. Segment hits return the row and left axis indices. |
| `chord(labels, links, opts, theme)` | Supply labels and `SankeyLink` connections. Arc size reflects incident weight. A ribbon takes its source color. Hits return group (series 0) or link (series 1) and the original index. |
| `treemap(items, opts, theme)` | Proportional balanced binary subdivision along the longer axis from `TreeItem { label, value, color }`. |
| `graph(nodes, edges, opts, theme)` | Directed weighted node-link graph with deterministic circular layout and arrowheads from `GraphNode`/`GraphEdge`. |
| `wordcloud(words, opts, theme)` | Spiral placement with bounding-box collision avoidance from `WordItem { text, weight, color }`. |
| `sankey(nodes, links, opts, theme)` | Layered flow diagram with cubic Hermite ribbons and node bars from `SankeyNode`/`SankeyLink`. |
| `slopegraph(left_title, right_title, items, opts, theme)` | Connects paired values across two labeled columns. |
| `venn(sets, overlaps, opts, theme)` | Shows sets and their intersections. |
| `choropleth(regions, proj, opts, theme)` | Colors projected map regions by value. |

### Parallel coordinates

Use one line per observation to compare measurements with different units.
In this example, Cache has the highest request rate and the lowest P95 latency.
Compare heights within each axis. A rising segment across two axes shows a
change in relative position across metrics.

```blood
let opts = hemocharts.Options { width: 420, height: 240 }
let theme = hemocharts.Theme.blood()
let labels: Vec<str> = ["CPU %", "RAM GB", "I/O MB/s", "P95 ms", "Req/s"]
let rows: Vec<hemocharts.ParallelRow> = [
    hemocharts.ParallelRow { label: "API", values: [72.0, 8.0, 150.0, 45.0, 920.0] },
    hemocharts.ParallelRow { label: "Cache", values: [18.0, 32.0, 80.0, 4.0, 2400.0] },
    hemocharts.ParallelRow { label: "Search", values: [88.0, 22.0, 420.0, 95.0, 380.0] },
    hemocharts.ParallelRow { label: "Queue", values: [42.0, 4.0, 310.0, 18.0, 1500.0] }
]
let frame = hemocharts.parallel_coordinates(labels, rows, opts, theme)
```

Supply at least two labels. Put units in the labels and order each row's
values to match. The builder skips rows with missing, extra or nonfinite
values before computing each axis range. If every valid row has the same
value on an axis, all lines meet at its midpoint. Set a row's `color` to
override the theme palette.

For a tooltip, call `hemocharts.hit_test(frame, x, y, 4.0)` with pointer
coordinates in frame units. On a hit, `rows[hit.series]` gives the original
observation, even when earlier rows were skipped. The two endpoint values
are `row.values[hit.point]` and `row.values[hit.point + 1]`.

### Temporal (3)

| API | Data and behavior |
| --- | --- |
| `Axis { kind: .Time }` | Unix seconds in UTC; ticks align to fixed intervals and support anchored zoom/pan. |
| `calendar_matrix(values, start_weekday, opts, theme)` | GitHub-style 7-row contribution calendar with a 5-level intensity ramp and 1 hit per day. |
| `streamgraph(labels, series, opts, theme)` | Stacks series around a moving baseline to show changes in composition. |

### Interactive stress-test clouds (2, not chart types)

These are `Bubble`-based stress benchmarks used in the playground and gallery,
labeled separately from the chart types above.

| API | Data and behavior |
| --- | --- |
| `Bench 2k` | 2,000-bubble cloud: three `.Bubble` series over a spatial `HitIndex` with zoom/pan. |
| `Bench 20k` | 20,000-bubble cloud: four `.Bubble` series over a spatial `HitIndex`, rendered with batched Canvas 2D circles. |

Radial, matrix and advanced chart functions return a `Frame` with their own
colors; `Chart` axes and themes apply to Cartesian charts.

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
  interpolate geometries with compatible topology, preserve `hits` identity,
  and rebuild the spatial index. Different topologies apply a discrete switch.
  `Easing` provides `Linear`, `EaseIn`, `EaseOut`, and `EaseInOut`.
- `reveal(frame, t, easing)` animates a frame from zero geometry up to its
  final state: bars and stacks grow from their base, lines sweep in from the
  left, sectors open clockwise, and marks stagger along hit order. Background,
  grid, axes, legend swatches and text remain static.

```blood
let theme = hemocharts.Theme.blood_vault()
let frame = chart.render(theme)
let entering = hemocharts.reveal(frame, 0.4, .EaseInOut)
let blended = hemocharts.interpolate_eased(from_frame, frame, 0.5, .EaseOut)
```

## Spatial index

With 64 or more interactive elements, a multi-resolution grid index and bands
for elongated shapes are built. Each element occupies at most four cells.
Queries test the exact geometry of candidate primitives. Under dense overlaps
cost can still be linear. With few elements, large tolerances, or no index,
reverse linear scan is used.

For static output use `Chart { index_hits: false, .. }`. If you build a frame
manually or mutate its primitives or hit order, call `hemocharts.reindex(mut frame)`
before querying. Length changes automatically invalidate indexed lookup. An
in-place edit keeping the same length requires rebuilding the index.

## Rendering downstream

`Frame` is renderer-independent: `hemocharts.export.svg(frame)` emits SVG with
`<defs>` / `<pattern>` tiles for non-solid `FillPattern`s, while
`hemocharts.ui.adapter_canvas.paint_colored` emits vector triangles through
`ui.engine.tri_solid`. The browser playground uses
`hemocharts.web.pack_frame` to send the same frame used for hit testing to
Canvas 2D. Blood UI handles controls, layout and input independently.

From the repository root run `blood check hemocharts`, `blood test packages/core`,
and `blood lint hemocharts`. Consumers exhaustively matching `SeriesKind`,
`AxisType`, or `FillPattern` must handle all variants.
