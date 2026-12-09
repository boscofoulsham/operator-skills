#!/usr/bin/env python3
"""Compute week-on-week statistics for a CSV of weekly metrics.

Usage: python3 metrics.py PATH [--pct-threshold 20] [--z-threshold 2] [--window 8]

The first column is a week or date label. Every other column is a metric.
Output is JSON on stdout. Nothing is written anywhere else.
"""
import argparse
import csv
import json
import math
import statistics
import sys

BLANKS = {"", "-", "n/a", "na", "nan", "null", "none", "tbc", "tbd"}
MIN_TRAILING_FOR_Z = 4


def parse_number(raw):
    """Return a float, or None for blanks, or raise ValueError for text."""
    text = raw.strip()
    if text.lower() in BLANKS:
        return None
    negative = text.startswith("(") and text.endswith(")")
    if negative:
        text = text[1:-1]
    for symbol in ("£", "$", "€", "%", ",", " "):
        text = text.replace(symbol, "")
    value = float(text)
    if math.isnan(value) or math.isinf(value):
        raise ValueError(raw)
    return -value if negative else value


def clean(x, places=4):
    if x is None:
        return None
    return round(x, places)


def analyse_metric(name, labels, values, window, pct_threshold, z_threshold):
    points = [(l, v) for l, v in zip(labels, values) if v is not None]
    result = {
        "metric": name,
        "rows_total": len(values),
        "rows_blank": len(values) - len(points),
        "latest_is_last_row": bool(values) and values[-1] is not None,
    }
    if not points:
        result["note"] = "no numeric values"
        return result
    latest_label, latest = points[-1]
    result["latest_label"] = latest_label
    result["latest"] = clean(latest)
    result["previous_label"] = None
    result["previous"] = None
    result["abs_change"] = None
    result["pct_change"] = None
    result["trailing_n"] = 0
    result["trailing_mean"] = None
    result["trailing_stdev"] = None
    result["z_score"] = None
    notes = []
    if len(points) >= 2:
        prev_label, prev = points[-2]
        result["previous_label"] = prev_label
        result["previous"] = clean(prev)
        result["abs_change"] = clean(latest - prev)
        if prev == 0:
            notes.append("previous is zero, pct_change undefined")
        else:
            result["pct_change"] = clean((latest - prev) / abs(prev) * 100, 2)
    trailing = [v for _, v in points[:-1]][-window:]
    result["trailing_n"] = len(trailing)
    if trailing:
        mean = statistics.fmean(trailing)
        result["trailing_mean"] = clean(mean)
    if len(trailing) >= 2:
        stdev = statistics.stdev(trailing)
        result["trailing_stdev"] = clean(stdev)
        if len(trailing) < MIN_TRAILING_FOR_Z:
            notes.append("fewer than %d trailing values, z-score not computed" % MIN_TRAILING_FOR_Z)
        elif stdev == 0:
            notes.append("trailing stdev is zero, z-score undefined")
        else:
            result["z_score"] = clean((latest - mean) / stdev, 2)
    elif len(points) >= 2:
        notes.append("fewer than %d trailing values, z-score not computed" % MIN_TRAILING_FOR_Z)
    triggered = []
    pct = result["pct_change"]
    if pct is not None and abs(pct) >= pct_threshold:
        triggered.append("abs(pct_change) >= %g" % pct_threshold)
    z = result["z_score"]
    if z is not None and abs(z) >= z_threshold:
        triggered.append("abs(z_score) >= %g" % z_threshold)
    result["anomaly"] = bool(triggered)
    result["rule_triggered"] = triggered
    if not result["latest_is_last_row"]:
        notes.append("latest value is not in the last row; check for a missing figure")
    if notes:
        result["notes"] = notes
    return result


def main(argv):
    parser = argparse.ArgumentParser(description="Weekly metrics statistics as JSON.")
    parser.add_argument("path", help="CSV file: first column a label, others numeric metrics")
    parser.add_argument("--pct-threshold", type=float, default=20.0)
    parser.add_argument("--z-threshold", type=float, default=2.0)
    parser.add_argument("--window", type=int, default=8, help="trailing weeks for mean and stdev")
    args = parser.parse_args(argv)
    if args.window < 1:
        parser.error("--window must be at least 1")

    try:
        with open(args.path, newline="", encoding="utf-8-sig") as handle:
            rows = [r for r in csv.reader(handle) if any(c.strip() for c in r)]
    except (OSError, UnicodeDecodeError) as exc:
        print(json.dumps({"error": "cannot read file: %s" % exc.__class__.__name__}))
        return 1
    if len(rows) < 2 or len(rows[0]) < 2:
        print(json.dumps({"error": "need a header row, at least one data row and at least two columns"}))
        return 1

    header = [h.strip() for h in rows[0]]
    data = rows[1:]
    labels = [(r[0].strip() if r else "") for r in data]
    metrics, skipped = [], []
    for idx in range(1, len(header)):
        raw_cells = [(r[idx] if idx < len(r) else "") for r in data]
        values, bad = [], 0
        for cell in raw_cells:
            try:
                values.append(parse_number(cell))
            except ValueError:
                values.append(None)
                bad += 1
        numeric = sum(1 for v in values if v is not None)
        if bad > 0 and bad >= numeric:
            skipped.append({"column": header[idx], "reason": "non-numeric text in %d of %d rows" % (bad, len(raw_cells))})
            continue
        analysed = analyse_metric(header[idx], labels, values, args.window, args.pct_threshold, args.z_threshold)
        if bad:
            analysed.setdefault("notes", []).append("%d non-numeric cell(s) treated as blank" % bad)
        metrics.append(analysed)

    output = {
        "source_rows": len(data),
        "first_label": labels[0],
        "last_label": labels[-1],
        "rules": {
            "pct_threshold": args.pct_threshold,
            "z_threshold": args.z_threshold,
            "trailing_window": args.window,
            "z_needs_trailing_n": MIN_TRAILING_FOR_Z,
            "anomaly": "abs(pct_change) >= pct_threshold OR abs(z_score) >= z_threshold",
            "pct_change": "(latest - previous) / abs(previous) * 100, rounded to 2 places",
            "stdev": "sample standard deviation of trailing values, latest excluded",
        },
        "metrics": metrics,
        "skipped_columns": skipped,
    }
    print(json.dumps(output, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
