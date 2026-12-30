#!/usr/bin/env python3
"""
Independent numerical oracle for hemocharts (Blood core).
Compares examples/qa/dump.json against NumPy, SciPy, Decimal, math, and UTC datetime.
"""
from __future__ import annotations

import argparse
import datetime as dt
import decimal
import hashlib
import json
import math
import pathlib
import struct
import sys
import re
import zlib

import numpy as np
from scipy import stats


QA_DIR = pathlib.Path(__file__).parent
DUMP_PATH = QA_DIR / "dump.json"
GOLDENS_PATH = QA_DIR / "goldens.json"


def unproject_y(y_map: dict, py: float) -> float:
    lo, hi, start, end = y_map["lo"], y_map["hi"], y_map["start"], y_map["end"]
    t = (py - start) / (end - start)
    if y_map["kind"] == "log":
        return 10.0 ** (math.log10(lo) + t * (math.log10(hi) - math.log10(lo)))
    return lo + t * (hi - lo)


def project_axis(a: dict, v: float) -> float:
    lo, hi, start, end = a["lo"], a["hi"], a["start"], a["end"]
    if a["kind"] == "log":
        t = (math.log10(v) - math.log10(lo)) / (math.log10(hi) - math.log10(lo))
    else:
        t = (v - lo) / (hi - lo)
    return start + t * (end - start)


class Report:
    def __init__(self) -> None:
        self.passed = 0
        self.failed = 0
        self.findings: list[tuple[str, bool, str]] = []

    def check(self, name: str, ok: bool, detail: str) -> None:
        if ok:
            self.passed += 1
        else:
            self.failed += 1
        self.findings.append((name, ok, detail))


def verify_histogram(data: dict, rep: Report) -> None:
    samples = np.array(data["samples"], dtype=float)
    bins = data["bins"]
    ref_counts, ref_edges = np.histogram(samples, bins=bins)

    frame = data["frame"]
    ym = frame["y_map"]
    # Skip background rect (x == 0, w == frame.width) and legend swatches (w == 10, h == 10)
    bar_rects = [
        p for p in frame["prims"]
        if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 12.0 and p["h"] > 0.0
    ]
    bar_rects.sort(key=lambda r: r["x"])

    # Recover count for each bar from its top y via y_map
    # Note: zero-count bins may emit h == 0 or be omitted; map each bar to bin index via x_map
    xm = frame["x_map"]
    got_counts = np.zeros(bins, dtype=int)
    for r in bar_rects:
        cx = r["x"] + r["w"] * 0.5
        # x_map maps bin index 0..bins-1 (or data domain)
        idx = int(round((cx - xm["start"]) / (xm["end"] - xm["start"]) * (xm["hi"] - xm["lo"]) + xm["lo"]))
        val = round(unproject_y(ym, r["y"]))
        if 0 <= idx < bins:
            got_counts[idx] = val

    ok = np.array_equal(got_counts, ref_counts)
    rep.check(
        "1. Histogram vs numpy.histogram",
        ok,
        f"got={got_counts.tolist()} vs numpy={ref_counts.tolist()} (sum={got_counts.sum()}/{len(samples)})",
    )


def verify_scales(data: dict, rep: Report) -> None:
    # Linear project/unproject
    lin_vals = np.array(data["lin_vals"], dtype=float)
    lin_px = np.array(data["lin_px"], dtype=float)
    lin_rt = np.array(data["lin_rt"], dtype=float)
    ref_lin_px = 60.0 + (lin_vals - (-50.0)) / (100.0 - (-50.0)) * (580.0 - 60.0)
    err_lin = float(np.max(np.abs(lin_px - ref_lin_px)))
    err_lin_rt = float(np.max(np.abs(lin_rt - lin_vals)))
    rep.check(
        "2a. Linear scale project/unproject",
        err_lin < 1e-6 and err_lin_rt < 1e-6,
        f"max_px_err={err_lin:.2e}, max_roundtrip_err={err_lin_rt:.2e}",
    )

    # Log10 project/unproject
    log_vals = np.array(data["log_vals"], dtype=float)
    log_px = np.array(data["log_px"], dtype=float)
    log_rt = np.array(data["log_rt"], dtype=float)
    ref_log_px = 320.0 + (np.log10(log_vals) - 0.0) / (4.0 - 0.0) * (20.0 - 320.0)
    err_log = float(np.max(np.abs(log_px - ref_log_px)))
    err_log_rt = float(np.max(np.abs(log_rt - log_vals)))
    rep.check(
        "2b. Log10 scale project/unproject",
        err_log < 1e-6 and err_log_rt < 1e-6,
        f"max_px_err={err_log:.2e}, max_roundtrip_err={err_log_rt:.2e}",
    )

    # Dual-Y mapping
    df = data["dual_frame"]
    y1, y2 = df["y_map"], df["y2_map"]
    bars = [
        p for p in df["prims"]
        if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 12.0 and p["h"] > 0.0
    ]
    bars.sort(key=lambda r: r["x"])
    got_y2 = [round(unproject_y(y2, b["y"]), 2) for b in bars]
    ref_y2 = [1000.0, 2500.0, 4000.0, 5000.0]
    ok_dual = y1 is not None and y2 is not None and len(got_y2) == 4 and np.allclose(got_y2, ref_y2, atol=1e-2)
    rep.check(
        "2c. Dual-Y independent secondary scale",
        ok_dual,
        f"y1=[{y1['lo']},{y1['hi']}], y2=[{y2['lo']},{y2['hi']}], bars_y2={got_y2}",
    )


def verify_time(data: dict, rep: Report) -> None:
    ts = data["timestamps"]
    frame = data["frame"]
    xm = frame["x_map"]
    # Verify linear epoch projection & UTC leap day label presence
    ref_dates = [dt.datetime.fromtimestamp(t, tz=dt.timezone.utc).strftime("%Y-%m-%d") for t in ts]
    texts = [p["text"] for p in frame["prims"] if p["kind"] == "text"]
    has_leap = any("02-29" in s or "Feb 29" in s for s in texts)
    span_ok = xm is not None and xm["kind"] == "time" and xm["lo"] <= ts[0] and xm["hi"] >= ts[-1]
    rep.check(
        "3. UTC Time axis (leap day 2024-02-29)",
        span_ok and has_leap,
        f"x_map=[{xm['lo']:.0f}..{xm['hi']:.0f}], leap_day_tick={has_leap}, sample_ticks={texts[:6]}",
    )


def verify_pie(data: dict, rep: Report) -> None:
    vals = np.array(data["values"], dtype=float)
    ref_sweeps = 2.0 * math.pi * vals / vals.sum()
    for label, key, expect_inner in [("4a. Pie sectors (sum=2pi)", "pie_frame", False), ("4b. Doughnut sectors (inner>0)", "donut_frame", True)]:
        sectors = [p for p in data[key]["prims"] if p["kind"] == "sector"]
        got_sweeps = np.array([s["end"] - s["start"] for s in sectors], dtype=float)
        contiguous = all(abs(sectors[i]["end"] - sectors[i + 1]["start"]) < 1e-6 for i in range(len(sectors) - 1))
        inner_ok = all((s["inner"] > 0.0) == expect_inner for s in sectors)
        max_err = float(np.max(np.abs(got_sweeps - ref_sweeps))) if len(got_sweeps) == len(ref_sweeps) else 999.0
        total_err = abs(float(got_sweeps.sum()) - 2.0 * math.pi)
        rep.check(
            label,
            max_err < 1e-5 and total_err < 1e-5 and contiguous and inner_ok,
            f"n={len(sectors)}, max_angle_err={max_err:.2e}, sum_err={total_err:.2e}, contiguous={contiguous}",
        )


