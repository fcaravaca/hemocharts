"""Rigorous cross-library benchmark for hemocharts core: layout/prepare + 1000 hit queries.

Measures the same deterministic scatter, line and bar workloads across:
  - hemocharts core compiled natively to Wasm (layout + hit_test via FFI)
  - Chart.js 4.4.9 UMD, ECharts 5.6.0, uPlot 1.6.32 (local bundles only)

No JavaScript package is added to this repository. Pass --libs with a directory
holding chart.umd.js, echarts.min.js and uPlot.iife.min.js (e.g. /tmp/hc_bench_libs).

Methodology (per workload):
  - 1200x800 viewport, DPR 1, identical plot rectangle [64,1168] x [20,758],
    identical explicit axis domains, identical integer data and 1000 query points.
  - 1 discarded warmup + 21 measured iterations; p50 = median, p95 = nearest rank.
  - `prepare` is layout/prepare for each engine. Chart.js (`update` + `draw`)
    and ECharts (`setOption` + `zr.flush`) paint their canvas synchronously
    here; hemocharts Wasm builds geometry + the hit index only; uPlot times
    only synchronous `setData` (uPlot defers painting to rAF, awaited outside
    the timed region).
  - `hit1000` is 1000 hit queries in a single JS->Wasm batch (hemocharts),
    1000 built-in API queries (Chart.js, ECharts), or 1000 queries through a
    documented JS adapter over uPlot's `setCursor`/`valToPos` (uPlot has no
    built-in arbitrary 2D hit_test).
  - Selected IDs are compared against the hemocharts Wasm reference outside
    the timed regions and the exact agreement is reported.

Usage:
  python3 -B packages/core/perf/compare_suite.py --libs /tmp/hc_bench_libs
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

from compare_index import CORE

VIEWPORT = {"width": 1200, "height": 800}
SAMPLES = 21
QUERIES = 1000
PLOT = {"left": 64, "right": 1168, "top": 20, "bottom": 758}

# (label, kind, n, xmin, xmax, ymin, ymax)
# kind: 0 scatter, 1 line, 2 bars
WORKLOADS = [
    ("scatter_1k", 0, 1000, 0.0, 120000.0, 0.0, 120000.0),
    ("scatter_10k", 0, 10000, 0.0, 120000.0, 0.0, 120000.0),
    ("scatter_20k", 0, 20000, 0.0, 120000.0, 0.0, 120000.0),
    ("line_1k", 1, 1000, -0.05 * 999, 1.05 * 999, 0.0, 100.0),
    ("line_10k", 1, 10000, -0.05 * 9999, 1.05 * 9999, 0.0, 100.0),
    ("bars_100", 2, 100, -0.05 * 100, 1.05 * 100, 0.0, 100.0),
    ("bars_1k", 2, 1000, -0.05 * 1000, 1.05 * 1000, 0.0, 100.0),
]

LIB_FILES = {
    "chartjs": "chart.umd.js",
    "echarts": "echarts.min.js",
    "uplot": "uPlot.iife.min.js",
}

WASM_SOURCE = """
namespace hemocharts

// Deterministic datasets matching the JS generator in compare_suite.py.
@export("fixture")
pub fn fixture(kind: u32, size: u64) -> u64 {
    let pts: Vec<Point> = []
    let xmin: f64 = 0.0
    let xmax: f64 = 120000.0
    let ymin: f64 = 0.0
    let ymax: f64 = 120000.0
    let k: SeriesKind = .Scatter
    for i in 0..size {
        if kind == 0u32 {
            pts.push(Point { x: 5000.0 + (i * 142857 % 100003).to_f64(), y: 5000.0 + (i * i * 71 % 100043).to_f64() })
        } else if kind == 1u32 {
            pts.push(Point { x: i.to_f64(), y: 10.0 + ((i * 7919) % 1000).to_f64() * 0.08 })
        } else {
            pts.push(Point { x: i.to_f64(), y: 5.0 + ((i * 2654435761) % 1000).to_f64() * 0.09 })
        }
    }
    if kind == 0u32 {
        xmin = 0.0
        xmax = 120000.0
        ymin = 0.0
        ymax = 120000.0
        k = .Scatter
    } else if kind == 1u32 {
        xmin = -0.05 * (size.to_f64() - 1.0)
        xmax = 1.05 * (size.to_f64() - 1.0)
        ymin = 0.0
        ymax = 100.0
        k = .Line
    } else {
        xmin = -0.05 * size.to_f64()
        xmax = 1.05 * size.to_f64()
        ymin = 0.0
        ymax = 100.0
        k = .Bar
    }
    let chart = Chart {
        legend: false,
        options: Options { width: 1200, height: 800, pad: 20.0 },
        x: Axis { min: .Some(xmin), max: .Some(xmax), pad: 0.0 },
        y: Axis { min: .Some(ymin), max: .Some(ymax), pad: 0.0 },
        series: [Series { kind: k, points: move pts }]
    }
    std.hot.box_new(move chart)
}

