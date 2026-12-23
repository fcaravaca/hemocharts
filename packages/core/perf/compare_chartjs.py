"""Cross-check selected IDs and report separate timings. Pass a local Chart.js UMD bundle."""
import json
import statistics
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright
from compare_index import run_native
import wasm_workload


def metrics(values):
    ordered = sorted(values)
    return dict(median_ms=round(statistics.median(ordered), 5),
                p95_ms=round(ordered[19], 5), samples=len(ordered))


def main(bundle):
    samples, answers, sums = run_native()
    wasm = wasm_workload.build()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1200, "height": 800}, device_scale_factor=1)
        page.set_content('<canvas id="chart" width="1200" height="800"></canvas>')
        page.add_script_tag(path=str(bundle.resolve()))
        page.evaluate("""async encoded => {
            const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
            window.hg = (await WebAssembly.instantiate(bytes, {})).instance.exports;
            window.hg.__wasm_call_ctors?.();
        }""", wasm)
        print("Chromium", browser.version, "Chart.js", page.evaluate("Chart.version"), flush=True)
        for n in (1000, 10000, 100000):
            hg = page.evaluate(wasm_workload.WORKLOAD, n)
            if hg.pop("ids") != answers[n]:
                raise RuntimeError(f"Wasm mismatch at {n} points")
            result = page.evaluate(WORKLOAD, n)
            ids = result.pop("ids")
            if ids != answers[n] or sum(ids) != int(sums[str(n)]):
                raise RuntimeError(f"Geometry or selection mismatch at {n} points")
            report = {"points": n, "matched": len(ids)}
            for mode in ("true", "false"):
                layout, hits = zip(*samples[n, mode][1:])
                label = "index" if mode == "true" else "linear"
                report[label] = {k: metrics([t / 1e6 for t in values])
                                 for k, values in (("layout", layout), ("hit1000", hits))}
            report["wasm"] = {k: metrics(v) for k, v in hg.items()}
            report["chartjs"] = {k: metrics(v) for k, v in result.items()}
            print(json.dumps(report), flush=True)
        browser.close()


WORKLOAD = """n => {
  const data = Array.from({length:n}, (_,i) => ({x:i*142857%100003, y:i*i*71%100043}));
  const canvas = document.querySelector('canvas');
  let block = true;
  const chart = new Chart(canvas, {
    type:'scatter',
    data:{datasets:[{data, pointRadius:3, pointHitRadius:1, pointBorderWidth:0}]},
    options:{
      devicePixelRatio:1, events:[], responsive:false, animation:false,
      plugins:{legend:{display:false}, tooltip:{enabled:false}},
      layout:{autoPadding:false, padding:{left:64, right:32, top:20, bottom:42}},
      scales:{x:{type:'linear',display:false,min:0,max:120000},
              y:{type:'linear',display:false,min:0,max:120000}}
    },
    plugins:[{id:'timing', beforeDraw:()=>!block}]
  });
  const queries = Array.from({length:1000}, (_,i) => ({native:{}, x:i*59%1200, y:i*97%800}));
  const options = {intersect:true, includeInvisible:true, axis:'xy'};
  const pick = ev => {
    const hits = chart.getElementsAtEventForMode(ev,'point',options,false);
    return hits.length ? hits[hits.length-1].index+1 : 0;
  };
  const stats = {update:[], draw:[], hit1000:[]};
  let check = 0;
  for (let k=0; k<22; k++) {
    block = true;
    const a = performance.now();
    chart.update('none');
    const b = performance.now();
    block = false;
    chart.draw();
    const d = performance.now();
    let sum = 0;
    for (const ev of queries) sum += pick(ev);
    const e = performance.now();
    if (k) {
      if (sum !== check) throw Error('Unstable hit results');
      stats.update.push(b-a);
      stats.draw.push(d-b);
      stats.hit1000.push(e-d);
    }
    check = sum;
  }
  stats.ids = queries.map(pick);
  chart.destroy();
  return stats;
}"""


if __name__ == "__main__":
    main(Path(sys.argv[1]))
