#!/usr/bin/env python3
"""Compute week-on-week statistics for a CSV of weekly metrics.

Usage: python3 metrics.py PATH [--pct-threshold 20] [--z-threshold 2] [--window 8]
                          [--ratio NAME=NUMERATOR/DENOMINATOR ...]
                          [--ratio-pct NAME=NUMERATOR/DENOMINATOR ...]

The first column is a week or date label. Every other column is a metric.
--ratio and --ratio-pct (both repeatable) add derived metrics computed row by
row from two columns: --ratio gives a plain ratio (for example cost per
signup = spend/signups), --ratio-pct gives a share in percent (for example
activation rate = activations/signups * 100) and is treated as a rate.
Prefix a column with prev: to use its value from the row before, for example
churn_rate=churned_mrr/prev:mrr divides by the opening MRR (last week's close).
Output is JSON on stdout. Nothing is written anywhere else.
"""
import argparse
import csv
import json
import math
import re
import statistics
import sys

BLANKS = {"", "-", "n/a", "na", "nan", "null", "none", "tbc", "tbd"}
MIN_TRAILING_FOR_Z = 4
# Words in a row label that suggest the week is not complete.
PARTIAL_RE = re.compile(r"partial|incomplete|in progress|\bwtd\b|\bmtd\b|to date|so far|\(to\b|\(mon|\(tue|\(wed|\(thu|\(fri|\(sat", re.I)
# Annotations stripped from a label before working out the row order.
ANNOTATION_RE = re.compile(r"\s*(\(.*\)|\[.*\]|\*+|partial|wtd|so far|to date|incomplete)\s*$", re.I)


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