def verify_treemap(data: dict, rep: Report) -> None:
    vals = np.array(data["values"], dtype=float)
    ref_fracs = vals / vals.sum()
    frame = data["frame"]
    tiles = [
        p for p in frame["prims"]
        if p["kind"] == "rect" and not (p["x"] == 0.0 and p["w"] == frame["width"])
    ]
    areas = np.array([t["w"] * t["h"] for t in tiles], dtype=float)
    got_fracs = areas / areas.sum() if areas.sum() > 0 else np.zeros_like(areas)
    # Sort descending to compare proportions regardless of layout ordering
    max_err = float(np.max(np.abs(np.sort(got_fracs)[::-1] - np.sort(ref_fracs)[::-1]))) if len(got_fracs) == len(ref_fracs) else 999.0
    # Check pairwise non-overlap (allowing 1e-3 float tolerance)
    overlaps = 0
    for i in range(len(tiles)):
        a = tiles[i]
        for j in range(i + 1, len(tiles)):
            b = tiles[j]
            ox = min(a["x"] + a["w"], b["x"] + b["w"]) - max(a["x"], b["x"])
            oy = min(a["y"] + a["h"], b["y"] + b["h"]) - max(a["y"], b["y"])
            if ox > 0.5 and oy > 0.5:
                overlaps += 1
    rep.check(
        "5. Treemap proportional areas & non-overlap",
        max_err < 2e-2 and overlaps == 0 and len(tiles) == len(vals),
        f"tiles={len(tiles)}/{len(vals)}, max_area_frac_err={max_err:.4f}, overlaps={overlaps}",
    )


def verify_waterfall(data: dict, rep: Report) -> None:
    deltas = [decimal.Decimal(str(d)) for d in data["deltas"]]
    running = decimal.Decimal("0")
    ref_intervals: list[tuple[float, float]] = []
    for d in deltas:
        nxt = running + d
        ref_intervals.append((float(min(running, nxt)), float(max(running, nxt))))
        running = nxt
    ref_intervals.append((0.0, float(running)))  # final Net total bar

    frame = data["frame"]
    ym = frame["y_map"]
    bars = [
        p for p in frame["prims"]
        if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 12.0 and p["h"] > 0.0
    ]
    bars.sort(key=lambda r: r["x"])
    got_intervals = []
    for b in bars:
        v_top = unproject_y(ym, b["y"])
        v_bot = unproject_y(ym, b["y"] + b["h"])
        got_intervals.append((min(v_top, v_bot), max(v_top, v_bot)))

    max_err = max(
        max(abs(g[0] - r[0]), abs(g[1] - r[1]))
        for g, r in zip(got_intervals, ref_intervals)
    ) if len(got_intervals) == len(ref_intervals) else 999.0
    rep.check(
        "6. Waterfall exact running sum vs Decimal",
        max_err < 1e-2 and len(got_intervals) == len(ref_intervals),
        f"bars={len(got_intervals)}/{len(ref_intervals)}, net={float(running):.2f}, max_val_err={max_err:.4f}",
    )


def verify_boxplot(data: dict, rep: Report) -> None:
    frame = data["frame"]
    ym = frame["y_map"]
    iqr_rects = [
        p for p in frame["prims"]
        if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 12.0 and p["h"] > 0.0
    ]
    iqr_rects.sort(key=lambda r: r["x"])
    expected_iqrs = [(24.0, 55.0), (35.0, 68.0)]
    got_iqrs = [(unproject_y(ym, r["y"] + r["h"]), unproject_y(ym, r["y"])) for r in iqr_rects]
    max_err = max(
        max(abs(g[0] - e[0]), abs(g[1] - e[1]))
        for g, e in zip(got_iqrs, expected_iqrs)
    ) if len(got_iqrs) == 2 else 999.0

    outlier_circles = [p for p in frame["prims"] if p["kind"] == "circle"]
    got_outliers = sorted(round(unproject_y(ym, c["cy"]), 2) for c in outlier_circles)
    ref_outliers = [4.0, 91.0, 96.0]
    ok_out = len(got_outliers) == 3 and np.allclose(got_outliers, ref_outliers, atol=1e-2)
    rep.check(
        "7. Boxplot IQR & outlier y_map projection",
        max_err < 1e-2 and ok_out,
        f"iqr_err={max_err:.4f}, outliers={got_outliers} vs {ref_outliers}",
    )


def verify_violin(data: dict, rep: Report) -> None:
    samples = np.array(data["samples"], dtype=float)
    q1_ref, med_ref, q3_ref = np.percentile(samples, [25, 50, 75])
    kde = stats.gaussian_kde(samples, bw_method="silverman")

    frame = data["frame"]
    ym = frame["y_map"]
    polys = [p for p in frame["prims"] if p["kind"] == "polygon"]
    # Largest polygon is the KDE body; smaller polygon(s) are IQR bar
    polys.sort(key=lambda p: len(p["points"]), reverse=True)
    kde_poly = polys[0]
    pts = np.array(kde_poly["points"], dtype=float)
    cx = float(np.mean(pts[:, 0]))
    # Half-widths on the right side (x >= cx)
    right_pts = pts[pts[:, 0] >= cx]
    ys_data = np.array([unproject_y(ym, py) for py in right_pts[:, 1]])
    widths = right_pts[:, 0] - cx
    if widths.max() > 0:
        got_norm = widths / widths.max()
        ref_dens = kde(ys_data)
        ref_norm = ref_dens / ref_dens.max()
        corr = float(np.corrcoef(got_norm, ref_norm)[0, 1])
    else:
        corr = 0.0

    # Violin emits polygons on top of KDE body:
    # - KDE body (largest point count)
    # - IQR bar (4-point rect polygon) + median dot (octagonal/diamond polygon)
    # Also support Prim.Circle fallback if a renderer uses circles.
    circles = [p for p in frame["prims"] if p["kind"] == "circle"]
    if circles:
        med_got = unproject_y(ym, circles[0]["cy"])
    else:
        # Median marker polygon is the smallest-height polygon among overlays
        overlays = polys[1:]
        if overlays:
            med_poly = min(
                overlays,
                key=lambda p: max(pt[1] for pt in p["points"]) - min(pt[1] for pt in p["points"]),
            )
            med_py = float(np.mean([pt[1] for pt in med_poly["points"]]))
            med_got = unproject_y(ym, med_py)
        else:
            med_got = float("nan")
    med_err = abs(med_got - med_ref)
    rep.check(
        "8. Violin KDE vs scipy.stats.gaussian_kde & median",
        corr > 0.97 and med_err < 1.5,
        f"kde_pearson_r={corr:.4f}, median_got={med_got:.2f} vs numpy={med_ref:.2f} (err={med_err:.2f})",
    )


def verify_error_band(data: dict, rep: Report) -> None:
    pts = data["points"]  # [x, y, lo, hi]
    frame = data["frame"]
    ym = frame["y_map"]
    polys = [p for p in frame["prims"] if p["kind"] == "polygon"]
    n = len(pts)
    if not polys or len(polys[0]["points"]) != 2 * n:
        rep.check("9. Error band ribbon polygon projection", False, f"polys={len(polys)}")
        return
    poly_pts = polys[0]["points"]
    # First n vertices are upper (hi), next n reversed are lower (lo)
    got_hi = [unproject_y(ym, poly_pts[i][1]) for i in range(n)]
    got_lo = [unproject_y(ym, poly_pts[2 * n - 1 - i][1]) for i in range(n)]
    ref_hi = [p[3] for p in pts]
    ref_lo = [p[2] for p in pts]
    err_hi = float(np.max(np.abs(np.array(got_hi) - np.array(ref_hi))))
    err_lo = float(np.max(np.abs(np.array(got_lo) - np.array(ref_lo))))
    rep.check(
        "9. Error band continuous ribbon projection",
        err_hi < 1e-2 and err_lo < 1e-2,
        f"max_hi_err={err_hi:.4f}, max_lo_err={err_lo:.4f}",
    )


