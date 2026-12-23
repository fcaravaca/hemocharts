"""Compile a disposable core-only Wasm fixture. No renderer or DOM dependency."""
import base64
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from compare_index import CORE

SOURCE = """
namespace hemocharts

@export("fixture")
pub fn fixture(size: u64) -> u64 {
    let pts: Vec<Point> = []
    for i in 0..size {
        pts.push(Point { x: (i * 142857 % 100003).to_f64(), y: (i*i * 71 % 100043).to_f64() })
    }
    let chart = Chart { legend: false, options: Options { width: 1200, height: 800 },
        series: [Series { kind: .Scatter, points: move pts }] }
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
    let id = if hit_test(f,x,y,1.0) is .Some(h) { h.point.to_u32()+1 } else { 0u32 }
    std.hot.box_put<Frame>(handle, move f)
    id
}

@export("release_frame")
pub fn release_frame(handle: u64) { std.hot.box_drop<Frame>(handle) }

@export("release_chart")
pub fn release_chart(handle: u64) { std.hot.box_drop<Chart>(handle) }
"""


def build():
    with tempfile.TemporaryDirectory(prefix="hemocharts-wasm-") as directory:
        for path in CORE.glob("*.blood"):
            if path.is_file() and not path.name.endswith("_tests.blood"):
                shutil.copyfile(path, Path(directory, path.name))
        Path(directory, "package.blood").write_text(
            'Package { name: "hemocharts", version: "0.1.0", ffi: Ffi { symbols: '
            '["fixture","prepare","pick","release_frame","release_chart"] } }')
        Path(directory, "driver.blood").write_text(SOURCE)
        subprocess.run([os.environ.get("BLOOD", "blood"), "build", "hemocharts",
                        "--target", "wasm32", "--emit", "cdylib", "-o", "measure.wasm"],
                       cwd=directory, check=True)
        return base64.b64encode(Path(directory, "measure.wasm").read_bytes()).decode()


WORKLOAD = """n => {
  const wasm = window.hg;
  const chart = wasm.fixture(BigInt(n));
  const queries = Array.from({length:1000}, (_,i) => [i*59%1200,i*97%800]);
  const layout=[], hit1000=[];
  let ids, check=0;
  for(let k=0;k<22;k++){
    const a=performance.now();
    const frame=wasm.prepare(chart);
    const b=performance.now();
    let sum=0;
    for(const q of queries) sum+=wasm.pick(frame,q[0],q[1]);
    const d=performance.now();
    if(k){
      if(sum!==check) throw Error('Unstable Wasm hit results');
      layout.push(b-a);
      hit1000.push(d-b);
    }
    check=sum;
    if(k===21) ids=queries.map(q=>wasm.pick(frame,q[0],q[1]));
    wasm.release_frame(frame);
  }
  wasm.release_chart(chart);
  return {layout,hit1000,ids};
}"""
