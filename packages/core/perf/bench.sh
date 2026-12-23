#!/bin/sh
# hemocharts core perf benchmark.
#
# Builds a throwaway Blood package under $TMPDIR (default /tmp) from this
# checkout's core sources plus a generated benchmark entry, then reports:
#   - the native build time
#   - per size (1k / 10k / 100k scatter points): layout(Chart) time and
#     1000 hit_test queries over the resulting frame
#   - a deterministic checksum so dead-code elimination cannot erase the work
#
# The generated package is deleted on exit; set KEEP=1 to keep it.
# The core package is located relative to this script, so any cwd works.
#
# Usage: perf/bench.sh
#   BLOOD=/path/to/blood  override the compiler (default: blood on PATH)
#   KEEP=1               keep the generated package directory
#
# Needs: a POSIX shell, blood 0.0.19+, Clang, and GNU date for ns timing
# (else the build/run times fall back to whole seconds).

set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
core_dir=$(dirname "$script_dir")

if [ ! -f "$core_dir/package.blood" ] || [ ! -f "$core_dir/layout.blood" ]; then
    echo "error: $core_dir does not look like the hemocharts core package" >&2
    exit 1
fi

BLOOD=${BLOOD:-blood}
if ! command -v "$BLOOD" >/dev/null 2>&1; then
    echo "error: '$BLOOD' not found; put it on PATH or set BLOOD=/path/to/blood" >&2
    exit 1
fi

tmp_root=${TMPDIR:-/tmp}
pkg_dir=$(mktemp -d "$tmp_root/hemocharts-perf.XXXXXX")

