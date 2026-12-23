"""Measure index overhead and benefit on the same deterministic scatter dataset."""
import os
import shutil
import statistics
import subprocess
import tempfile
from pathlib import Path

CORE = Path(__file__).resolve().parents[1]
DRIVER = """
namespace hemogram

priv fn measure(size: u64, indexed: bool) needs { std.sys.Stdio } fails { std.sys.IoError } {
    let pts: Vec<Point> = []
    for i in 0..size {
        pts.push(Point { x: (i * 142857 % 100003).to_f64(), y: (i*i * 71 % 100043).to_f64() })
    }
    let chart = Chart { index_hits: indexed, legend: false, options: Options { width: 1200, height: 800 },
        series: [Series { kind: .Scatter, points: move pts }] }
    let start = std.perf.now_ns()
    let f = layout(chart)
    let built = std.perf.now_ns()
    let checksum: u64 = 0
    for i in 0..1000 {
        let x = (i * 59 % 1200).to_f64()
        let y = (i * 97 % 800).to_f64()
        if hit_test(f,x,y,1.0) is .Some(h) { checksum += h.point+1 }
    }
    let end = std.perf.now_ns()
    std.sys.Stdio.write_out("$size $indexed ${built-start} ${end-built} $checksum\\n")?
}

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    for size in [1000u64, 10000u64, 100000u64] {
        for i in 0..8 {
            measure(size, i % 2 == 0)?
            measure(size, i % 2 != 0)?
        }
    }
}
"""


def compare():
    with tempfile.TemporaryDirectory(prefix="hemogram-index-") as directory:
        for path in CORE.glob("*.blood"):
            if path.is_file() and not path.name.endswith("_tests.blood"):
                shutil.copyfile(path, Path(directory, path.name))
        Path(directory, "main.blood").write_text(DRIVER)
        subprocess.run([os.environ.get("BLOOD", "blood"), "build", "hemogram.main",
                        "-o", "measure"], cwd=directory, check=True)
        output = subprocess.check_output(["./measure"], cwd=directory, text=True)
    samples = {}
    checksums = {}
    for line in output.splitlines():
        count, mode, build, query, checksum = line.split()
        if checksums.setdefault(count, checksum) != checksum:
            raise RuntimeError(f"Different selection checksums for {count} points")
        samples.setdefault((int(count), mode), []).append((int(build), int(query)))
    print("points indexed layout_ms hit1000_ms checksum")
    for (count, mode), runs in sorted(samples.items()):
        if len(runs) != 8:
            raise RuntimeError("Incomplete measurements")
        build, query = (statistics.median(c) / 1e6 for c in zip(*runs[1:]))
        print(count, mode, f"{build:.4f}", f"{query:.4f}", checksums[str(count)])


if __name__ == "__main__":
    compare()
