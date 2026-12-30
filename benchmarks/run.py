#!/usr/bin/env python3
"""Cross-library static export benchmark (SVG / PDF / PNG).

Compares hemocharts (native Blood) with static-export charting libraries in
other languages. JavaScript browser renderers are intentionally excluded: they
solve a different problem (interactive Canvas 2D painting) and are not
comparable end-to-end.

Protocol: each adapter prints whitespace-separated lines:
  META <name> <version>
  ROW <workload> <format> <total_ns> <bytes> [<layout_ns> <encode_ns>]
Warm-up is handled inside each adapter; only measured samples are printed.

Usage:
  python3 -B benchmarks/run.py --only hemocharts,matplotlib,pygal
  python3 -B benchmarks/run.py --samples 5 \
      --out-json benchmarks/results/v0.7.2.json \
      --out-md benchmarks/RESULTS.md
"""

import argparse
import datetime
import re
import json
import os
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ADAPTERS = Path(__file__).resolve().parent / "adapters"
TOOLCHAIN = re.search(r'toolchain:\s*"([^"]+)"', (ROOT / "workspace.blood").read_text(encoding="utf-8")).group(1)

WORKLOADS = [
    ("scatter_1k", 0, 1000),
    ("scatter_10k", 0, 10000),
    ("scatter_20k", 0, 20000),
    ("line_1k", 1, 1000),
    ("line_10k", 1, 10000),
    ("bars_100", 2, 100),
    ("bars_1k", 2, 1000),
]
FORMATS = ("svg", "pdf", "png")
ADAPTER_ORDER = ["hemocharts", "matplotlib", "pygal", "ggplot2", "plotters", "gonum"]


def run_cmd(cmd, **kwargs):
    return subprocess.run(cmd, text=True, capture_output=True, check=False, **kwargs)


def parse_protocol(output):
    meta = {}
    rows = {}
    for line in output.splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "META" and len(parts) >= 3:
            meta["name"] = parts[1]
            meta["version"] = " ".join(parts[2:])
        elif parts[0] == "ROW" and len(parts) >= 5:
            workload, fmt = parts[1], parts[2]
            total_ns = int(parts[3])
            nbytes = int(parts[4])
            layout_ns = int(parts[5]) if len(parts) > 5 and parts[5] != "-" else None
            encode_ns = int(parts[6]) if len(parts) > 6 and parts[6] != "-" else None
            rows.setdefault((workload, fmt), []).append({
                "total_ns": total_ns,
                "bytes": nbytes,
                "layout_ns": layout_ns,
                "encode_ns": encode_ns,
            })
    return meta, rows


def run_hemocharts(samples):
    with tempfile.TemporaryDirectory(prefix="hemocharts-adapter-") as directory:
        tmp = Path(directory)
        for src, dest in (("core", "core"), ("export", "export")):
            target = tmp / "packages" / dest
            target.mkdir(parents=True)
            for path in (ROOT / "packages" / src).glob("*.blood"):
                if path.is_file() and not path.name.endswith("_tests.blood"):
                    shutil.copyfile(path, target / path.name)
        (tmp / "packages" / "bench").mkdir(parents=True)
        (tmp / "workspace.blood").write_text(
            f'Workspace {{ members: ["packages/*"], toolchain: "{TOOLCHAIN}" }}\n', encoding="utf-8")
        (tmp / "packages" / "bench" / "package.blood").write_text(
            'Package {\n'
            '    name: "bench"\n'
            '    version: "0.1.0"\n'
            '    deps: [\n'
            '        Dep { name: "hemocharts", source: .Workspace }\n'
            '        Dep { name: "hemocharts.export", source: .Workspace }\n'
            '    ]\n'
            '}\n', encoding="utf-8")
        driver = (ADAPTERS / "hemocharts_driver.blood").read_text(encoding="utf-8")
        driver = driver.replace("__SAMPLES__", str(samples))
        (tmp / "packages" / "bench" / "main.blood").write_text(driver, encoding="utf-8")
        blood = os.environ.get("BLOOD", "blood")
        build = run_cmd([blood, "build", "bench.main", "-o", "measure"], cwd=tmp)
        if build.returncode != 0:
            raise RuntimeError(f"hemocharts build failed:\n{build.stdout}\n{build.stderr}")
        run = run_cmd(["./measure"], cwd=tmp)
        if run.returncode != 0:
            raise RuntimeError(f"hemocharts run failed:\n{run.stdout}\n{run.stderr}")
    version = run_cmd([blood, "--version"]).stdout.strip() or "unknown"
    meta, rows = parse_protocol(run.stdout)
    meta.setdefault("name", "hemocharts")
    meta["version"] = f"native Blood ({version})"
    return meta, rows


