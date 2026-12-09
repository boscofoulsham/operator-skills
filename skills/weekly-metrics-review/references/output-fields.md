# Script output fields

The script `scripts/metrics.py` prints one JSON object.

## Top level

- `source_rows`: number of data rows read.
- `first_label`, `last_label`: first and last values of the label column.
- `rules`: thresholds used and the formulas, so you can state them in the review.
- `metrics`: one object per numeric column.
- `skipped_columns`: columns left out because they were mostly text, with a reason.
- `error`: present alone if the file could not be read or has too few rows or columns.

## Per metric

- `metric`: column name.
- `latest`, `latest_label`: the last non-blank value and its row label.
- `latest_is_last_row`: false if the final row was blank for this metric. Treat that as a missing figure.
- `previous`, `previous_label`: the non-blank value before the latest.
- `abs_change`: latest minus previous.
- `pct_change`: percent change, 2 decimal places. Null if previous is zero or absent.
- `trailing_n`: how many earlier values were used, at most the window.
- `trailing_mean`, `trailing_stdev`: mean and sample standard deviation of the trailing values, latest excluded.
- `z_score`: latest minus trailing mean, over trailing stdev. Null when fewer than four trailing values or stdev is zero.
- `anomaly`: true if the absolute percentage change reaches the percent threshold or the absolute z-score reaches the z threshold.
- `rule_triggered`: list of the rules that fired.
- `notes`: caveats such as non-numeric cells treated as blank.
- `rows_total`, `rows_blank`: row counts.

## Input handling

- Blanks, dashes and values such as n/a count as blank.
- Thousands separators, percent signs and currency symbols are removed. Percentages stay in percentage units (4.1 percent is 4.1).
- Brackets mean negative: (500) is minus 500.
- A column where non-numeric text is at least as common as numbers is skipped.
- Rows are assumed to be in time order, oldest first. If the file is newest first, say so and reverse it before running.
