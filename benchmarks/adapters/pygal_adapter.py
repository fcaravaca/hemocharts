#!/usr/bin/env python3
"""pygal adapter for the static export benchmark (native SVG only)."""
import argparse
import sys
import time

import pygal
from pygal import __version__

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
    i = range(n)
    if kind == "scatter":
        return [(5000.0 + (i_ * 142857 % 100003),
                 5000.0 + (i_ * i_ * 71 % 100043)) for i_ in i]
    if kind == "line":
        return [(float(i_), 10.0 + ((i_ * 7919) % 1000) * 0.08) for i_ in i]
    return [(float(i_), 5.0 + ((i_ * 2654435761) % 1000) * 0.09) for i_ in i]


def render(kind, points):
    t0 = time.perf_counter_ns()
    common = dict(width=1200, height=800, show_legend=False, disable_xml_declaration=True)
    if kind == "scatter":
        chart = pygal.XY(show_x_labels=False, show_y_labels=True, **common)
        chart.add("s", points, stroke=False, show_dots=True, dots_size=2.0)
    elif kind == "line":
        chart = pygal.XY(show_x_labels=False, show_y_labels=True, **common)
        chart.add("s", points, stroke=True, show_dots=False)
    else:
        chart = pygal.Bar(show_x_labels=False, show_y_labels=True, **common)
        chart.add("s", [p[1] for p in points])
    data = chart.render(is_unicode=True).encode("utf-8")
    t1 = time.perf_counter_ns()
    if b"<svg" not in data[:1024]:
        raise RuntimeError("pygal emitted invalid SVG")
    return t1 - t0, len(data)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--samples", type=int, required=True)
    args = parser.parse_args()
    print(f"META pygal {__version__}")
    for label, kind, n in WORKLOADS:
        points = data_for(kind, n)
        render(kind, points)  # warm-up
        for _ in range(args.samples):
            ns, nbytes = render(kind, points)
            print(f"ROW {label} svg {ns} {nbytes}")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