def _require_tool(name):
    if shutil.which(name) is None:
        raise RuntimeError(f"required tool '{name}' is not installed")


def run_python_adapter(script, samples):
    cmd = [sys.executable, "-B", str(ADAPTERS / script), "--samples", str(samples)]
    result = run_cmd(cmd)
    if result.returncode != 0:
        raise RuntimeError(f"{script} failed:\n{result.stdout}\n{result.stderr}")
    return parse_protocol(result.stdout)


def run_ggplot2(samples):
    _require_tool("Rscript")
    result = run_cmd(["Rscript", "--vanilla", str(ADAPTERS / "ggplot2_adapter.R"), str(samples)])
    if result.returncode != 0:
        raise RuntimeError(f"ggplot2 adapter failed:\n{result.stdout}\n{result.stderr}")
    return parse_protocol(result.stdout)


def run_plotters(samples):
    _require_tool("cargo")
    with tempfile.TemporaryDirectory(prefix="hemocharts-plotters-") as directory:
        tmp = Path(directory)
        shutil.copytree(ADAPTERS / "plotters", tmp / "crate")
        build = run_cmd(["cargo", "build", "--release"], cwd=tmp / "crate")
        if build.returncode != 0:
            raise RuntimeError(f"plotters build failed:\n{build.stdout}\n{build.stderr}")
        binary = tmp / "crate" / "target" / "release" / "bench_plotters"
        result = run_cmd([str(binary), str(samples)])
        if result.returncode != 0:
            raise RuntimeError(f"plotters adapter failed:\n{result.stdout}\n{result.stderr}")
    return parse_protocol(result.stdout)


def run_gonum(samples):
    _require_tool("go")
    with tempfile.TemporaryDirectory(prefix="hemocharts-gonum-") as directory:
        tmp = Path(directory)
        shutil.copytree(ADAPTERS / "gonum", tmp / "adapter")
        binary = tmp / "bench_gonum"
        tidy = run_cmd(["go", "mod", "tidy"], cwd=tmp / "adapter")
        if tidy.returncode != 0:
            raise RuntimeError(f"gonum/plot module resolve failed:\n{tidy.stdout}\n{tidy.stderr}")
        build = run_cmd(["go", "build", "-o", str(binary), "."], cwd=tmp / "adapter")
        if build.returncode != 0:
            raise RuntimeError(f"gonum/plot build failed:\n{build.stdout}\n{build.stderr}")
        result = run_cmd([str(binary), str(samples)])
        if result.returncode != 0:
            raise RuntimeError(f"gonum/plot adapter failed:\n{result.stdout}\n{result.stderr}")
    return parse_protocol(result.stdout)


def collect(selected, samples):
    meta = {}
    results = {}
    runners = {
        "hemocharts": run_hemocharts,
        "matplotlib": lambda n: run_python_adapter("matplotlib_adapter.py", n),
        "pygal": lambda n: run_python_adapter("pygal_adapter.py", n),
        "ggplot2": run_ggplot2,
        "plotters": run_plotters,
        "gonum": run_gonum,
    }
    for name in ADAPTER_ORDER:
        if name not in selected:
            continue
        print(f"[benchmarks] running {name} ...", file=sys.stderr, flush=True)
        m, rows = runners[name](samples)
        meta[name] = m
        out = {}
        for (workload, fmt), samples_rows in rows.items():
            total = [r["total_ns"] / 1e6 for r in samples_rows]
            if len(total) != samples:
                raise RuntimeError(
                    f"{name} {workload}/{fmt}: expected {samples} samples, got {len(total)}")
            if any(r["bytes"] <= 0 for r in samples_rows):
                raise RuntimeError(f"{name} {workload}/{fmt}: empty output")
            entry = {
                "median_ms": statistics.median(total),
                "p95_ms": sorted(total)[min(len(total) - 1, int(0.95 * (len(total) - 1) + 0.5))],
                "bytes": int(statistics.median([r["bytes"] for r in samples_rows])),
            }
            layouts = [r["layout_ns"] for r in samples_rows if r["layout_ns"] is not None]
            encodes = [r["encode_ns"] for r in samples_rows if r["encode_ns"] is not None]
            if layouts and encodes:
                entry["layout_ms"] = statistics.median(layouts) / 1e6
                entry["encode_ms"] = statistics.median(encodes) / 1e6
            out.setdefault(workload, {})[fmt] = entry
        results[name] = out
    return meta, results


