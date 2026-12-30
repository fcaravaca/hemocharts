#!/usr/bin/env python3
"""matplotlib adapter for the static export benchmark."""
import argparse
import io
import sys
import time

import numpy as np
from matplotlib import __version__
from matplotlib.figure import Figure

WORKLOADS = [
    ("scatter_1k", "scatter", 1000),
    ("scatter_10k", "scatter", 10000),
    ("scatter_20k", "scatter", 20000),
    ("line_1k", "line", 1000),
    ("line_10k", "line", 10000),
    ("bars_100", "bars", 100),
    ("bars_1k", "bars", 1000),
]


def data_for(kind, n):
    i = np.arange(n, dtype=np.uint64)
    if kind == "scatter":
        x = 5000.0 + ((i * np.uint64(142857)) % np.uint64(100003)).astype(float)
        y = 5000.0 + ((i * i * np.uint64(71)) % np.uint64(100043)).astype(float)
    elif kind == "line":
        x = i.astype(float)
        y = 10.0 + ((i * np.uint64(7919)) % np.uint64(1000)).astype(float) * 0.08
    else:
        x = i.astype(float)
        y = 5.0 + ((i * np.uint64(2654435761)) % np.uint64(1000)).astype(float) * 0.09
    return x, y


def render(kind, x, y, fmt):
    t0 = time.perf_counter_ns()
    fig = Figure(figsize=(12, 8), dpi=100)
    ax = fig.add_subplot(111)
    if kind == "scatter":
        ax.scatter(x, y, s=18, linewidths=0, color="#b3001b")
    elif kind == "line":
        ax.plot(x, y, linewidth=1, color="#b3001b")
    else:
        ax.bar(x, y, width=0.8, color="#b3001b")
    buf = io.BytesIO()
    fig.savefig(buf, format=fmt)
    t1 = time.perf_counter_ns()
    data = buf.getvalue()
    if fmt == "svg":
        if b"<svg" not in data[:1024]:
            raise RuntimeError("matplotlib emitted invalid SVG")
    elif fmt == "pdf":
        if not data.startswith(b"%PDF"):
            raise RuntimeError("matplotlib emitted invalid PDF")
    else:
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise RuntimeError("matplotlib emitted invalid PNG")
    return t1 - t0, len(data)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--samples", type=int, required=True)
    args = parser.parse_args()
    print(f"META matplotlib {__version__}")
    for label, kind, n in WORKLOADS:
        x, y = data_for(kind, n)
        for fmt in ("svg", "pdf", "png"):
            render(kind, x, y, fmt)  # warm-up
            for _ in range(args.samples):
                ns, nbytes = render(kind, x, y, fmt)
                print(f"ROW {label} {fmt} {ns} {nbytes}")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