def verify_sankey_and_geo(sankey_data: dict, geo_data: list, rep: Report) -> None:
    # Sankey: 5 input links with 1 duplicate (0->2: 30+10=40) -> 4 aggregated ribbon polygons!
    polys = [p for p in sankey_data["frame"]["prims"] if p["kind"] == "polygon"]
    rects = [
        p for p in sankey_data["frame"]["prims"]
        if p["kind"] == "rect" and p["x"] > 1.0 and p["h"] > 0.0
    ]
    # Node "Mid" has total flow 100 (40+60 in, 65+35 out) -> should be tallest node
    heights = sorted([r["h"] for r in rects], reverse=True)
    rep.check(
        "10a. Sankey duplicate-link aggregation & node conservation",
        len(polys) == 4 and len(rects) == 5 and heights[0] > heights[1],
        f"aggregated_ribbons={len(polys)}/4, nodes={len(rects)}/5, top_heights={[round(h, 1) for h in heights[:3]]}",
    )

    # Geo: Equirectangular & spherical Mercator against exact formulas
    max_eq_err = 0.0
    max_mc_err = 0.0
    for c in geo_data:
        lon, lat = c["lon"], c["lat"]
        ref_eq = (lon, -lat)
        rad = math.radians(lat)
        ref_mc = (math.radians(lon), -math.log(math.tan(math.pi / 4.0 + rad / 2.0)))
        max_eq_err = max(max_eq_err, abs(c["eq"][0] - ref_eq[0]), abs(c["eq"][1] - ref_eq[1]))
        max_mc_err = max(max_mc_err, abs(c["merc"][0] - ref_mc[0]), abs(c["merc"][1] - ref_mc[1]))
    rep.check(
        "10b. Geo Equirectangular & Mercator projections",
        max_eq_err < 1e-9 and max_mc_err < 1e-9,
        f"max_eq_err={max_eq_err:.2e}, max_merc_err={max_mc_err:.2e}",
    )


def verify_sunburst(data: dict, rep: Report) -> None:
    sectors = [p for p in data["frame"]["prims"] if p["kind"] == "sector"]
    # 5 nodes: A (40), B (40) on ring 0; C (30), D (10) on ring 1; E (30) on ring 2.
    spans = [s["end"] - s["start"] for s in sectors]
    # Root spans A and B should be equal (~pi minus tiny gap); C/D should be ~3:1 (with radial gap); E ~ C.
    ok = (
        len(sectors) == 5
        and abs(spans[0] - spans[1]) < 1e-6
        and abs(spans[2] / spans[3] - 3.0) < 0.08
        and abs(spans[4] - spans[2]) < 0.02
        and sectors[2]["inner"] > sectors[0]["outer"]
        and sectors[4]["inner"] > sectors[2]["outer"]
    )
    rep.check(
        "11. Sunburst angular conservation & ring hierarchy",
        ok,
        f"sectors={len(sectors)}/5, root_ratio={spans[0]/spans[1]:.4f}, cd_ratio={spans[2]/spans[3]:.4f}",
    )


def verify_chord(data: dict, rep: Report) -> None:
    prims = data["frame"]["prims"]
    sectors = [p for p in prims if p["kind"] == "sector"]
    polys = [p for p in prims if p["kind"] == "polygon"]
    totals = np.array(data["totals"], dtype=float)
    spans = np.array([s["end"] - s["start"] for s in sectors], dtype=float)
    ratios = spans / spans.sum()
    expected = totals / totals.sum()
    err = float(np.max(np.abs(ratios - expected))) if len(spans) == len(expected) else 1.0
    rep.check(
        "12. Chord arc spans vs incident group totals",
        len(sectors) == 4 and len(polys) == data["link_count"] and err < 1e-6,
        f"groups={len(sectors)}/4, ribbons={len(polys)}/{data['link_count']}, max_prop_err={err:.2e}",
    )


def verify_parallel(data: dict, rep: Report) -> None:
    rows = np.array(data["rows"], dtype=float)
    lines = [p for p in data["frame"]["prims"] if p["kind"] == "line"]
    # Axis spines have width 1.4; data segments have width 2.0.
    spines = sorted([l for l in lines if abs(l["width"] - 1.4) < 1e-6], key=lambda l: l["x1"])
    segs = [l for l in lines if abs(l["width"] - 2.0) < 1e-6]
    top, bottom = spines[0]["y1"], spines[0]["y2"]
    mid = (top + bottom) * 0.5
    # Middle axis (column 1) is constant 50 -> every segment endpoint on axis 1 must be at `mid`.
    max_err = 0.0
    for r_idx, row in enumerate(rows):
        for col in range(rows.shape[1] - 1):
            seg = segs[r_idx * (rows.shape[1] - 1) + col]
            for end_idx, y_val in ((col, seg["y1"]), (col + 1, seg["y2"])):
                c_lo, c_hi = rows[:, end_idx].min(), rows[:, end_idx].max()
                t = 0.5 if c_hi == c_lo else (row[end_idx] - c_lo) / (c_hi - c_lo)
                expected_y = bottom - t * (bottom - top)
                max_err = max(max_err, abs(y_val - expected_y))
    rep.check(
        "13. Parallel coordinates per-axis min-max & constant midpoint",
        len(spines) == 3 and len(segs) == 6 and max_err < 1e-6,
        f"axes={len(spines)}/3, segs={len(segs)}/6, max_y_err={max_err:.2e}, mid={mid:.1f}",
    )


def verify_stacked_area(data: dict, rep: Report) -> None:
    vals = np.array(data["values"], dtype=float)  # shape (3, 4)
    # 14a: cumulative stacked_area markers match cumulative sums
    f = data["frame"]
    ym = f["y_map"]
    circles = [p for p in f["prims"] if p["kind"] == "circle"]
    cum = np.cumsum(vals, axis=0)
    got = np.array([unproject_y(ym, c["cy"]) for c in circles]).reshape(vals.shape)
    err_abs = float(np.max(np.abs(got - cum)))
    rep.check(
        "14a. Stacked area cumulative sums vs numpy.cumsum",
        err_abs < 1e-4,
        f"max_err={err_abs:.2e}",
    )

    # 14b: 100% stacked_area normalizes to 100% + hidden series re-normalizes
    f100 = data["frame_100"]
    ym100 = f100["y_map"]
    c100 = [p for p in f100["prims"] if p["kind"] == "circle"]
    expected_pct = np.cumsum(vals / vals.sum(axis=0, keepdims=True) * 100.0, axis=0)
    got_pct = np.array([unproject_y(ym100, c["cy"]) for c in c100]).reshape(vals.shape)
    err_100 = float(np.max(np.abs(got_pct - expected_pct)))

    fhid = data["frame_100_hidden0"]
    ymh = fhid["y_map"]
    chid = [p for p in fhid["prims"] if p["kind"] == "circle"]
    vis = vals[1:, :]
    exp_hid = np.cumsum(vis / vis.sum(axis=0, keepdims=True) * 100.0, axis=0)
    got_hid = np.array([unproject_y(ymh, c["cy"]) for c in chid]).reshape(vis.shape)
    err_hid = float(np.max(np.abs(got_hid - exp_hid)))
    rep.check(
        "14b. 100% stacked area normalization & hidden-series re-normalization",
        err_100 < 1e-4 and err_hid < 1e-4,
        f"max_err_100={err_100:.2e}, max_err_hidden={err_hid:.2e}",
    )