def git_info():
    def sh(args):
        r = run_cmd(args)
        return r.stdout.strip() if r.returncode == 0 else ""
    return {
        "commit": sh(["git", "rev-parse", "HEAD"]),
        "describe": sh(["git", "describe", "--tags", "--always", "--dirty"]),
    }


def environment(meta):
    def sh(args):
        r = run_cmd(args)
        return r.stdout.strip() if r.returncode == 0 else "unavailable"
    lscpu = sh(["lscpu"])
    cpu = "unavailable"
    if "Model name:" in lscpu:
        cpu = lscpu.split("Model name:", 1)[1].strip().splitlines()[0].strip()
    return {
        "os": f"{platform.system()} {platform.release()}",
        "machine": platform.machine(),
        "cpu_model": cpu,
        "cpu_cores": os.cpu_count(),
        "python": platform.python_version(),
        "generated_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "versions": {name: m.get("version", "unknown") for name, m in meta.items()},
        **git_info(),
    }


def fnum(v):
    return f"{v:.2f}"


def format_markdown(payload):
    env = payload["environment"]
    results = payload["results"]
    names = [n for n in ADAPTER_ORDER if n in results]
    labels = {
        "hemocharts": "hemocharts (native)",
        "matplotlib": "matplotlib",
        "pygal": "pygal",
        "ggplot2": "ggplot2",
        "plotters": "plotters",
        "gonum": "gonum/plot",
    }
    lines = []
    lines.append(f"# Static export benchmark — {payload['version']}")
    lines.append("")
    lines.append(
        f"Generated {env['generated_at']} · commit `{env['commit'][:12]}` · "
        f"{env['cpu_model']} ({env['cpu_cores']} cores) · {env['os']} · "
        f"median of {payload['samples']} samples after warm-up."
    )
    lines.append("")
    lines.append("## Versions")
    lines.append("")
    lines.append("| Engine | Version |")
    lines.append("|---|---|")
    for n in names:
        lines.append(f"| {labels[n]} | {env['versions'].get(n, 'unknown')} |")
    lines.append("")
    lines.append("## Timing — median ms (× vs matplotlib in the same run)")
    lines.append("")
    for fmt in FORMATS:
        lines.append(f"### {fmt.upper()}")
        lines.append("")
        header = "| Workload | " + " | ".join(labels[n] for n in names) + " |"
        sep = "|---|" + "|".join("---:" for _ in names) + "|"
        lines.append(header)
        lines.append(sep)
        for workload, _, _ in WORKLOADS:
            cells = []
            mpl_ms = results.get("matplotlib", {}).get(workload, {}).get(fmt, {}).get("median_ms")
            for n in names:
                entry = results[n].get(workload, {}).get(fmt)
                if entry is None:
                    cells.append("—")
                    continue
                ms = entry["median_ms"]
                if n != "matplotlib" and mpl_ms:
                    cells.append(f"{fnum(ms)} ({mpl_ms / ms:.1f}×)")
                else:
                    cells.append(fnum(ms))
            lines.append(f"| {workload} | " + " | ".join(cells) + " |")
        lines.append("")
    lines.append("## Output size — KB")
    lines.append("")
    lines.append("| Workload | Format | " + " | ".join(labels[n] for n in names) + " |")
    lines.append("|---|---|" + "|".join("---:" for _ in names) + "|")
    for workload, _, _ in WORKLOADS:
        for fmt in FORMATS:
            cells = []
            present = False
            for n in names:
                entry = results[n].get(workload, {}).get(fmt)
                if entry is None:
                    cells.append("—")
                else:
                    present = True
                    cells.append(f"{entry['bytes'] / 1024:.1f}")
            if present:
                lines.append(f"| {workload} | {fmt} | " + " | ".join(cells) + " |")
    lines.append("")
    lines.append("> Methodology: same deterministic workloads, 1200×800 canvas at 100 dpi, "
                 "axes/ticks/labels enabled, grid off, title/legend off, line charts without markers. "
                 "Each sample builds a fresh chart/figure and exports it to bytes (in-memory for "
                 "most adapters, temp file for R devices); timings include chart construction, "
                 "layout and encoding on the same machine. Plotters has no native PDF backend; "
                 "pygal emits SVG natively (PDF/PNG require external converters such as cairosvg). "
                 "Different libraries produce visually different charts and file sizes; compare "
                 "timings and sizes separately.")
    return "\n".join(lines) + "\n"



