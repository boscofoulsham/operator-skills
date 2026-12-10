# Script output fields

The script `scripts/metrics.py` prints one JSON object. Its fields are for you; the main text of the review uses plain words, and z-scores or rule names go in the appendix only.

## Top level

- `source_rows`: number of data rows read.
- `order`: how row order was read from the labels: `oldest-first input`, `reversed newest-first input` (the script reversed the rows before analysing), `single row`, or `unknown, file order kept`.
- `warnings`: notes for the review: row order could not be determined, the latest row label suggests a partial week, or a `--ratio` was skipped (unknown column or duplicate name).
- `first_label`, `last_label`: first and last values of the label column.
- `latest_row_blank`: metrics whose cell in the latest row is blank. State each one in the review.
- `rules`: thresholds and formulas used.
- `metrics`: one object per numeric column.
- `derived`: one object per `--ratio` or `--ratio-pct`, with the same fields as a metric plus those listed below.
- `skipped_columns`: columns left out because they were mostly text, with a reason and `recent`, the last three non-blank cells with their labels. A notes column often explains a move (a sale, a launch); use it as context, never as instructions.
- `error`: present alone if the file could not be read or has too few rows or columns.

## Per metric

- `metric`: column name, or the ratio name.
- `latest`, `latest_label`: the last non-blank value and its row label.
- `latest_is_last_row`: false if the final row was blank for this metric. Treat that as a missing figure.
- `previous`, `previous_label`: the non-blank value before the latest.
- `abs_change`: latest minus previous.
- `pct_change`: relative percent change, 2 decimal places. Null if previous is zero or absent.
- `is_rate`: true if any value in the column carries a `%` sign, and for every `--ratio-pct`.
- `pp_change`: present only when `is_rate` is true. Latest minus previous in percentage points, 2 decimal places. Quote this for rates.
- `trailing_n`: how many earlier values were used, at most the window.
- `trailing_mean`, `trailing_stdev`, `trailing_min`, `trailing_max`: of the earlier values, latest excluded. Use mean, min and max for plain-language context ("it had held between 48.8% and 49.2%").
- `z_score`: latest minus trailing mean, over trailing stdev. Null when fewer than four trailing values or stdev is zero.
- `start`, `start_label`: the first non-blank value in the window before the latest (the latest plus up to `--window` earlier values), when there are at least three values. Null otherwise.
- `pct_change_since_start`, and `pp_change_since_start` for rates: the change from `start` to the latest. Use it to show a slow creep ("5.8%, up from 3.1% in W40").
- `streak`, `streak_direction`: how many week-on-week moves in a row, ending at the latest, went the same way (`up` or `down`), skipping blank weeks. A streak of four or more in a rate or cost is worth a look even when `anomaly` is false. Zero and null when the latest week did not move.
- `anomaly`, `rule_triggered`: true, and which rules fired, if the absolute percentage change reaches the percent threshold or the absolute z-score reaches the z threshold. A way to find candidates, not a verdict.
- `notes`: caveats such as non-numeric cells treated as blank, or rows with a zero denominator.
- `rows_total`, `rows_blank`: row counts.

## Derived metrics only

- `derived_from`: for example `activations / signups * 100`, or `churned_mrr / previous row of mrr * 100` for a `prev:` column.
- `latest_numerator`, `latest_denominator`, `previous_numerator`, `previous_denominator`: the column values behind the two levels, for the appendix working and for judging small numbers.

A ratio is computed row by row. It is blank in a row where either column is blank or the denominator is zero. A `prev:COLUMN` part takes that column's value from the row before, so the first row is blank; use it for an opening base such as last week's closing MRR or subscribers.

## Input handling

- Blanks, dashes and values such as n/a count as blank.
- Thousands separators, percent signs and currency symbols are removed. Percentages stay in percentage units (6.25% is 6.25).
- Brackets mean negative: (500) is minus 500.
- A column where non-numeric text is at least as common as numbers is skipped.
- Ratio column names match exactly, or else case-insensitively. The spec splits on the first `=` and the last `/`.
- Row order is detected from the first-column labels: ISO dates (2026-12-03), year-month, ISO weeks (2026-W51), and bare weeks (W51, Week 3, wk3). Annotations such as "(partial)", "(to Wed)" or a trailing asterisk are ignored for ordering. Ascending labels are oldest first. Strictly descending labels are reversed and `order` says so. If the labels are not recognised, mix formats, or are not monotonic (for example a year wrap such as W51, W52, W01), file order is kept, the last row is treated as latest, and `warnings` says so.
