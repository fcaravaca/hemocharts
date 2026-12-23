"""Benchmark steady-state render and hover cost for all 30 playground charts.

Runs against the live playground (default http://127.0.0.1:8124/):

    LD_LIBRARY_PATH=/tmp/hg-browser-libs/usr/lib/x86_64-linux-gnu \
        python3 packages/core/perf/bench_playground.py http://127.0.0.1:8124/

Pass --json for machine-readable output. Requires Playwright Chromium.
"""
import json
import statistics
import sys

from playwright.sync_api import sync_playwright

DEFAULT_URL = "http://127.0.0.1:8124/"
VIEWPORT = {"width": 960, "height": 740}
SAMPLES = 5
PATTERN_TARGET = "pattern · halftone"
CHART_NAMES = [
    "Bars", "Grouped", "Stacked", "HBar", "Hist",
    "Line", "Smooth", "Step", "Area", "Stem",
    "Scatter", "Bubble", "Dual Y", "Boxplot", "Candle",
    "Pie", "Doughnut", "Radar", "Heatmap", "Waterfall",
    "Band", "Bench 2k", "Time", "Bench 20k", "Calendar",
    "Treemap", "Graph", "Words", "Violin", "Sankey",
]
CALL_KEYS = ("fillRect", "roundRect", "arc", "fill", "fillText")
INSTRUMENTED = ("fillRect", "roundRect", "arc", "fill", "stroke", "fillText")
LIMITS = {"render_ms": 16.6, "hover_ms": 16.6, "fill": 300, "calls": 4000}

# Installed before any page script. Wraps CanvasRenderingContext2D.prototype and
# performance.now(), then exposes a small synchronous measurement harness used to
# drive the real DOM buttons / pointermove handlers without Playwright round-trip
# latency inside the timed region.
INIT_SCRIPT = r"""
(() => {
  const nativeNow = performance.now.bind(performance);
  const proto = CanvasRenderingContext2D.prototype;
  const names = ['fillRect', 'roundRect', 'arc', 'fill', 'stroke', 'fillText'];
  const orig = {};
  const state = { active: false, counts: {}, texts: [] };

  for (const name of names) {
    if (typeof proto[name] !== 'function') continue;
    orig[name] = proto[name];
    proto[name] = function (...args) {
      if (!state.active) return orig[name].apply(this, args);
      state.counts[name] = (state.counts[name] || 0) + 1;
      if (name === 'fillText' && typeof args[0] === 'string') {
        state.texts.push([args[0], args[1], args[2]]);
      }
      return orig[name].apply(this, args);
    };
  }
  // Transparent performance.now() instrumentation: host.js uses this for step
  // timestamps and wakeup deadlines, so timing stays faithful to the live app.
  performance.now = function () { return nativeNow(); };

  const buttons = () => [...document.querySelectorAll('#access button, #access-overlay button')];
  const button = label => buttons().find(b => b.getAttribute('aria-label') === label);
  const hudFromTexts = texts => {
    const at = label => texts.findIndex(t => t[0] === label);
    const valueAfter = idx => {
      if (idx < 0 || idx + 1 >= texts.length) return null;
      const v = texts[idx + 1][0];
      return /^\d+$/.test(v) ? Number(v) : null;
    };
    const prims = valueAfter(at('prims'));
    const hits = valueAfter(at('hits'));
    const footer = texts.find(t => typeof t[0] === 'string' && t[0].includes('point #'));
    const m = footer ? /point #(\d+)/.exec(footer[0]) : null;
    return { prims, hits, hover_point: m ? Number(m[1]) : null };
  };
  const measure = fn => {
    state.active = true;
    state.counts = {};
    state.texts = [];
    const start = performance.now();
    fn();
    const ms = performance.now() - start;
    state.active = false;
    return { ms, counts: { ...state.counts }, hud: hudFromTexts(state.texts) };
  };

  const surface = () => document.getElementById('surface');
  const pointerMove = (x, y) => {
    surface().dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, isPrimary: true, pointerId: 1, clientX: x, clientY: y,
    }));
  };

  window.__hgBench = {
    select(label) {
      const b = button(label);
      if (!b) throw Error('Missing chart button: ' + label);
      return measure(() => b.click());
    },
    patternLabel() {
      const b = buttons().find(x => (x.getAttribute('aria-label') || '').startsWith('pattern'));
      return b ? b.getAttribute('aria-label') : null;
    },
    normalizePattern(target) {
      for (let i = 0; i < 3; i++) {
        const label = this.patternLabel();
        if (label === target) return label;
        if (!label) throw Error('Missing pattern button');
        button(label).click();
      }
      return this.patternLabel();
    },
    // Two clicks return to the same pattern state; the second is the steady-state
    // full-frame render measured at a fixed pattern across all 30 charts.
    patternSample(target) {
      let label = this.normalizePattern(target);
      if (label !== target) throw Error('Cannot reach pattern ' + target);
      const away = button(label);
      measure(() => away.click());
      label = this.patternLabel();
      const back = button(label);
      return measure(() => back.click());
    },
    chartRect() {
      const b = buttons().find(x => {
        const r = x.getBoundingClientRect();
        return r.width >= 300 && r.height >= 150;
      });
      return b ? b.getBoundingClientRect().toJSON() : surface().getBoundingClientRect().toJSON();
    },
    leave() {
      surface().dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    },
    move(x, y) {
      return measure(() => pointerMove(x, y));
    },
    // Probe a coarse grid to find points that actually hit a drawn primitive.
    probeGrid(rect, cols, rows) {
      const found = [];
      for (let j = 1; j <= rows; j++) {
        for (let i = 1; i <= cols; i++) {
          const x = rect.left + rect.width * i / (cols + 1);
          const y = rect.top + rect.height * j / (rows + 1);
          const r = measure(() => pointerMove(x, y));
          if (r.hud.hover_point !== null) found.push({ x, y });
        }
      }
      this.leave();
      return found;
    },
    stats() {
      return document.getElementById('stats')?.textContent || '';
    },
  };
})();
"""