def summary_rows(results):
    rows = []
    for engine in ADAPTER_ORDER:
        if engine not in results:
            continue
        for workload, _, _ in WORKLOADS:
            for fmt in FORMATS:
                entry = results[engine].get(workload, {}).get(fmt)
                if entry is None:
                    continue
                row = {
                    "engine": engine,
                    "workload": workload,
                    "format": fmt,
                    "median_ms": round(entry["median_ms"], 3),
                    "p95_ms": round(entry["p95_ms"], 3),
                    "bytes": entry["bytes"],
                }
                if "layout_ms" in entry:
                    row["layout_ms"] = round(entry["layout_ms"], 3)
                    row["encode_ms"] = round(entry["encode_ms"], 3)
                rows.append(row)
    return rows


def format_json(payload):
    head = {k: payload[k] for k in ("version", "samples", "environment", "workloads")}
    lines = json.dumps(head, indent=2).splitlines()
    rows = summary_rows(payload["results"])
    row_lines = []
    for i, row in enumerate(rows):
        comma = "," if i + 1 < len(rows) else ""
        row_lines.append("    " + json.dumps(row, separators=(", ", ": ")) + comma)
    return "\n".join(lines[:-1]) + ',\n  "results": [\n' + "\n".join(row_lines) + "\n  ]\n}\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", type=int, default=5)
    parser.add_argument("--only", default=",".join(ADAPTER_ORDER))
    parser.add_argument("--version", default=None)
    parser.add_argument("--out-json")
    parser.add_argument("--out-md")
    parser.add_argument("--allow-missing", action="store_true")
    args = parser.parse_args()
    if args.samples < 1:
        raise SystemExit("--samples must be >= 1")
    selected = [x.strip() for x in args.only.split(",") if x.strip()]
    unknown = [x for x in selected if x not in ADAPTER_ORDER]
    if unknown:
        raise SystemExit(f"unknown adapters: {', '.join(unknown)}")
    meta = {}
    results = {}
    for name in selected:
        try:
            m, rows = collect([name], args.samples)
            meta.update(m)
            results.update(rows)
        except RuntimeError as exc:
            if args.allow_missing:
                print(f"[benchmarks] skipping {name}: {exc}", file=sys.stderr)
                continue
            raise SystemExit(f"[benchmarks] {name}: {exc}")
    if not results:
        raise SystemExit("[benchmarks] no results collected")
    version = args.version or git_info()["describe"] or "dev"
    payload = {
        "version": version,
        "samples": args.samples,
        "environment": environment(meta),
        "workloads": [
            {"label": label, "kind": ["scatter", "line", "bars"][kind], "points": n}
            for label, kind, n in WORKLOADS
        ],
        "results": results,
    }
    md = format_markdown(payload)
    print(md)
    if args.out_json:
        path = Path(args.out_json)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(format_json(payload), encoding="utf-8")
    if args.out_md:
        path = Path(args.out_md)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(md, encoding="utf-8")


if __name__ == "__main__":
    main()