def verify_stacked_bar_100(data: dict, rep: Report) -> None:
    vals = np.array(data["values"], dtype=float)  # shape (3, 3)
    f = data["frame"]
    ym = f["y_map"]
    plot_h = ym["start"] - ym["end"]
    # Filter actual stacked bar rects (exclude background x==0, legend swatches w==10, and badge rects).
    bars = [
        p for p in f["prims"]
        if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 20.0 and p["h"] > 0.0 and p["fill"].count("#") == 1 and len(p["fill"]) == 7
    ]
    # Group bars by column x
    cols: dict[int, list[dict]] = {}
    for b in bars:
        cols.setdefault(round(b["x"]), []).append(b)
    col_keys = sorted(cols.keys())
    max_err = 0.0
    for c_idx, ck in enumerate(col_keys):
        segs = sorted(cols[ck], key=lambda r: -r["y"])  # bottom to top (largest y first)
        col_vals = vals[:, c_idx]
        pos_vals = col_vals[col_vals > 0]
        exp_fracs = pos_vals / pos_vals.sum()
        got_fracs = np.array([s["h"] / plot_h for s in segs])
        max_err = max(max_err, float(np.max(np.abs(got_fracs - exp_fracs))))

    # Hidden series 0 re-normalization
    fh = data["frame_hidden0"]
    ymh = fh["y_map"]
    plot_hh = ymh["start"] - ymh["end"]
    bars_h = [
        p for p in fh["prims"]
        if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 20.0 and p["h"] > 0.0 and len(p["fill"]) == 7
    ]
    cols_h: dict[int, list[dict]] = {}
    for b in bars_h:
        cols_h.setdefault(round(b["x"]), []).append(b)
    for c_idx, ck in enumerate(sorted(cols_h.keys())):
        segs = sorted(cols_h[ck], key=lambda r: -r["y"])
        col_vals = vals[1:, c_idx]
        pos_vals = col_vals[col_vals > 0]
        exp_fracs = pos_vals / pos_vals.sum()
        got_fracs = np.array([s["h"] / plot_hh for s in segs])
        max_err = max(max_err, float(np.max(np.abs(got_fracs - exp_fracs))))

    rep.check(
        "15. 100% stacked bar proportions & hidden-series re-normalization",
        len(col_keys) == 3 and max_err < 1e-4,
        f"cols={len(col_keys)}/3, max_frac_err={max_err:.2e}",
    )


def verify_error_bars(data: dict, rep: Report) -> None:
    intervals = data["intervals"]  # 2 series x 3 points x [lo, hi]
    f = data["frame"]
    ym = f["y_map"]
    all_hi = max(hi for ser in intervals for _, hi in ser)
    domain_ok = ym["hi"] >= all_hi
    colors = ("#ffe6a3", "#38bdf8")
    max_err = 0.0
    stem_count = 0
    for s_idx, color in enumerate(colors):
        stems = [
            p for p in f["prims"]
            if p["kind"] == "line" and p["stroke"] == color and abs(p["x1"] - p["x2"]) < 1e-6
        ]
        stems.sort(key=lambda l: l["x1"])
        stem_count += len(stems)
        for p_idx, (exp_lo, exp_hi) in enumerate(intervals[s_idx]):
            got_lo = unproject_y(ym, max(stems[p_idx]["y1"], stems[p_idx]["y2"]))
            got_hi = unproject_y(ym, min(stems[p_idx]["y1"], stems[p_idx]["y2"]))
            max_err = max(max_err, abs(got_lo - exp_lo), abs(got_hi - exp_hi))
    rep.check(
        "16. ErrorBar Y-domain expansion & exact unprojected [lo, hi] bounds",
        domain_ok and stem_count == 6 and max_err < 1e-4,
        f"y_hi={ym['hi']:.1f}>={all_hi:.1f}, stems={stem_count}/6, max_err={max_err:.2e}",
    )


def verify_heatmap(data: dict, rep: Report) -> None:
    rows = np.array(data["rows"], dtype=float)
    f = data["frame"]
    cells = [p for p in f["prims"] if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 1.0]
    texts = [p["text"] for p in f["prims"] if p["kind"] == "text"]
    # Verify margins reserved for row/column labels and all 3 row + 4 col + 12 value texts present.
    min_x = min(c["x"] for c in cells)
    max_bot = max(c["y"] + c["h"] for c in cells)
    has_labels = all(lbl in texts for lbl in ("Mon", "Tue", "Wed", "08", "12", "16", "20"))
    rep.check(
        "17. Heatmap cell count, label margins & in-cell annotations",
        len(cells) == rows.size and min_x > 25.0 and max_bot < f["height"] - 25.0 and has_labels and len(texts) == 19,
        f"cells={len(cells)}/{rows.size}, min_x={min_x:.1f}, max_bot={max_bot:.1f}, texts={len(texts)}/19",
    )


