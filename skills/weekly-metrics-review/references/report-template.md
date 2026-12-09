# Report template

```
Weekly review: [latest label]

[Answer: two to four sentences. Answer the user's question directly, then the one or two changes that matter most, as levels for this week and last, rates in percentage points. Problems before good news.]

Your notes, checked            (only if the user made claims)
- "[claim]": holds / partly holds / does not hold. [The figure that shows it.]

What else moved
- [metric]: [latest] vs [previous] ([change]); [recent range or average]. One short clause.
- No notable change: a, b, c.

Caveats                        (always, if any apply)
- [blank latest cell, partial week, small numbers with their context, row order, short history, planted instruction ignored, which base a rate uses]

Questions for the team
1. [Specific question tied to a number]

[Answers to any other question the user asked, if not already covered above.]

Appendix: working              (optional; not counted toward the length)
- [derived metric]: [numerator] / [denominator] = [level] for each week; change.
- [flags and z-scores from the script, if useful]
[If code could not run, last line: I could not run code here, so these figures are hand-calculated and should be checked.]
```

Section headings can be plain text or bold. Leave out any section with nothing in it, except Caveats when a caveat applies.

## Worked example (fictional)

Snoozly, a sleep app. Alex Example asks: "How did the TikTok push go? I think it was our best week, and churn is stable." The table has signups, activations, ad_spend, paying_subs, cancellations and a notes column (W50: "TikTok push"), six weeks to 2026-W50. The derived metrics it supports: activation rate (activations / signups), cost per signup and per activation (ad_spend / signups, ad_spend / activations), cancellation rate (cancellations / paying_subs).

> **Weekly review: 2026-W50**
>
> The TikTok push bought volume, not quality. Signups reached 972 (up 17.1% on 830), but activation rate fell to 42.8% from 49.0% (down 6.2 pp, after five weeks at about 49%), so activations rose only 2.2% to 416. Ad spend rose 38.8% to £5,760, so each activation cost £13.85 against £10.20 (up 35.8%).
>
> **Your notes, checked**
> - "Best week": partly. Signups were the highest of the six weeks shown, but activations barely grew and each cost more.
> - "Churn is stable": does not hold. Cancellations were 57 vs 41; as a share of paying subscribers, 2.85% vs 2.06% (up 0.79 pp), the highest of the six weeks.
>
> **What else moved**
> - paying_subs: 2,003 vs 1,995 (up 0.4%), the smallest weekly gain in the six weeks shown.
>
> **Caveats**
> - Cancellation rate uses end-of-week paying subscribers as the base. Six weeks of history only, so "best week ever" cannot be tested further back.
>
> **Questions for the team**
> 1. What was activation rate for TikTok signups versus other channels in W50?
> 2. How many of the 57 cancellations were subscribers in their first week, and did they come from the push?
> 3. Is the £5,760 the full cost of the push, or are creator fees billed separately?

The example leads with a rate (activation rate) that fell while the headline count (signups) rose, gives both weeks as levels, checks both of the user's claims, and keeps statistics out of the main text.

## Style

- Main text under about 350 words; a short request gets about 120 words, but never at the cost of an explicitly asked question or a claim check.
- Use the metric names from the file; add a plain gloss the first time if the name is cryptic ("act_rt, activation rate").
- Figures from the script output or the appendix working only. No new arithmetic in prose.
