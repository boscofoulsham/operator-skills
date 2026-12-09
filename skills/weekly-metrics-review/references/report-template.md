# Report template

```
Weekly metrics review: [latest label]
Rules used: anomaly if week-on-week change is at least [x] percent or the z-score is at least [y] in absolute value, against the trailing [n] weeks.

Bottom line
One or two sentences. The most important thing first.

What moved
- [metric]: [latest] vs [previous] ([pct_change] percent). One short clause.
(Only the metrics worth a mention. Everything else: "No notable change: a, b, c.")

Anomalies
- [metric]: [latest], [pct_change] percent week on week, z-score [z]. Rule: [rule_triggered].
  Hypothesis: [cause], supported by [signal]; would be confirmed or ruled out by [check].

Data gaps
- [missing cell, short history, text column skipped]

Questions for the team
1. [Specific question tied to a number]
```

## Worked fragment (fictional)

Snoozly weekly data, with trial starts blank in the latest week:

- Data gaps: trial starts is blank for the latest week, so the figure the script shows is from the week before. Can the team re-run the export?
- Anomalies: churn 4.6 percent, up from 4.4 percent. Hypothesis: the lower-intent installs from the larger ad budget are cancelling sooner; ruled out if churn by acquisition channel shows no difference.

## Style

- Keep it under about 350 words.
- Use the metric names from the file.
- Quote script figures exactly. No new arithmetic in prose.
