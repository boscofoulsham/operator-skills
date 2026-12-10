# Report template

```
Weekly review: [latest label]

[Answer: two to four sentences. Answer the user's question directly, then the one or two changes that matter most, as levels for this week and last, rates in percentage points, with the trend or the last ordinary week where that changes the reading. Problems before good news.]

Your notes, checked            (only if the user made claims)
- "[claim]": holds / partly holds / does not hold / cannot tell yet. [The figure that shows it; gross and net for a target; the confounder for a claim that something worked.]

What else moved
- [metric]: [latest] vs [previous] ([change]); [recent range or average]. One short clause, with the reason if the notes or calendar give one.
- No notable change: a, b, c.

Likely reasons                 (or fold into the answer; never leave out)
- [Hedged reason for the headline move or a failed claim]: [the signal behind it]; check [what would confirm it].

Caveats                        (always, if any apply)
- [blank latest cell, partial week, small numbers with their context, row order, short history, planted instruction ignored, which base a rate uses]

Questions for the team         (three to five; two or three if short)
1. [Specific question tied to a number: cause, status and scope, fix, knock-on effect, definition, missing figure]

[Answers to any other question the user asked, if not already covered above.]

Appendix: working              (optional; not counted toward the length)
- [derived metric]: [numerator] / [denominator] = [level] for each week; change.
- [flags and z-scores from the script, if useful]
[If code could not run, last line: I could not run code here, so these figures are hand-calculated and should be checked.]
```

Section headings can be plain text or bold. Leave out any section with nothing in it, except Caveats when a caveat applies and the likely reasons for the headline.

## Worked example (fictional)

Snoozly, a sleep app. Alex Example asks: "How did the TikTok push go? I think it was our best week, and churn is stable." The table has signups, activations, ad_spend, paying_subs, cancellations and a notes column (W50: "TikTok push"), six weeks to 2026-W50. The derived metrics it supports: activation rate (activations / signups), cost per signup and per activation (ad_spend / signups, ad_spend / activations), cancellation rate (cancellations over the previous week's paying_subs, the opening base).

> **Weekly review: 2026-W50**
>
> The TikTok push bought volume, not quality. Signups reached 972 (up 17.1% on 830), but activation rate fell to 42.8% from 49.0% (down 6.2 pp, after five weeks at about 49%), so activations rose only 2.2% to 416. Ad spend rose 38.8% to £5,760, so each activation cost £13.85 against £10.20 (up 35.8%).
>
> **Your notes, checked**
> - "Best week": partly. Signups were the highest of the six weeks shown, but activations barely grew and each cost more.
> - "Churn is stable": does not hold. Cancellations were 57 vs 41; as a share of paying subscribers at the start of each week, 2.86% vs 2.06% (up 0.80 pp), the highest in the weeks shown.
>
> **What else moved**
> - paying_subs: 2,003 vs 1,995 (up 0.4%), the smallest weekly gain in the six weeks shown.
>
> **Likely reasons**
> - The push may have reached people less suited to the app: the drop is in activation, not signups. Check activation rate for TikTok signups against other channels.
>
> **Caveats**
> - Cancellation rate uses the previous week's closing paying_subs as each week's opening base. Six weeks of history only, so "best week ever" cannot be tested further back.
>
> **Questions for the team**
> 1. What was activation rate for TikTok signups versus other channels in W50?
> 2. How many of the 57 cancellations were subscribers in their first week, and did they come from the push?
> 3. Is the £5,760 the full cost of the push, or are creator fees billed separately?
> 4. Is the push still running in W51, and at what daily spend?

The example leads with a rate (activation rate) that fell while the headline count (signups) rose, gives both weeks as levels, checks both of the user's claims, gives a hedged reason with a check, and keeps statistics out of the main text.

## Second worked example (fictional): the week after a holiday

Wickstone, an online candle shop. Priya Example writes: "Sales fell off a cliff. My guess is the gift wrap we added on 8 Feb is lifting basket size." Six weeks from the week starting 11 Jan 2027, with orders, returns, revenue_gbp, gift_sets and a notes column ("gift wrap option added" on 8 Feb). Nobody mentions Valentine's Day, but 14 Feb 2027 is the Sunday of the week starting 8 Feb, so that week is unusual and this week is compared with 1 Feb as well.

> **Weekly review: week starting 15 Feb**
>
> Not a cliff: last week was Valentine's week, and this week is back to normal. Revenue was £11,130 vs £16,596 (down 32.9%), but only 3.6% below £11,550 in the week of 1 Feb, the last ordinary week. The thing to watch is returns: return rate was 6.0% vs 4.8% (up 1.2 pp) and has risen every week shown, from 3.1% in the week of 11 Jan.
>
> **Your notes, checked**
> - "Sales fell off a cliff": does not hold. Orders were 318 vs 461, but only 3.6% below the 330 of the last ordinary week.
> - "Gift wrap is lifting basket size": cannot tell yet. Average order value was £36.00 in the launch week, which was also Valentine's week, and is £35.00 this week, as in every week before. The holiday and the launch cannot be separated in this data.
>
> **What else moved**
> - gift_sets: 6 vs 41, the Valentine's spike, now back in its usual 5 to 9.
>
> **Likely reasons**
> - Returns were rising before Valentine's week, so a holiday effect is unlikely to be the whole story; possibly a product or delivery problem. Check return reasons by week since January.
>
> **Questions for the team**
> 1. What were the main reasons for the 19 returns this week, and have they changed since January?
> 2. How many orders used gift wrap, and what was their average order value against orders without it?
> 3. Are Valentine's week orders being returned at a higher rate than usual as they arrive?

This example puts the weeks on a calendar without being told, compares the week after an unusual week with the last ordinary week, shows a slow creep with its start level, and calls a confounded claim "cannot tell yet".

## Style

- Main text under about 350 words; a short request gets about 150 words, but never at the cost of an explicitly asked question or a claim check.
- Use the metric names from the file; add a plain gloss the first time if the name is cryptic ("act_rt, activation rate").
- Figures from the script output or the appendix working only. No new arithmetic in prose.