@export("prepare")
pub fn prepare(handle: u64) -> u64 {
    let c = std.hot.box_take<Chart>(handle)
    let f = layout(c)
    std.hot.box_put<Chart>(handle, move c)
    std.hot.box_new(move f)
}

@export("pick")
pub fn pick(handle: u64, x: f64, y: f64) -> u32 {
    let f = std.hot.box_take<Frame>(handle)
    let id = if hit_test(f, x, y, 1.0) is .Some(h) { h.point.to_u32() + 1 } else { 0u32 }
    std.hot.box_put<Frame>(handle, move f)
    id
}

@export("release_frame")
pub fn release_frame(handle: u64) { std.hot.box_drop<Frame>(handle) }

@export("release_chart")
pub fn release_chart(handle: u64) { std.hot.box_drop<Chart>(handle) }
"""

WASM_WORKLOAD = """spec => {
  const w = window.hg;
  const chart = w.fixture(spec.kind, BigInt(spec.n));
  const queries = window.hcQueries;
  const layout = [], hit1000 = [];
  let ids = null, check = 0;
  for (let k = 0; k < 22; k++) {
    const a = performance.now();
    const frame = w.prepare(chart);
    const b = performance.now();
    let sum = 0;
    for (const q of queries) sum += w.pick(frame, q[0], q[1]);
    const d = performance.now();
    if (k) {
      if (sum !== check) throw Error('Unstable Wasm hit results');
      layout.push(b - a);
      hit1000.push(d - b);
    }
    check = sum;
    if (k === 21) ids = queries.map(q => w.pick(frame, q[0], q[1]));
    w.release_frame(frame);
  }
  w.release_chart(chart);
  return {layout, hit1000, ids};
}"""

JS_WORKLOAD = """async spec => {
  const d = window.hcData(spec.kind, spec.n);
  const queries = window.hcQueries;
  const eng = spec.engine;
  const host = document.querySelector('#host');
  const points = new Array(spec.n);
  for (let i = 0; i < spec.n; i++) points[i] = {x: d.x[i+1], y: d.y[i+1]};
  const barPx = 0.64 * (1168 - 64) / (spec.xmax - spec.xmin);

  let prepare, pick, destroy, afterPrepare = () => {};

  if (eng === 'chartjs') {
    const type = spec.kind === 0 ? 'scatter' : (spec.kind === 1 ? 'line' : 'bar');
    const ds = {data: points, pointRadius: 3, pointHitRadius: 1, pointBorderWidth: 0,
      borderWidth: 1, tension: 0, categoryPercentage: 0.8, barPercentage: 0.8, borderSkipped: false};
    const chart = new Chart(document.querySelector('#c'), {
      type,
      data: {datasets: [ds]},
      options: {
        parsing: false, animation: false, responsive: false, devicePixelRatio: 1, events: [],
        plugins: {legend: {display: false}, tooltip: {enabled: false}},
        layout: {autoPadding: false, padding: {left: 64, right: 32, top: 20, bottom: 42}},
        scales: {
          x: {type: 'linear', display: false, offset: false, min: spec.xmin, max: spec.xmax},
          y: {type: 'linear', display: false, min: spec.ymin, max: spec.ymax}
        }
      }
    });
    prepare = () => { chart.update('none'); chart.draw(); };
    pick = (qx, qy) => {
      const hits = chart.getElementsAtEventForMode(
        {native: {}, x: qx, y: qy}, 'point', {intersect: true, includeInvisible: true}, false);
      return hits.length ? hits[hits.length - 1].index + 1 : 0;
    };
    destroy = () => chart.destroy();
  } else if (eng === 'echarts') {
    const kind = ['scatter', 'line', 'bar'][spec.kind];
    const s = {type: kind, data: points.map(p => [p.x, p.y]), animation: false, progressive: 0};
    if (spec.kind === 0) s.symbolSize = 8;
    if (spec.kind === 1) { s.symbolSize = 8; s.showSymbol = true; s.lineStyle = {width: 1}; }
    if (spec.kind === 2) s.barWidth = barPx;
    const chart = echarts.init(document.querySelector('#ec'), null,
      {width: 1200, height: 800, renderer: 'canvas', devicePixelRatio: 1});
    const option = {
      animation: false,
      grid: {left: 64, right: 32, top: 20, bottom: 42, containLabel: false},
      xAxis: {type: 'value', show: false, min: spec.xmin, max: spec.xmax,
        axisLine: {show: false}, axisTick: {show: false}, splitLine: {show: false}},
      yAxis: {type: 'value', show: false, min: spec.ymin, max: spec.ymax,
        axisLine: {show: false}, axisTick: {show: false}, splitLine: {show: false}},
      series: [s]
    };
    const zr = chart.getZr();
    prepare = () => { chart.setOption(option, {notMerge: true, lazyUpdate: false}); zr.flush(); };
    pick = (qx, qy) => {
      const h = zr.handler.findHover(qx, qy);
      const t = h && h.target;
      if (!t) return 0;
      for (const k in t) {
        const v = t[k];
        if (k.startsWith('__ec') && v && typeof v === 'object' && 'dataIndex' in v) return v.dataIndex + 1;
      }
      return 0;
    };
    destroy = () => chart.dispose();
  } else if (eng === 'uplot') {
    // uPlot requires ascending x, so scatter is pre-sorted with an index map.
    let order = null, ux = new Float64Array(spec.n), uy = new Float64Array(spec.n);
    if (spec.kind === 0) {
      order = Array.from({length: spec.n}, (_, i) => i)
        .sort((a, b) => d.x[a + 1] - d.x[b + 1]);
      for (let k = 0; k < spec.n; k++) { ux[k] = d.x[order[k] + 1]; uy[k] = d.y[order[k] + 1]; }
    } else {
      for (let i = 0; i < spec.n; i++) { ux[i] = d.x[i + 1]; uy[i] = d.y[i + 1]; }
    }
    const data = [ux, uy];
    const paths = spec.kind === 0 ? uPlot.paths.points({size: [8]})
      : (spec.kind === 2 ? uPlot.paths.bars({size: [barPx]}) : uPlot.paths.linear());
    const u = new uPlot({
      width: 1200, height: 800, padding: [20, 32, 42, 64],
      axes: [{show: false, size: 0}, {show: false, size: 0}],
      scales: {x: {time: false, range: () => [spec.xmin, spec.xmax]},
               y: {range: () => [spec.ymin, spec.ymax]}},
      series: [{}, {paths}]
    }, data, host);
    // uPlot defers painting to rAF. `prepare` times only the synchronous
    // setData + typed-array copy; the async canvas paint is awaited outside
    // the timed region so scales and valToPos are resolved before hit queries.
    prepare = () => { u.setData([ux.slice(), uy.slice()]); };
    afterPrepare = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    // uPlot has no built-in arbitrary 2D hit_test. This adapter uses its
    // setCursor/posToIdx nearest-x lookup plus a bounded window over
    // valToPos projections, returning the topmost (highest data-index) hit.
    pick = (qx, qy) => {
      u.setCursor({left: qx - u.bbox.left, top: qy - u.bbox.top});
      const center = u.cursor.idx;
      if (center == null || center < 0 || center >= spec.n) return 0;
      let best = 0;
      const reach = spec.kind === 2 ? barPx / 2 + 1 : 4;
      for (let j = center; j >= 0; j--) {
        const px = u.valToPos(ux[j], 'x', true);
        if (qx - px > reach) break;
        if (qx - px < -reach) continue;
        const py = u.valToPos(uy[j], 'y', true);
        const orig = order ? order[j] : j;
        if (spec.kind === 2) {
          if (Math.abs(qx - px) <= reach && qy >= py - 1 && qy <= 758 + 1 && orig + 1 > best)
            best = orig + 1;
        } else {
          const dx = qx - px, dy = qy - py;
          if (dx * dx + dy * dy <= 16 && orig + 1 > best) best = orig + 1;
        }
      }
      for (let j = center + 1; j < spec.n; j++) {
        const px = u.valToPos(ux[j], 'x', true);
        if (px - qx > reach) break;
        const py = u.valToPos(uy[j], 'y', true);
        const orig = order ? order[j] : j;
        if (spec.kind === 2) {
          if (Math.abs(qx - px) <= reach && qy >= py - 1 && qy <= 758 + 1 && orig + 1 > best)
            best = orig + 1;
        } else {
          const dx = qx - px, dy = qy - py;
          if (dx * dx + dy * dy <= 16 && orig + 1 > best) best = orig + 1;
        }
      }
      return best;
    };
    destroy = () => u.destroy();
  } else {
    throw Error('Unknown engine ' + eng);
  }

  const layout = [], hit1000 = [];
  let ids = null, check = 0;
  for (let k = 0; k < 22; k++) {
    const a = performance.now();
    prepare();
    const b = performance.now();
    await afterPrepare();
    const c = performance.now();
    let sum = 0;
    for (const q of queries) sum += pick(q[0], q[1]);
    const d = performance.now();
    if (k) {
      if (sum !== check) throw Error('Unstable ' + eng + ' hit results');
      layout.push(b - a);
      hit1000.push(d - c);
    }
    check = sum;
    if (k === 21) ids = queries.map(q => pick(q[0], q[1]));
  }
  destroy();
  return {layout, hit1000, ids};
}"""

JS_HELPERS = """() => {
  window.hcQueries = Array.from({length: 1000}, (_, i) => [i * 59 % 1200, i * 97 % 800]);
  window.hcData = (kind, n) => {
    const x = new Float64Array(n + 1), y = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      if (kind === 0) {
        x[i + 1] = 5000 + (i * 142857 % 100003);
        y[i + 1] = 5000 + (i * i * 71 % 100043);
      } else if (kind === 1) {
        x[i + 1] = i;
        y[i + 1] = 10 + ((i * 7919) % 1000) * 0.08;
      } else {
        x[i + 1] = i;
        y[i + 1] = 5 + ((i * 2654435761) % 1000) * 0.09;
      }
    }
    return {x, y};
  };
}"""


def build_wasm():
    symbols = ["fixture", "prepare", "pick", "release_frame", "release_chart"]
    with tempfile.TemporaryDirectory(prefix="hemocharts-suite-wasm-") as directory:
        for path in CORE.glob("*.blood"):
            if path.is_file() and not path.name.endswith("_tests.blood"):
                shutil.copyfile(path, Path(directory, path.name))
        Path(directory, "package.blood").write_text(
            'Package { name: "hemocharts", version: "0.1.0", ffi: Ffi { symbols: ['
            + ",".join(f'"{s}"' for s in symbols)
            + '] } }\n')
        Path(directory, "driver.blood").write_text(WASM_SOURCE)
        subprocess.run([os.environ.get("BLOOD", "blood"), "build", "hemocharts",
                        "--target", "wasm32", "--emit", "cdylib", "-o", "measure.wasm"],
                       cwd=directory, check=True)
        raw = Path(directory, "measure.wasm").read_bytes()
        return base64.b64encode(raw).decode(), hashlib.sha256(raw).hexdigest(), len(raw)


def stats(values):
    ordered = sorted(values)
    return {"p50_ms": round(statistics.median(ordered), 5),
            "p95_ms": round(ordered[19], 5), "samples": len(ordered)}


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def collect_env(browser, lib_paths, wasm_sha, wasm_bytes):
    def sh(cmd):
        try:
            return subprocess.check_output(cmd, text=True, stderr=subprocess.DEVNULL).strip()
        except Exception:
            return "unavailable"
    lscpu = sh(["lscpu"])
    cpu_model = lscpu.split("Model name:")[1].strip().splitlines()[0] if "Model name:" in lscpu else "unavailable"
    return {
        "cpu_model": cpu_model,
        "cpu_cores": sh(["nproc"]),
        "os": platform.system() + " " + platform.release(),
        "kernel": sh(["uname", "-a"]),
        "blood": sh([os.environ.get("BLOOD", "blood"), "--version"]),
        "chromium": browser.version if browser else "unavailable",
        "python": platform.python_version(),
        "wasm_sha256": wasm_sha,
        "wasm_bytes": wasm_bytes,
        "bundles": {name: {"path": str(path), "sha256": sha256(path),
                           "bytes": Path(path).stat().st_size}
                    for name, path in lib_paths.items()},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--libs", default="/tmp/hc_bench_libs",
                        help="directory containing chart.umd.js, echarts.min.js and uPlot.iife.min.js")
    parser.add_argument("--engines", default="wasm,chartjs,echarts,uplot",
                        help="comma-separated subset of engines")
    parser.add_argument("--json", help="optional path for machine-readable output")
    args = parser.parse_args()

    lib_dir = Path(args.libs)
    lib_paths = {name: lib_dir / filename for name, filename in LIB_FILES.items()}
    for name, path in lib_paths.items():
        if not path.is_file():
            raise SystemExit(f"missing bundle for {name}: {path}")

    engines = [e.strip() for e in args.engines.split(",")]
    wasm_b64, wasm_sha, wasm_bytes = build_wasm()

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport=VIEWPORT, device_scale_factor=1)
        page.set_content(
            '<div id="host" style="position:relative;width:1200px;height:800px;margin:0">'
            '<canvas id="c" width="1200" height="800"></canvas>'
            '<div id="ec" style="width:1200px;height:800px"></div></div>')
        page.evaluate(JS_HELPERS)
        for path in lib_paths.values():
            page.add_script_tag(path=str(path.resolve()))
        page.evaluate("""async encoded => {
            const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
            window.hg = (await WebAssembly.instantiate(bytes, {})).instance.exports;
            window.hg.__wasm_call_ctors?.();
        }""", wasm_b64)
        # Wait for uPlot's deferred first paint before any timed work.
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        env = collect_env(browser, lib_paths, wasm_sha, wasm_bytes)
        print("ENV " + json.dumps(env), flush=True)
        print("versions " + json.dumps({
            "Chart": page.evaluate("Chart.version"),
            "echarts": page.evaluate("echarts.version"),
            "uPlot": "1.6.32 (bundle banner)",
        }), flush=True)

        results = []
        for label, kind, n, xmin, xmax, ymin, ymax in WORKLOADS:
            spec = {"label": label, "kind": kind, "n": n,
                    "xmin": xmin, "xmax": xmax, "ymin": ymin, "ymax": ymax}
            row = {"workload": label, "points": n, "engines": {}}
            ref = None
            for eng in ["wasm"] + [e for e in engines if e != "wasm"]:
                if eng not in engines:
                    continue
                if eng == "wasm":
                    out = page.evaluate(WASM_WORKLOAD, spec)
                    ref = out["ids"]
                else:
                    s = dict(spec, engine=eng)
                    out = page.evaluate(JS_WORKLOAD, s)
                agree = sum(1 for a, b in zip(ref, out["ids"]) if a == b) if ref else None
                row["engines"][eng] = {
                    "prepare": stats(out["layout"]),
                    "hit1000": stats(out["hit1000"]),
                    "agree": agree,
                    "queries": QUERIES,
                }
            results.append(row)
            print("RESULT " + json.dumps(row), flush=True)
        browser.close()

    if args.json:
        Path(args.json).write_text(json.dumps({"env": env, "results": results}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
