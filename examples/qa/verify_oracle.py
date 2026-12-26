#!/usr/bin/env python3
"""
Independent numerical oracle for hemocharts (Blood core).
Compares examples/qa/dump.json against NumPy, SciPy, Decimal, math, and UTC datetime.
"""
from __future__ import annotations

import datetime as dt
import decimal
import json
import math
import pathlib
import sys

import numpy as np
from scipy import stats


DUMP_PATH = pathlib.Path(__file__).with_name("dump.json")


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


def main() -> int:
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

    print("=== hemocharts Python Numerical Oracle ===")
    for name, ok, detail in rep.findings:
        tag = "PASS" if ok else "FAIL"
        print(f"[{tag}] {name}: {detail}")
    print(f"Summary: {rep.passed}/{rep.passed + rep.failed} checks passed")
    return 0 if rep.failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
