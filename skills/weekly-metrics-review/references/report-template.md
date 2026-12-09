# Report template

```
Weekly metrics review: [latest label]
Rules used: anomaly if week-on-week change is at least [x] percent or the z-score is at least [y] in absolute value, against the trailing [n] weeks.

Bottom line
One or two sentences. The most important thing first.

What moved
- [metric]: [latest] vs [previous] ([pct_change] percent; for rates, [pp_change] percentage points). One short clause.
(Only the metrics worth a mention. Everything else: "No notable change: a, b, c.")

Anomalies
- [metric]: [latest], [pct_change] percent week on week (rates: [pp_change] percentage points), z-score [z]. Rule: [rule_triggered].
  Hypothesis: [cause], supported by [signal]; would be confirmed or ruled out by [check].

Data gaps
- [missing cell, short history, text column skipped, row order warning]

Questions for the team
1. [Specific question tied to a number]

[Only if code could not run: Appendix: working, one line per figure]
[Only if code could not run, last line: I could not run code here, so these figures are hand-calculated and should be checked.]
```

## Worked fragment (fictional)

Snoozly weekly data, with trial starts blank in the latest week:

- Data gaps: trial starts is blank for the latest week, so the figure the script shows is from the week before. Can the team re-run the export?
- Anomalies: churn 4.6 percent, up 0.2 percentage points from 4.4 percent (4.5 percent relative). Hypothesis: the lower-intent installs from the larger ad budget are cancelling sooner; ruled out if churn by acquisition channel shows no difference.

## Style

- Keep the review under about 350 words. The appendix is not counted. If the user asked for a short answer, skip this template: five lines or fewer, no sections, no appendix.
- Use the metric names from the file.
- Quote script figures exactly. No new arithmetic in prose.