def median(values):
    return statistics.median(values)


def median_counts(samples):
    return {key: int(median([s["counts"].get(key, 0) for s in samples])) for key in INSTRUMENTED}


def flags_for(render_ms, hover_ms, counts):
    flags = []
    hot_calls = sum(counts[k] for k in ("fillRect", "roundRect", "arc", "fill"))
    if render_ms > LIMITS["render_ms"]:
        flags.append("SLOW_RENDER")
    if hover_ms > LIMITS["hover_ms"]:
        flags.append("SLOW_HOVER")
    if counts["fill"] > LIMITS["fill"]:
        flags.append("HIGH_FILLS")
    if hot_calls > LIMITS["calls"]:
        flags.append("HIGH_CALLS")
    return flags, hot_calls


def wait_at_rest(page):
    page.wait_for_function(
        "() => (document.getElementById('counter')?.textContent || '').includes('at rest')",
        timeout=60000,
    )


def bench_chart(page, name):
    page.evaluate("(n) => window.__hgBench.select(n)", name)
    wait_at_rest(page)

    render_samples = []
    for _ in range(SAMPLES):
        sample = page.evaluate("(p) => window.__hgBench.patternSample(p)", PATTERN_TARGET)
        render_samples.append(sample)
    wait_at_rest(page)

    rect = page.evaluate("() => window.__hgBench.chartRect()")
    hit_points = page.evaluate(
        "([r, c, rows]) => window.__hgBench.probeGrid(r, c, rows)", [rect, 9, 5]
    )
    if hit_points:
        targets = [hit_points[i * len(hit_points) // SAMPLES] for i in range(SAMPLES)]
    else:
        targets = [
            {"x": rect["left"] + rect["width"] * (i + 1) / (SAMPLES + 1),
             "y": rect["top"] + rect["height"] / 2}
            for i in range(SAMPLES)
        ]

    hover_samples = []
    for pt in targets:
        page.evaluate("() => window.__hgBench.leave()")
        hover_samples.append(page.evaluate("([x, y]) => window.__hgBench.move(x, y)", [pt["x"], pt["y"]]))
    wait_at_rest(page)

    render_ms = median([s["ms"] for s in render_samples])
    hover_ms = median([s["ms"] for s in hover_samples])
    counts = median_counts(render_samples)
    hover_counts = median_counts(hover_samples)
    flags, hot_calls = flags_for(render_ms, hover_ms, counts)
    hud = render_samples[len(render_samples) // 2]["hud"]

    return {
        "chart": name,
        "render_ms": round(render_ms, 3),
        "hover_ms": round(hover_ms, 3),
        "fillRect": counts["fillRect"],
        "roundRect": counts["roundRect"],
        "arc": counts["arc"],
        "fill": counts["fill"],
        "fillText": counts["fillText"],
        "stroke": counts["stroke"],
        "hover_canvas_calls": sum(hover_counts.values()),
        "canvas_calls": sum(counts.values()),
        "hot_calls": hot_calls,
        "prims": hud["prims"],
        "hits": hud["hits"],
        "flags": flags,
        "render_samples_ms": [round(s["ms"], 3) for s in render_samples],
        "hover_samples_ms": [round(s["ms"], 3) for s in hover_samples],
    }


def print_table(rows):
    headers = ("Chart", "render_ms", "hover_ms", "fillRect", "roundRect", "arc", "fill", "fillText", "flags")
    table = [
        [r["chart"], f"{r['render_ms']:.2f}", f"{r['hover_ms']:.2f}",
         str(r["fillRect"]), str(r["roundRect"]), str(r["arc"]),
         str(r["fill"]), str(r["fillText"]), ",".join(r["flags"]) or "-"]
        for r in rows
    ]
    widths = [max(len(headers[i]), max(len(row[i]) for row in table)) for i in range(len(headers))]
    line = lambda cells: "  ".join(
        cells[i].ljust(widths[i]) if i in (0, len(headers) - 1) else cells[i].rjust(widths[i])
        for i in range(len(headers))
    )
    print(line(headers))
    print("  ".join("-" * w for w in widths))
    for row in table:
        print(line(row))


def print_report(url, results):
    print(f"Hemocharts playground benchmark | {url} | {VIEWPORT['width']}x{VIEWPORT['height']} | "
          f"{SAMPLES} samples (median), pattern=halftone")
    print()
    print_table(results)
    print()
    print("BENCHMARKS HUD:")
    hud_headers = ("Chart", "prims", "hits")
    hud_rows = [[r["chart"], str(r["prims"]), str(r["hits"])] for r in results]
    hud_widths = [max(len(hud_headers[i]), max(len(row[i]) for row in hud_rows)) for i in range(3)]
    hud_line = lambda cells: "  ".join(
        cells[i].ljust(hud_widths[i]) if i == 0 else cells[i].rjust(hud_widths[i])
        for i in range(3)
    )
    print(hud_line(hud_headers))
    print("  ".join("-" * w for w in hud_widths))
    for row in hud_rows:
        print(hud_line(row))
    print()
    by_render = sorted(results, key=lambda r: r["render_ms"], reverse=True)[:5]
    print("Top 5 slowest render (ms):")
    for i, r in enumerate(by_render, 1):
        print(f"  {i}. {r['chart']}: {r['render_ms']:.2f} ms"
              + (f" [{','.join(r['flags'])}]" if r["flags"] else ""))
    print()
    by_calls = sorted(results, key=lambda r: r["canvas_calls"], reverse=True)[:5]
    print("Top 5 Canvas 2D calls per frame:")
    for i, r in enumerate(by_calls, 1):
        print(f"  {i}. {r['chart']}: {r['canvas_calls']} calls "
              f"(fillRect={r['fillRect']}, roundRect={r['roundRect']}, arc={r['arc']}, "
              f"fill={r['fill']}, fillText={r['fillText']})")


def main(argv):
    as_json = "--json" in argv
    urls = [a for a in argv if not a.startswith("--")]
    if len(urls) > 1:
        print("usage: bench_playground.py [url] [--json]", file=sys.stderr)
        return 2
    url = urls[0] if urls else DEFAULT_URL

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport=VIEWPORT, device_scale_factor=1)
        page.add_init_script(INIT_SCRIPT)
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => (document.getElementById('status')?.textContent || '').includes('Blood')",
            timeout=30000,
        )
        wait_at_rest(page)
        results = []
        for name in CHART_NAMES:
            try:
                results.append(bench_chart(page, name))
            except Exception as exc:
                raise RuntimeError(f"Benchmark failed on chart {name!r}: {exc}") from exc
        stats = page.evaluate("() => window.__hgBench.stats()")
        browser.close()

    results.sort(key=lambda r: (r["render_ms"], r["canvas_calls"]), reverse=True)
    if as_json:
        print(json.dumps({
            "url": url,
            "viewport": VIEWPORT,
            "samples": SAMPLES,
            "pattern": "halftone",
            "limits": LIMITS,
            "stats": stats,
            "results": results,
        }, indent=2, ensure_ascii=False))
    else:
        print_report(url, results)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