def label_key(label):
    """Return a sortable key for a week or date label, or None if not recognised.

    Handles ISO dates (2026-12-03, 2026/12/03), year-month (2026-12), ISO weeks
    (2026-W51, 2026W51) and bare week numbers (W51, Week 3, wk3).
    """
    text = label.strip()
    for _ in range(3):
        stripped = ANNOTATION_RE.sub("", text).strip()
        if stripped == text:
            break
        text = stripped
    m = re.fullmatch(r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})", text)
    if m:
        return ("date", int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m = re.fullmatch(r"(\d{4})[-/](\d{1,2})", text)
    if m:
        return ("month", int(m.group(1)), int(m.group(2)), 0)
    m = re.fullmatch(r"(\d{4})[-_ ]?[Ww](?:eek)?[-_ ]?(\d{1,2})", text)
    if m:
        return ("isoweek", int(m.group(1)), int(m.group(2)), 0)
    m = re.fullmatch(r"(?:[Ww](?:eek|k)?)[-_ ]?(\d{1,3})", text)
    if m:
        return ("week", 0, int(m.group(1)), 0)
    return None


def detect_order(labels):
    """Return 'ascending', 'descending' or 'unknown' from the row labels."""
    keys = [label_key(l) for l in labels]
    if len(keys) < 2 or any(k is None for k in keys) or len({k[0] for k in keys}) != 1:
        return "unknown"
    if all(a < b for a, b in zip(keys, keys[1:])):
        return "ascending"
    if all(a > b for a, b in zip(keys, keys[1:])):
        return "descending"
    return "unknown"


def clean(x, places=4):
    if x is None:
        return None
    return round(x, places)


def analyse_metric(name, labels, values, window, pct_threshold, z_threshold, is_rate=False):
    points = [(l, v) for l, v in zip(labels, values) if v is not None]
    result = {
        "metric": name,
        "rows_total": len(values),
        "rows_blank": len(values) - len(points),
        "latest_is_last_row": bool(values) and values[-1] is not None,
        "is_rate": is_rate,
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
    if is_rate:
        result["pp_change"] = None
    result["trailing_n"] = 0
    result["trailing_mean"] = None
    result["trailing_stdev"] = None
    result["trailing_min"] = None
    result["trailing_max"] = None
    result["z_score"] = None
    result["start_label"] = None
    result["start"] = None
    result["pct_change_since_start"] = None
    if is_rate:
        result["pp_change_since_start"] = None
    result["streak"] = 0
    result["streak_direction"] = None
    notes = []
    if len(points) >= 2:
        prev_label, prev = points[-2]
        result["previous_label"] = prev_label
        result["previous"] = clean(prev)
        result["abs_change"] = clean(latest - prev)
        if is_rate:
            result["pp_change"] = clean(latest - prev, 2)
        if prev == 0:
            notes.append("previous is zero, pct_change undefined")
        else:
            result["pct_change"] = clean((latest - prev) / abs(prev) * 100, 2)
    trailing = [v for _, v in points[:-1]][-window:]
    result["trailing_n"] = len(trailing)
    if trailing:
        mean = statistics.fmean(trailing)
        result["trailing_mean"] = clean(mean)
        result["trailing_min"] = clean(min(trailing))
        result["trailing_max"] = clean(max(trailing))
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
    # Where the window started, so a slow creep is visible even when no single week looks unusual.
    window_points = points[-(window + 1):]
    if len(window_points) >= 3:
        start_label, start = window_points[0]
        result["start_label"] = start_label
        result["start"] = clean(start)
        if is_rate:
            result["pp_change_since_start"] = clean(latest - start, 2)
        if start != 0:
            result["pct_change_since_start"] = clean((latest - start) / abs(start) * 100, 2)
    # Consecutive week-on-week moves in the same direction, ending at the latest value.
    moves = [b - a for (_, a), (_, b) in zip(points, points[1:])]
    if moves and moves[-1] != 0:
        direction = 1 if moves[-1] > 0 else -1
        streak = 0
        for move in reversed(moves):
            if move * direction > 0:
                streak += 1
            else:
                break
        result["streak"] = streak
        result["streak_direction"] = "up" if direction > 0 else "down"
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


def parse_ratio_spec(spec):
    """Split NAME=NUMERATOR/DENOMINATOR into its three parts, or raise ValueError.

    The split is on the first '=' and the last '/', so a numerator column name may
    contain '/' but a denominator column name may not.
    """
    name, eq, rest = spec.partition("=")
    num, slash, den = rest.rpartition("/")
    name, num, den = name.strip(), num.strip(), den.strip()
    if not eq or not slash or not name or not num or not den:
        raise ValueError(spec)
    return name, num, den


def resolve_column(name, columns):
    """Return (column key, lagged) for a ratio part; a prev: prefix means the value from the row before."""
    lagged = name.lower().startswith("prev:")
    if lagged:
        name = name[5:].strip()
    return find_column(name, columns), lagged


def lag(values):
    """Shift a series down one row, so each row holds the value from the row before."""
    return [None] + list(values[:-1])


def find_column(name, columns):
    """Return the column key matching name exactly, else a unique case-insensitive match, else None."""
    if name in columns:
        return name
    matches = [c for c in columns if c.lower() == name.lower()]
    return matches[0] if len(matches) == 1 else None


def ratio_series(num_values, den_values, scale):
    """Row-by-row numerator / denominator * scale; blank where either is blank or the denominator is zero."""
    out, zero_den = [], 0
    for n, d in zip(num_values, den_values):
        if n is None or d is None:
            out.append(None)
        elif d == 0:
            out.append(None)
            zero_den += 1
        else:
            out.append(n / d * scale)
    return out, zero_den


def add_ratio_parts(result, labels, num_values, den_values):
    """Attach the numerator and denominator behind the latest and previous ratio values."""
    index = {l: i for i, l in enumerate(labels)}
    for key in ("latest", "previous"):
        label = result.get(key + "_label")
        if label is None or label not in index:
            continue
        i = index[label]
        result[key + "_numerator"] = clean(num_values[i])
        result[key + "_denominator"] = clean(den_values[i])


def main(argv):
    parser = argparse.ArgumentParser(description="Weekly metrics statistics as JSON.")
    parser.add_argument("path", help="CSV file: first column a label, others numeric metrics")
    parser.add_argument("--pct-threshold", type=float, default=20.0)
    parser.add_argument("--z-threshold", type=float, default=2.0)
    parser.add_argument("--window", type=int, default=8, help="trailing weeks for mean and stdev")
    parser.add_argument("--ratio", action="append", default=[], metavar="NAME=NUM/DEN",
                        help="derived plain ratio NUM / DEN, for example cost_per_signup=spend/signups (repeatable)")
    parser.add_argument("--ratio-pct", action="append", default=[], metavar="NAME=NUM/DEN",
                        help="derived share NUM / DEN * 100, treated as a rate, for example activation_rate=activations/signups (repeatable)")
    args = parser.parse_args(argv)
    if args.window < 1:
        parser.error("--window must be at least 1")
    ratio_specs = []
    for flag, specs, scale in (("--ratio", args.ratio, 1.0), ("--ratio-pct", args.ratio_pct, 100.0)):
        for spec in specs:
            try:
                ratio_specs.append(parse_ratio_spec(spec) + (scale,))
            except ValueError:
                parser.error("%s expects NAME=NUMERATOR/DENOMINATOR, got %r" % (flag, spec))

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
    warnings = []
    order = detect_order([(r[0].strip() if r else "") for r in data])
    if len(data) < 2:
        order_text = "single row"
    elif order == "ascending":
        order_text = "oldest-first input"
    elif order == "descending":
        data = data[::-1]
        order_text = "reversed newest-first input"
    else:
        order_text = "unknown, file order kept"
        warnings.append("Could not tell from the row labels whether the file is oldest-first or newest-first, so file order was used and the last row was treated as the latest. Confirm the order before relying on the figures.")
    labels = [(r[0].strip() if r else "") for r in data]
    if PARTIAL_RE.search(labels[-1]):
        warnings.append("The latest row label %r suggests a partial week. Say so, and do not compare its counts with full weeks as if like for like." % labels[-1])
    metrics, skipped = [], []
    numeric_columns = {}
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
            recent = [{"label": l, "text": c.strip()} for l, c in zip(labels, raw_cells) if c.strip()][-3:]
            skipped.append({"column": header[idx], "reason": "non-numeric text in %d of %d rows" % (bad, len(raw_cells)), "recent": recent})
            continue
        is_rate = any("%" in c for c in raw_cells)
        analysed = analyse_metric(header[idx], labels, values, args.window, args.pct_threshold, args.z_threshold, is_rate)
        if bad:
            analysed.setdefault("notes", []).append("%d non-numeric cell(s) treated as blank" % bad)
        metrics.append(analysed)
        numeric_columns[header[idx]] = values

    derived = []
    for name, num, den, scale in ratio_specs:
        num_col, num_lag = resolve_column(num, numeric_columns)
        den_col, den_lag = resolve_column(den, numeric_columns)
        missing = [c for c, found in ((num, num_col), (den, den_col)) if found is None]
        if missing:
            warnings.append("Ratio %r skipped: no numeric column named %s." % (name, " or ".join(repr(m) for m in missing)))
            continue
        if find_column(name, numeric_columns) is not None or any(d["metric"] == name for d in derived):
            warnings.append("Ratio %r skipped: the name is already used; choose another." % name)
            continue
        num_values = lag(numeric_columns[num_col]) if num_lag else numeric_columns[num_col]
        den_values = lag(numeric_columns[den_col]) if den_lag else numeric_columns[den_col]
        values, zero_den = ratio_series(num_values, den_values, scale)
        analysed = analyse_metric(name, labels, values, args.window, args.pct_threshold, args.z_threshold, scale == 100.0)
        analysed["derived_from"] = "%s%s / %s%s%s" % (
            "previous row of " if num_lag else "", num_col,
            "previous row of " if den_lag else "", den_col,
            " * 100" if scale == 100.0 else "")
        add_ratio_parts(analysed, labels, num_values, den_values)
        if zero_den:
            analysed.setdefault("notes", []).append("%d row(s) with a zero denominator left blank" % zero_den)
        derived.append(analysed)

    output = {
        "source_rows": len(data),
        "order": order_text,
        "warnings": warnings,
        "first_label": labels[0],
        "last_label": labels[-1],
        "latest_row_blank": [m["metric"] for m in metrics if not m["latest_is_last_row"]],
        "rules": {
            "pct_threshold": args.pct_threshold,
            "z_threshold": args.z_threshold,
            "trailing_window": args.window,
            "z_needs_trailing_n": MIN_TRAILING_FOR_Z,
            "anomaly": "abs(pct_change) >= pct_threshold OR abs(z_score) >= z_threshold",
            "pct_change": "(latest - previous) / abs(previous) * 100, rounded to 2 places",
            "pp_change": "latest - previous, in percentage points; only for columns whose values carry a % sign, and for --ratio-pct metrics (is_rate true)",
            "stdev": "sample standard deviation of trailing values, latest excluded",
            "ratio": "numerator / denominator row by row (times 100 for --ratio-pct); blank where either is blank or the denominator is zero; prev:COLUMN uses that column's value from the row before",
            "start": "first non-blank value in the window before the latest (needs at least three values)",
            "streak": "consecutive week-on-week moves in the same direction, ending at the latest value",
        },
        "metrics": metrics,
        "derived": derived,
        "skipped_columns": skipped,
    }
    print(json.dumps(output, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