def decode_png(raw: bytes) -> tuple[int, int, int, int, bytes]:
    """Pure-stdlib PNG decoder: verifies signature, CRC32s, IHDR, pHYs DPI, and returns (w, h, dpi_x, bpp, pixels)."""
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("invalid PNG signature")
    pos = 8
    w = h = dpi_x = 0
    color_type = 6
    idat = bytearray()
    while pos < len(raw):
        length = struct.unpack(">I", raw[pos:pos + 4])[0]
        ctype = raw[pos + 4:pos + 8]
        cdata = raw[pos + 8:pos + 8 + length]
        crc = struct.unpack(">I", raw[pos + 8 + length:pos + 12 + length])[0]
        if (zlib.crc32(ctype + cdata) & 0xFFFFFFFF) != crc:
            raise ValueError(f"CRC mismatch in chunk {ctype!r}")
        if ctype == b"IHDR":
            w, h, bit_depth, color_type, _, _, _ = struct.unpack(">IIBBBBB", cdata)
            if bit_depth != 8 or color_type not in (2, 6):
                raise ValueError(f"unsupported PNG format depth={bit_depth} type={color_type}")
        elif ctype == b"pHYs":
            ppu_x, _, unit = struct.unpack(">IIB", cdata)
            if unit == 1:
                dpi_x = round(ppu_x * 0.0254)
        elif ctype == b"IDAT":
            idat.extend(cdata)
        elif ctype == b"IEND":
            break
        pos += 12 + length
    bpp = 4 if color_type == 6 else 3
    stride = w * bpp
    decomp = zlib.decompress(bytes(idat))
    out = bytearray(h * stride)
    for y in range(h):
        ftype = decomp[y * (stride + 1)]
        row_in = decomp[y * (stride + 1) + 1:(y + 1) * (stride + 1)]
        row_off = y * stride
        for x in range(stride):
            a = out[row_off + x - bpp] if x >= bpp else 0
            b = out[row_off - stride + x] if y > 0 else 0
            c = out[row_off - stride + x - bpp] if (y > 0 and x >= bpp) else 0
            v = row_in[x]
            if ftype == 1:
                v = (v + a) & 0xFF
            elif ftype == 2:
                v = (v + b) & 0xFF
            elif ftype == 3:
                v = (v + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                v = (v + pr) & 0xFF
            out[row_off + x] = v
    return w, h, dpi_x, bpp, bytes(out)


def verify_exports(probes: list, rep: Report, update_goldens: bool) -> None:
    png_files = [
        ("out_bars_error.png", 1280, 720, 192),
        ("out_stacked_bar_100_vault.png", 1280, 720, 192),
        ("out_sunburst.png", 840, 840, 192),
        ("out_heatmap_labels.png", 1280, 720, 192),
        ("out_stacked_area_100.png", 1280, 720, 192),
    ]
    pdf_files = [
        ("out_bars_error.pdf", [b"%PDF-", b"xref", b"%%EOF", b"Control", b"Score"]),
        ("out_sunburst.pdf", [b"%PDF-", b"xref", b"%%EOF", b"A", b"B"]),
    ]

    # 18a: PNG integrity, dimensions, pHYs DPI, and non-trivial raster content
    decoded: dict[str, tuple[int, int, int, bytes]] = {}
    png_ok = True
    details: list[str] = []
    for fname, exp_w, exp_h, exp_dpi in png_files:
        raw = (QA_DIR / fname).read_bytes()
        w, h, dpi, bpp, pixels = decode_png(raw)
        decoded[fname] = (w, h, bpp, pixels)
        non_bg = len(set(pixels[i:i + 3] for i in range(0, len(pixels), bpp * 100)))
        ok = (w == exp_w and h == exp_h and (exp_dpi == 0 or dpi == exp_dpi) and non_bg >= 3)
        png_ok = png_ok and ok
        details.append(f"{fname}:{w}x{h}@{dpi or 96}dpi({non_bg}c)")
    rep.check("18a. PNG decode, CRC32, dimensions & pHYs DPI", png_ok, ", ".join(details))

    # 18b: Pixel color sampling at hit_anchor coordinates
    matched = 0
    checked = 0
    for probe in probes:
        w, h, bpp, pixels = decoded[probe["file"]]
        scale_f = probe["scale"]
        for s in probe["samples"]:
            px = min(w - 1, max(0, int(round(s["x"] * scale_f))))
            py = min(h - 1, max(0, int(round(s["y"] * scale_f))))
            hx = s["fill"]
            exp_rgb = (int(hx[1:3], 16), int(hx[3:5], 16), int(hx[5:7], 16))
            # Allow centered in-mark text labels and pill badges (e.g. heatmap values, sunburst pills)
            # by checking a small neighborhood scaled by the PNG DPI scale factor.
            hit_color = False
            rad = int(round(12 * scale_f))
            for dy in (-rad, -rad // 2, 0, rad // 2, rad):
                for dx in (-rad, -rad // 2, 0, rad // 2, rad):
                    nx = min(w - 1, max(0, px + dx))
                    ny = min(h - 1, max(0, py + dy))
                    o2 = (ny * w + nx) * bpp
                    if max(abs(pixels[o2 + c] - exp_rgb[c]) for c in range(3)) <= 6:
                        hit_color = True
            checked += 1
            if hit_color:
                matched += 1
    rep.check(
        "18b. PNG pixel colors match hit_anchor fills",
        checked > 0 and matched == checked,
        f"matched={matched}/{checked} mark anchors",
    )

    # 18c: PDF structural & embedded-text validation (inflating FlateDecode streams)
    pdf_ok = True
    pdf_details: list[str] = []
    for fname, tokens in pdf_files:
        raw = (QA_DIR / fname).read_bytes()
        haystack = raw
        if b"/Filter /FlateDecode" in raw:
            m = re.search(rb"/Length\s+(\d+)\s+/Filter\s+/FlateDecode\s*>>\s*stream\n", raw)
            if not m:
                pdf_ok = False
                pdf_details.append(f"{fname}({len(raw)}B, missing=[FlateDecode stream])")
                continue
            slen = int(m.group(1))
            sdata = raw[m.end():m.end() + slen]
            haystack = raw + b"\n" + zlib.decompress(sdata)
        missing = [t.decode() for t in tokens if t not in haystack]
        if missing:
            pdf_ok = False
        pdf_details.append(f"{fname}({len(raw)}B, missing={missing})")
    rep.check("18c. PDF structure, xref & embedded labels", pdf_ok, ", ".join(pdf_details))

    # 18d: Deterministic SHA-256 golden hashes (0 binary files committed)
    all_files = [f for f, *_ in png_files] + [f for f, _ in pdf_files]
    actual = {f: hashlib.sha256((QA_DIR / f).read_bytes()).hexdigest() for f in all_files}
    if update_goldens:
        GOLDENS_PATH.write_text(json.dumps(actual, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        expected = actual
        rep.check("18d. Export SHA-256 goldens updated", True, f"wrote {len(actual)} hashes to {GOLDENS_PATH.name}")
    elif not GOLDENS_PATH.exists():
        expected = {}
        rep.check("18d. Export SHA-256 goldens", False, f"{GOLDENS_PATH.name} missing (run with --update-goldens)")
    else:
        expected = json.loads(GOLDENS_PATH.read_text(encoding="utf-8"))
        mismatched = [f for f in all_files if expected.get(f) != actual[f]]
        rep.check(
            "18d. Export deterministic SHA-256 goldens",
            not mismatched,
            f"matched={len(all_files) - len(mismatched)}/{len(all_files)}"
            + (f", changed={mismatched}" if mismatched else ""),
        )

    write_golden_gallery(png_files, pdf_files, decoded, actual, expected)


def write_golden_gallery(
    png_files: list[tuple[str, int, int, int]],
    pdf_files: list[tuple[str, list[bytes]]],
    decoded: dict[str, tuple[int, int, int, bytes]],
    actual: dict[str, str],
    expected: dict[str, str],
) -> None:
    """Write a gitignored local HTML gallery (examples/qa/out_goldens.html) for visual inspection."""
    cards: list[str] = []
    for fname, _, _, exp_dpi in png_files:
        w, h, _, _ = decoded[fname]
        sha = actual[fname]
        ok = expected.get(fname) == sha
        badge = '<span class="badge ok">MATCH</span>' if ok else '<span class="badge diff">DIFF</span>'
        dpi_lbl = f"{exp_dpi} DPI" if exp_dpi else "96 DPI"
        cards.append(
            f'<figure class="card">'
            f'<div class="meta"><strong>{fname}</strong> {badge}</div>'
            f'<div class="sub">{w}×{h}px · {dpi_lbl} · <code title="{sha}">{sha[:12]}</code></div>'
            f'<a href="{fname}" target="_blank"><img src="{fname}" alt="{fname}" /></a>'
            f"</figure>"
        )
    pdf_cards: list[str] = []
    for fname, _ in pdf_files:
        size = (QA_DIR / fname).stat().st_size
        sha = actual[fname]
        ok = expected.get(fname) == sha
        badge = '<span class="badge ok">MATCH</span>' if ok else '<span class="badge diff">DIFF</span>'
        pdf_cards.append(
            f'<figure class="card">'
            f'<div class="meta"><strong>{fname}</strong> {badge}</div>'
            f'<div class="sub">{size} B · <code title="{sha}">{sha[:12]}</code> · <a href="{fname}" target="_blank">Open PDF</a></div>'
            f'<iframe class="pdf-frame" src="{fname}" title="{fname}"></iframe>'
            f"</figure>"
        )
    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>hemocharts QA Goldens</title>
<style>
  body {{ margin: 0; padding: 24px; background: #0e1014; color: #e5e7eb; font: 14px/1.45 system-ui, sans-serif; }}
  h1 {{ margin: 0 0 6px; font-size: 20px; }}
  p.lead {{ margin: 0 0 20px; color: #9ca3af; }}
  .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 16px; }}
  figure.card {{ margin: 0; padding: 14px; background: #161922; border: 1px solid #262b38; border-radius: 8px; }}
  .meta {{ display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }}
  .sub {{ color: #9ca3af; font-size: 12px; margin-bottom: 10px; }}
  .card img {{ display: block; width: 100%; height: auto; border-radius: 4px; background: #000; }}
  .pdf-frame {{ display: block; width: 100%; height: 420px; border: 1px solid #262b38; border-radius: 4px; background: #111; }}
  .badge {{ font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 4px; }}
  .badge.ok {{ background: #14532d; color: #86efac; }}
  .badge.diff {{ background: #7f1d1d; color: #fca5a5; }}
  h2 {{ margin: 28px 0 12px; font-size: 15px; }}
  a {{ color: #93c5fd; }}
  code {{ font-family: ui-monospace, monospace; }}
</style>
</head>
<body>
  <h1>hemocharts QA Export Goldens</h1>
  <p class="lead">Generated locally by <code>examples/qa/verify_oracle.py</code> (gitignored). Compare visually before running <code>--update-goldens</code>.</p>
  <div class="grid">
    {"".join(cards)}
  </div>
  <h2>PDF Exports</h2>
  <div class="grid">
    {"".join(pdf_cards)}
  </div>
</body>
</html>
"""
    (QA_DIR / "out_goldens.html").write_text(html, encoding="utf-8")


def lerp_hex(c0: str, c1: str, t: float) -> str:
    tc = min(1.0, max(0.0, t))
    r0, g0, b0 = int(c0[1:3], 16), int(c0[3:5], 16), int(c0[5:7], 16)
    r1, g1, b1 = int(c1[1:3], 16), int(c1[3:5], 16), int(c1[5:7], 16)
    r = int(math.floor(r0 + (r1 - r0) * tc))
    g = int(math.floor(g0 + (g1 - g0) * tc))
    b = int(math.floor(b0 + (b1 - b0) * tc))
    return f"#{r:02x}{g:02x}{b:02x}"


def verify_hexbin(data: dict, rep: Report) -> None:
    f = data["frame"]
    hexes = [p for p in f["prims"] if p["kind"] == "polygon" and len(p["points"]) == 6]
    xm = f["x_map"]
    ym = f["y_map"]
    cols = int(data["cols"])
    pts_in = data["points"]

    # Independent pointy-top lattice binning in Python matching ex_hex_* geometry.
    left, right = xm["start"], xm["end"]
    bottom, top = ym["start"], ym["end"]
    plot_w, plot_h = right - left, bottom - top
    sqrt3 = math.sqrt(3.0)
    radius = min(plot_w / cols / sqrt3, plot_h * 0.5)
    hex_w = sqrt3 * radius
    row_step = 1.5 * radius
    rows = max(1, int(math.floor((plot_h - 2.0 * radius) / row_step)) + 1)
    origin_y = top + radius + (plot_h - ((rows - 1) * row_step + 2.0 * radius)) * 0.5

    def hex_cx(r: int, c: int) -> float:
        return left + (hex_w * 0.5 if r % 2 == 0 else hex_w) + c * hex_w

    counts: dict[tuple[int, int], int] = {}
    for x, y in pts_in:
        px = left + (x - xm["lo"]) / (xm["hi"] - xm["lo"]) * (right - left)
        py = bottom + (y - ym["lo"]) / (ym["hi"] - ym["lo"]) * (top - bottom)
        best = None
        best_d2 = float("inf")
        for rr in range(rows):
            for cc in range(cols):
                if rr % 2 == 1 and cc + 1 >= cols:
                    continue
                d2 = (px - hex_cx(rr, cc)) ** 2 + (py - (origin_y + rr * row_step)) ** 2
                if d2 < best_d2:
                    best_d2 = d2
                    best = (rr, cc)
        if best is not None:
            counts[best] = counts.get(best, 0) + 1

    total_binned = sum(counts.values())
    max_count = max(counts.values()) if counts else 0
    ramp = [lerp_hex(data["bg"], data["peak_color"], 0.20 + 0.80 * i / 4.0) for i in range(5)]
    exp_cells = []
    for (rr, cc), cnt in counts.items():
        lvl = min(4, int(math.floor((cnt / max_count) * 5.0)))
        exp_cells.append((hex_cx(rr, cc), origin_y + rr * row_step, ramp[lvl]))

    max_reg_err = 0.0
    max_side_err = 0.0
    max_center_err = 0.0
    colors_ok = len(hexes) == len(exp_cells) and total_binned == len(pts_in)
    centers: list[tuple[float, float]] = []
    for hx in hexes:
        pts = np.array(hx["points"], dtype=float)
        c = pts.mean(axis=0)
        dists = np.linalg.norm(pts - c, axis=1)
        sides = np.linalg.norm(np.roll(pts, -1, axis=0) - pts, axis=1)
        max_reg_err = max(max_reg_err, float(np.max(np.abs(dists - radius))))
        max_side_err = max(max_side_err, float(np.max(np.abs(sides - radius))))
        centers.append((float(c[0]), float(c[1])))
        # Match against expected occupied lattice cell and verify exact ramp color.
        if exp_cells:
            nearest = min(exp_cells, key=lambda ec: math.hypot(ec[0] - c[0], ec[1] - c[1]))
            max_center_err = max(max_center_err, math.hypot(nearest[0] - c[0], nearest[1] - c[1]))
            if hx["fill"].lower() != nearest[2].lower():
                colors_ok = False
    min_sep = min(
        (math.hypot(centers[i][0] - centers[j][0], centers[i][1] - centers[j][1])
         for i in range(len(centers)) for j in range(i + 1, len(centers))),
        default=float("inf"),
    )
    non_overlap = min_sep >= sqrt3 * radius - 1e-4
    rep.check(
        "19. Hexbin point conservation, 6-gon regularity & 5-step density colors",
        colors_ok and non_overlap and max_reg_err < 1e-9 and max_side_err < 1e-9 and max_center_err < 1e-9,
        f"hexes={len(hexes)}/{len(exp_cells)}, pts={total_binned}/{len(pts_in)}, reg_err={max_reg_err:.2e}, side_err={max_side_err:.2e}, colors_ok={colors_ok}",
    )


def verify_streamgraph(data: dict, rep: Report) -> None:
    vals = np.array(data["values"], dtype=float)  # shape (3, 4)
    steps = int(data["steps"])
    f = data["frame"]
    ym = f["y_map"]
    polys = [p for p in f["prims"] if p["kind"] == "polygon"]
    n_ser, n_slots = vals.shape
    m = (n_slots - 1) * steps + 1
    max_slot_err = 0.0
    max_cont_err = 0.0
    max_sym_err = 0.0
    geom_ok = len(polys) == n_ser and all(len(p["points"]) == 2 * m for p in polys)
    if geom_ok:
        totals = vals.sum(axis=0)
        exp_bot = np.zeros_like(vals)
        exp_top = np.zeros_like(vals)
        for k in range(n_slots):
            cur = -0.5 * totals[k]
            for j in range(n_ser):
                exp_bot[j, k] = cur
                cur += vals[j, k]
                exp_top[j, k] = cur
        all_top: list[np.ndarray] = []
        all_bot: list[np.ndarray] = []
        xm = f["x_map"]
        exp_xs = np.linspace(xm["start"], xm["end"], m)
        for j, poly in enumerate(polys):
            pts = np.array(poly["points"], dtype=float)
            top_xy = pts[:m]
            bot_xy = pts[m:][::-1]
            if not (
                np.all(np.isfinite(pts))
                and np.all(np.diff(top_xy[:, 0]) > 0)
                and np.all(np.abs(top_xy[:, 0] - exp_xs) < 1e-9)
                and np.all(np.abs(top_xy[:, 0] - bot_xy[:, 0]) < 1e-9)
            ):
                geom_ok = False
            top_v = np.array([unproject_y(ym, float(y)) for y in top_xy[:, 1]])
            bot_v = np.array([unproject_y(ym, float(y)) for y in bot_xy[:, 1]])
            # No ribbon inversion anywhere along the smoothed curve.
            if not np.all(top_v >= bot_v - 1e-9):
                geom_ok = False
            for k in range(n_slots):
                q = k * steps
                max_slot_err = max(max_slot_err, abs(top_v[q] - exp_top[j, k]), abs(bot_v[q] - exp_bot[j, k]))
            all_top.append(top_v)
            all_bot.append(bot_v)
        # Adjacent ribbons must meet continuously at every interpolated vertex, and outer envelope is symmetric around 0.
        for j in range(n_ser - 1):
            max_cont_err = max(max_cont_err, float(np.max(np.abs(all_bot[j + 1] - all_top[j]))))
        max_sym_err = float(np.max(np.abs(all_top[-1] + all_bot[0])))
    rep.check(
        "20. Streamgraph symmetric baseline, exact thicknesses & spline continuity",
        geom_ok and max_slot_err < 1e-9 and max_cont_err < 1e-9 and max_sym_err < 1e-9,
        f"ribbons={len(polys)}/{n_ser}, slot_err={max_slot_err:.2e}, cont_err={max_cont_err:.2e}, sym_err={max_sym_err:.2e}",
    )


def verify_radar(data: dict, rep: Report) -> None:
    vals = np.array(data["values"], dtype=float)  # shape (2, 5)
    maximum = float(data["maximum"])
    pad = float(data["pad"])
    f = data["frame"]
    cx0 = f["width"] * 0.5
    cy0 = f["height"] * 0.5
    radius = min(cx0, cy0) - pad
    circles = [p for p in f["prims"] if p["kind"] == "circle"]
    polys = [p for p in f["prims"] if p["kind"] == "polygon"]
    n_ser, n_spokes = vals.shape
    dims_ok = (
        len(circles) == n_ser * n_spokes
        and len(polys) == n_ser
        and all(len(p["points"]) == n_spokes for p in polys)
    )
    max_err = 0.0
    finite_ok = True
    if dims_ok:
        for j in range(n_ser):
            poly_pts = polys[j]["points"]
            for i in range(n_spokes):
                ang = 2.0 * math.pi * i / n_spokes
                ratio = np.clip(vals[j, i] / maximum, 0.0, 1.0)
                exp_x = cx0 + math.sin(ang) * radius * ratio
                exp_y = cy0 - math.cos(ang) * radius * ratio
                c = circles[j * n_spokes + i]
                coords = (c["cx"], c["cy"], poly_pts[i][0], poly_pts[i][1])
                if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in coords):
                    finite_ok = False
                    break
                max_err = max(max_err, abs(c["cx"] - exp_x), abs(c["cy"] - exp_y))
                max_err = max(max_err, abs(poly_pts[i][0] - exp_x), abs(poly_pts[i][1] - exp_y))
    rep.check(
        "21. Radar polar coordinates & polygon/marker agreement",
        dims_ok and finite_ok and max_err < 1e-9,
        f"markers={len(circles)}/{n_ser * n_spokes}, polys={len(polys)}/{n_ser}, finite={finite_ok}, max_err={max_err:.2e}",
    )


def verify_venn(data: dict, rep: Report) -> None:
    sizes = data["sizes"]
    p01, p02, p12 = data["pairs"]
    triple = data["triple"]
    f = data["frame"]
    disks = [p for p in f["prims"] if p["kind"] == "circle"]
    num_texts = [p for p in f["prims"] if p["kind"] == "text" and p["text"].isdigit()]
    # Expected value keyed by exact geometric membership bitmask (in_0, in_1, in_2).
    exp_by_region = {
        (True, False, False): int(round(sizes[0] - p01 - p02 + triple)),
        (False, True, False): int(round(sizes[1] - p01 - p12 + triple)),
        (False, False, True): int(round(sizes[2] - p02 - p12 + triple)),
        (True, True, False): int(round(p01 - triple)),
        (True, False, True): int(round(p02 - triple)),
        (False, True, True): int(round(p12 - triple)),
        (True, True, True): int(round(triple)),
    }
    ie_sum = sum(exp_by_region.values())
    ie_formula = int(round(sum(sizes) - (p01 + p02 + p12) + triple))

    region_ok = len(disks) == 3 and len(num_texts) == 7
    got_by_region: dict[tuple[bool, bool, bool], int] = {}
    if region_ok:
        r = disks[0]["r"]
        centers = [(d["cx"], d["cy"]) for d in disks]
        for t in num_texts:
            mask = tuple(math.hypot(t["x"] - cx, t["y"] - cy) < r for cx, cy in centers)
            if mask in got_by_region or mask not in exp_by_region:
                region_ok = False
                break
            got_by_region[mask] = int(t["text"])
        if got_by_region != exp_by_region:
            region_ok = False
    rep.check(
        "22. Venn 3-set inclusion-exclusion & per-region geometric binding",
        region_ok and ie_sum == ie_formula,
        f"matched_regions={sum(1 for k, v in exp_by_region.items() if got_by_region.get(k) == v)}/7, union={ie_sum}",
    )


def verify_ridgeline(data: dict, rep: Report) -> None:
    groups = [np.array(g, dtype=float) for g in data["groups"]]
    f = data["frame"]
    xm = f["x_map"]
    polys = [p for p in f["prims"] if p["kind"] == "polygon"]
    all_vals = np.concatenate(groups)
    span = xm["hi"] - xm["lo"]
    sd = float(np.std(all_vals, ddof=0))
    bw = max(1.06 * sd * (len(all_vals) ** -0.2), span * 0.035, 1e-9)

    baselines: list[float] = []
    peaks: list[float] = []
    min_corr = 1.0
    max_norm_err = 0.0
    curves_ok = len(polys) == len(groups)
    if curves_ok:
        for g, poly in zip(groups, polys):
            pts = poly["points"]
            if len(pts) < 5:
                curves_ok = False
                break
            base_y = pts[-1][1]
            baselines.append(base_y)
            top_pts = pts[:-2]
            xs = np.array([xm["lo"] + (px - xm["start"]) / (xm["end"] - xm["start"]) * span for px, _ in top_pts])
            got_h = np.array([base_y - py for _, py in top_pts], dtype=float)
            peak_h = float(np.max(got_h))
            peaks.append(peak_h)
            if not (np.all(np.isfinite(got_h)) and peak_h > 1.0 and np.min(got_h) >= -1e-9):
                curves_ok = False
                break
            ref = np.sum(np.exp(-0.5 * ((xs[:, None] - g[None, :]) / bw) ** 2), axis=1)
            ref_norm = ref / np.max(ref)
            got_norm = got_h / peak_h
            corr = float(np.corrcoef(got_norm, ref_norm)[0, 1])
            if not math.isfinite(corr):
                curves_ok = False
                break
            min_corr = min(min_corr, corr)
            max_norm_err = max(max_norm_err, float(np.max(np.abs(got_norm - ref_norm))))
    pitches = np.diff(baselines) if len(baselines) >= 2 else np.array([])
    pitch_err = float(np.max(np.abs(pitches - pitches[0]))) if len(pitches) > 1 else 0.0
    exp_amp = float(pitches[0]) * 1.35 if len(pitches) >= 1 else 0.0
    amp_err = max((abs(pk - exp_amp) for pk in peaks), default=float("inf")) if exp_amp > 0.0 else float("inf")
    rep.check(
        "23. Ridgeline pooled-bandwidth KDE, 1.35x pitch amplitude & baseline pitch",
        curves_ok and min_corr > 0.9999 and max_norm_err < 1e-6 and len(pitches) == len(groups) - 1 and bool(np.all(pitches > 0)) and pitch_err < 1e-9 and amp_err < 1e-6,
        f"ridges={len(polys)}/{len(groups)}, min_r={min_corr:.6f}, max_norm_err={max_norm_err:.2e}, amp_err={amp_err:.2e}, pitch_err={pitch_err:.2e}",
    )


def verify_candlestick(data: dict, rep: Report) -> None:
    ohlc = data["ohlc"]
    bull = data["bull"]
    bear = data["bear"]
    f = data["frame"]
    ym = f["y_map"]
    bodies = [p for p in f["prims"] if p["kind"] == "rect" and p["x"] > 1.0]
    wicks = [
        p for p in f["prims"]
        if p["kind"] == "line" and abs(p["x1"] - p["x2"]) < 1e-6 and p["stroke"] in (bull, bear)
    ]
    bodies.sort(key=lambda r: r["x"])
    wicks.sort(key=lambda l: l["x1"])
    max_err = 0.0
    max_cx_err = 0.0
    doji_ok = True
    colors_ok = len(bodies) == len(ohlc) and len(wicks) == len(ohlc)
    if colors_ok:
        for (o, h, l, c), body, wick in zip(ohlc, bodies, wicks):
            exp_col = bull if c >= o else bear
            if body["fill"] != exp_col or wick["stroke"] != exp_col:
                colors_ok = False
            body_cx = body["x"] + body["w"] * 0.5
            max_cx_err = max(max_cx_err, abs(wick["x1"] - body_cx))
            got_hi = unproject_y(ym, min(wick["y1"], wick["y2"]))
            got_lo = unproject_y(ym, max(wick["y1"], wick["y2"]))
            max_err = max(max_err, abs(got_hi - h), abs(got_lo - l))
            if abs(o - c) < 1e-9:
                # Doji candle: minimum visible 1.5px body anchored at open==close.
                got_open = unproject_y(ym, body["y"])
                if abs(body["h"] - 1.5) > 1e-6 or abs(got_open - o) > 1e-9:
                    doji_ok = False
            else:
                got_top = unproject_y(ym, body["y"])
                got_bot = unproject_y(ym, body["y"] + body["h"])
                max_err = max(max_err, abs(got_top - max(o, c)), abs(got_bot - min(o, c)))
    rep.check(
        "24. Candlestick OHLC projection, wick centering, Doji & bull/bear colors",
        colors_ok and doji_ok and max_err < 1e-9 and max_cx_err < 1e-6,
        f"candles={len(bodies)}/{len(ohlc)}, max_err={max_err:.2e}, wick_cx_err={max_cx_err:.2e}, doji_ok={doji_ok}",
    )


def verify_calendar(data: dict, rep: Report) -> None:
    vals = data["values"]
    sw = int(data["start_weekday"]) % 7
    f = data["frame"]
    cells = [p for p in f["prims"] if p["kind"] == "rect" and p["x"] > 1.0]
    xs = sorted(set(round(c["x"], 4) for c in cells))
    ys = sorted(set(round(c["y"], 4) for c in cells))
    pos_ok = len(cells) == len(vals) and len(ys) == 7
    colors_ok = True
    max_v = max(vals) if vals else 0.0
    lo_col, hi_col = data["lo_col"], data["hi_col"]
    if pos_ok:
        for i, (v, cell) in enumerate(zip(vals, cells)):
            slot = sw + i
            exp_row = slot % 7
            exp_col = slot // 7
            got_row = ys.index(round(cell["y"], 4))
            got_col = xs.index(round(cell["x"], 4))
            if got_row != exp_row or got_col != exp_col:
                pos_ok = False
            ratio = (v / max_v) if max_v > 0.0 else 0.0
            if ratio <= 0.0:
                exp_fill = lo_col
            elif ratio <= 0.25:
                exp_fill = lerp_hex(lo_col, hi_col, 0.25)
            elif ratio <= 0.50:
                exp_fill = lerp_hex(lo_col, hi_col, 0.50)
            elif ratio <= 0.75:
                exp_fill = lerp_hex(lo_col, hi_col, 0.75)
            else:
                exp_fill = hi_col
            if cell["fill"].lower() != exp_fill.lower():
                colors_ok = False
    rep.check(
        "25. Calendar matrix weekday/week indexing & exact 5-level intensity ramp",
        pos_ok and colors_ok,
        f"days={len(cells)}/{len(vals)}, cols={len(xs)}, rows={len(ys)}, colors_ok={colors_ok}",
    )


def verify_animation(data: dict, rep: Report) -> None:
    def bar_rects(frame: dict) -> list[dict]:
        return sorted(
            [p for p in frame["prims"] if p["kind"] == "rect" and p["x"] > 1.0 and p["w"] > 15.0],
            key=lambda r: r["x"],
        )

    a_bars = bar_rects(data["a"])
    b_bars = bar_rects(data["b"])
    r0_bars = bar_rects(data["reveal_0"])
    r1_bars = bar_rects(data["reveal_1"])
    i25_bars = bar_rects(data["interp_25"])
    i75_bars = bar_rects(data["interp_75"])

    counts_ok = all(len(bars) == 3 for bars in (a_bars, b_bars, r0_bars, r1_bars, i25_bars, i75_bars))
    rev0_err = rev1_err = i25_err = i75_err = float("inf")
    if counts_ok:
        # reveal(t=0) collapses bar heights to 0 while keeping x and w intact; reveal(t=1) matches original.
        rev0_err = max(
            max(abs(r["h"]), abs(r["x"] - a["x"]), abs(r["w"] - a["w"]))
            for r, a in zip(r0_bars, a_bars)
        )
        rev1_err = max(
            max(abs(r["x"] - a["x"]), abs(r["w"] - a["w"]), abs(r["y"] - a["y"]), abs(r["h"] - a["h"]))
            for r, a in zip(r1_bars, a_bars)
        )
        u25, u75 = 0.125, 0.875
        i25_err = max(
            max(
                abs(r["x"] - (a["x"] + (b["x"] - a["x"]) * u25)),
                abs(r["w"] - (a["w"] + (b["w"] - a["w"]) * u25)),
                abs(r["y"] - (a["y"] + (b["y"] - a["y"]) * u25)),
                abs(r["h"] - (a["h"] + (b["h"] - a["h"]) * u25)),
            )
            for a, b, r in zip(a_bars, b_bars, i25_bars)
        )
        i75_err = max(
            max(
                abs(r["x"] - (a["x"] + (b["x"] - a["x"]) * u75)),
                abs(r["w"] - (a["w"] + (b["w"] - a["w"]) * u75)),
                abs(r["y"] - (a["y"] + (b["y"] - a["y"]) * u75)),
                abs(r["h"] - (a["h"] + (b["h"] - a["h"]) * u75)),
            )
            for a, b, r in zip(a_bars, b_bars, i75_bars)
        )
    rep.check(
        "26. Animation reveal(0/1) & EaseInOut interpolation (all 6 frames x/w/y/h)",
        counts_ok and rev0_err < 1e-9 and rev1_err < 1e-9 and i25_err < 1e-9 and i75_err < 1e-9,
        f"counts_ok={counts_ok}, rev0={rev0_err:.2e}, rev1={rev1_err:.2e}, i25={i25_err:.2e}, i75={i75_err:.2e}",
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update-goldens", action="store_true", help="Regenerate examples/qa/goldens.json hashes")
    args = parser.parse_args()
    if not DUMP_PATH.exists():
        print(f"ERROR: {DUMP_PATH} not found. Run `blood run qa.main` first.", file=sys.stderr)
        return 2
    dump = json.loads(DUMP_PATH.read_text(encoding="utf-8"))
    rep = Report()
    verify_histogram(dump["histogram"], rep)
    verify_scales(dump["scales"], rep)
    verify_time(dump["time"], rep)
    verify_pie(dump["pie"], rep)
    verify_treemap(dump["treemap"], rep)
    verify_waterfall(dump["waterfall"], rep)
    verify_boxplot(dump["boxplot"], rep)
    verify_violin(dump["violin"], rep)
    verify_error_band(dump["error_band"], rep)
    verify_sankey_and_geo(dump["sankey"], dump["geo"], rep)
    verify_sunburst(dump["sunburst"], rep)
    verify_chord(dump["chord"], rep)
    verify_parallel(dump["parallel"], rep)
    verify_stacked_area(dump["stacked_area"], rep)
    verify_stacked_bar_100(dump["stacked_bar_100"], rep)
    verify_error_bars(dump["error_bars"], rep)
    verify_heatmap(dump["heatmap"], rep)
    verify_exports(dump["export_probes"], rep, args.update_goldens)
    verify_hexbin(dump["hexbin"], rep)
    verify_streamgraph(dump["streamgraph"], rep)
    verify_radar(dump["radar"], rep)
    verify_venn(dump["venn"], rep)
    verify_ridgeline(dump["ridgeline"], rep)
    verify_candlestick(dump["candlestick"], rep)
    verify_calendar(dump["calendar"], rep)
    verify_animation(dump["animation"], rep)

    print("=== hemocharts Python Numerical Oracle ===")
    for name, ok, detail in rep.findings:
        tag = "PASS" if ok else "FAIL"
        print(f"[{tag}] {name}: {detail}")
    print(f"Summary: {rep.passed}/{rep.passed + rep.failed} checks passed")
    return 0 if rep.failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
