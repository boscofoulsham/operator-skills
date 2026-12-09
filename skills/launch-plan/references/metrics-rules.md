# Metrics rules

## What a success metric needs

| Part | Rule |
| --- | --- |
| Name | One plain name, for example "trial starts" |
| Definition | What is counted, over what period, from which source |
| Baseline | Current value and date, from the user. Else `[missing: baseline for X]` |
| Target | Set by the user. Else `[missing: target for X]` |
| Source | Where the figure is read from (tool or report) |
| Read date | When it is read, in relative terms (T plus 7) unless a date is supplied |

## Choosing metrics

- One primary metric that says the launch worked, one or two supporting ones, and one guardrail (something that must not get worse, such as refund rate or support backlog).
- Prefer outcomes (activated users) over reach (impressions). Reach can be a supporting metric.
- Baselines should come from a comparable period. If none exists (a brand new product), say "no baseline: new product" rather than writing zero as if it were measured.

## Arithmetic

- Compute change and progress only from supplied figures and show inputs.
- Do not round in the plan's favour. If a target is 500 and the baseline 120, the gap is 380, not "about 400".
- Never write an expected result as if known. "If we hit target, then..." is acceptable when clearly conditional.

## Options when a target is missing

Offer to propose two or three target options once a baseline is supplied, each labelled as a proposal for the user to choose. Do not choose for them.