cleanup() {
    if [ "${KEEP:-0}" = "1" ]; then
        echo "kept generated package: $pkg_dir"
    else
        rm -rf "$pkg_dir"
    fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# Copy the core sources. Tests are not needed by the benchmark entry.
for f in "$core_dir"/*.blood; do
    case "$f" in
        *_tests.blood|*integration_tests.blood) ;;
        *) cp "$f" "$pkg_dir/" ;;
    esac
done

cat > "$pkg_dir/package.blood" <<'EOF'
Package {
    name: "hemocharts_perf"
    version: "0.1.0"
}
EOF

cat > "$pkg_dir/main.blood" <<'EOF'
namespace perf

// Deterministic Park-Miller LCG. state * 48271 stays below 2^63, so the
// default checked arithmetic never overflows.
pub const LCG_MOD: u64 = 2_147_483_647
pub const LCG_MUL: u64 = 48_271

// Repetitions per size; the reported time is the fastest one.
pub const REPS: u64 = 3
pub const QUERIES: u64 = 1_000

pub struct Lcg {
    state: u64
}

pub fn Lcg.new(seed: u64) -> Lcg {
    let s = seed % (LCG_MOD - 1) + 1
    Lcg { state: s }
}

pub fn Lcg.next(mut g: Lcg) -> u64 {
    g.state = (g.state * LCG_MUL) % LCG_MOD
    g.state
}

// Uniform in [0, 1) from the high 24 bits of the state.
pub fn Lcg.next_unit(mut g: Lcg) -> f64 {
    let v = g.next() >> 7
    v.to_f64() / 16_777_216.0
}

pub fn make_scatter(n: u64, seed: u64) -> hemocharts.Chart {
    let pts: Vec<hemocharts.Point> = Vec.with_capacity<hemocharts.Point>(n)
    let g = Lcg.new(seed)
    for _ in 0..n {
        let x = g.next_unit() * 100.0
        let y = g.next_unit() * 100.0
        pts.push(hemocharts.Point { x: x, y: y })
    }
    let series: Vec<hemocharts.Series> = []
    series.push(hemocharts.Series { points: move pts, kind: .Scatter, name: "s" })
    hemocharts.Chart { series: move series }
}

// layout() already records one Hit per drawn primitive for scatter series;
// this covers the case where a frame comes back without hits.
pub fn ensure_hits(mut f: hemocharts.Frame) {
    if f.hits.is_empty() {
        for k in 0..f.prims.len() {
            f.hits.push(hemocharts.Hit { series: 0, point: k, prim: k })
        }
    }
}

// Quantize a coordinate so the checksum is exact and comparable across runs.
pub fn coord_key(v: f64) -> u64 {
    (v * 1024.0 + 0.5).to_u64()
}

pub fn prim_key(p: hemocharts.Prim) -> u64 {
    match p {
        .Line { x1, y1, x2, y2, .. } => coord_key(x1) + coord_key(y1) * 3 + coord_key(x2) * 5 + coord_key(y2) * 7
        .Rect { x, y, w, h, .. } => coord_key(x) + coord_key(y) * 3 + coord_key(w) * 5 + coord_key(h) * 7
        .Text { x, y, .. } => coord_key(x) + coord_key(y) * 3
        .Circle { cx, cy, r, .. } => coord_key(cx) + coord_key(cy) * 3 + coord_key(r) * 5
        .Sector { cx, cy, inner, outer, start, end, .. } => coord_key(cx) + coord_key(cy) * 3 + coord_key(inner) * 5 + coord_key(outer) * 7 + coord_key(start) * 11 + coord_key(end) * 13
        .Polygon { points, .. } => {
            let acc: u64 = 0
            for k in 0..points.len() {
                acc += coord_key(points[k].x) + coord_key(points[k].y) * 3
            }
            acc
        }
    }
}

pub fn frame_key(f: hemocharts.Frame) -> u64 {
    let acc: u64 = 0
    for k in 0..f.prims.len() {
        acc += prim_key(f.prims[k])
    }
    acc
}

pub struct HitStats {
    count: u64
    key: u64
}

pub fn run_hits(f: hemocharts.Frame, queries: u64, seed: u64) -> HitStats {
    let g = Lcg.new(seed)
    let count: u64 = 0
    let key: u64 = 0
    let w = f.width.to_f64()
    let h = f.height.to_f64()
    for _ in 0..queries {
        let x = g.next_unit() * w
        let y = g.next_unit() * h
        if hemocharts.hit_test(f, x, y, 2.0) is .Some(hit) {
            count += 1
            key += hit.prim + hit.point * 3 + hit.series * 7
        }
    }
    HitStats { count: count, key: key }
}

pub fn push_metric(mut out: str, label: str, value: u64) {
    out.push(label)
    std.text.push_u64(mut out, value)
}

pub fn bench(n: u64) needs { std.sys.Clock, std.sys.Stdio } {
    let layout_best: u64 = std.u64.MAX
    let hits_best: u64 = std.u64.MAX
    let hit_count: u64 = 0
    let prim_count: u64 = 0
    let checksum: u64 = 0
    for _ in 0..REPS {
        let c = make_scatter(n, 0x9e37_79b9 + n)
        let t0 = std.sys.Clock.now()
        let f = hemocharts.layout(c)
        let t1 = std.sys.Clock.now()
        ensure_hits(mut f)
        let h0 = std.sys.Clock.now()
        let stats = run_hits(f, QUERIES, 0x85eb_ca6b + n)
        let h1 = std.sys.Clock.now()
        if t1 - t0 < layout_best { layout_best = t1 - t0 }
        if h1 - h0 < hits_best { hits_best = h1 - h0 }
        hit_count += stats.count
        prim_count = f.prims.len()
        checksum += frame_key(f) + stats.key
    }
    let line = ""
    push_metric(mut line, "n=", n)
    push_metric(mut line, " layout_ns=", layout_best)
    push_metric(mut line, " hit1000_ns=", hits_best)
    push_metric(mut line, " prims=", prim_count)
    push_metric(mut line, " hits=", hit_count)
    push_metric(mut line, " checksum=", checksum)
    line.push("\n")
    std.sys.Stdio.write_out(line) catch { std.sys.IoError { .. } => () }
}

pub fn run() -> u8 needs { std.sys.Clock, std.sys.Stdio } {
    let head = "hemocharts perf: scatter 1k/10k/100k, layout + 1000 hit_test (best of 3)\n"
    std.sys.Stdio.write_out(head) catch { std.sys.IoError { .. } => () }
    bench(1_000)
    bench(10_000)
    bench(100_000)
    0
}

pub fn main() -> u8 {
    provide { std.sys.Clock.Live, std.sys.SystemStdio } {
        run()
    }
}
EOF

now_ns() {
    d=$(date +%s%N 2>/dev/null) || d=""
    case "$d" in
        ""|*N) printf '%s000000000\n' "$(date +%s)" ;;
        *) printf '%s\n' "$d" ;;
    esac
}

elapsed_ms() {
    printf '%s\n' $(( ($2 - $1) / 1000000 ))
}

cd "$pkg_dir"

build_start=$(now_ns)
"$BLOOD" build perf.main -o bench
build_end=$(now_ns)
echo "build_ms=$(elapsed_ms "$build_start" "$build_end")"

run_start=$(now_ns)
./bench
run_end=$(now_ns)
echo "run_ms=$(elapsed_ms "$run_start" "$run_end")"
