# Worked example

A short fictional input and the reply it should get. The user said: "I'm Alex, can you write this up?"

## Input

```
Snoozly product sync, Wed 4 Nov 2026
Attendees: Alex Example, Priya Example, Jamie Example

[01:10] Priya: Seven days is too short a trial for sleep data to mean anything.
[01:40] Alex: Agreed. Fourteen days. Decided.
[02:05] Priya: What if Android users got a longer trial than iOS?
[02:20] Alex: Interesting, but let's not open that today.
[02:50] Jamie: I have to drop off for the school run. Bye both.
[03:00] Alex: The sleep report emails break in dark mode. Someone needs to check them before the new trial ships.
[03:10] Priya: Maybe. No promises this week.
[03:15] Priya: I'll send Jamie the new onboarding copy by Friday.
[04:30] Alex: Actually, finance will not accept fourteen days with no card. Let's do ten.
[04:45] Priya: Ten works.
```

## Output

```
# Snoozly product sync, Wed 4 Nov 2026

## Decisions

1. The free trial is ten days (Alex, 04:30, Priya agreed). This reverses Alex's earlier fourteen days (01:40), because finance will not accept fourteen with no card.

## Action items

| # | Action | Owner | Deadline | Source |
|---|---|---|---|---|
| 1 | Send Jamie the new onboarding copy | Priya | Fri 6 Nov ("by Friday") | 03:15 |
| 2 | Check the sleep report emails in dark mode, before the new trial ships | unassigned (Priya: "Maybe. No promises") | no date set | 03:00 |

## Open questions

- Who checks the dark mode emails (row 2)? Priya only said maybe.
- A longer trial on Android than on iOS: floated by Priya, parked by Alex, no date to come back to it.

## Follow-up email (draft)

Subject: Product sync, 4 Nov: trial length and next steps

Hi Priya, hi Jamie,

Thanks for today. Jamie, one change after you dropped off: the trial will be ten days, not the fourteen we first agreed, because finance will not accept fourteen with no card.

- Priya: new onboarding copy to Jamie by Fri 6 Nov.
- The sleep report emails break in dark mode and need checking before the new trial ships. Priya, can you take that? Yes or no is fine. If not, can someone else?

Parked for now: a longer trial on Android.

Alex
```

## What to notice

- Fourteen days is not a decision. The one decision line says who reversed it and why.
- The Android idea is under Open questions, not Decisions.
- "Maybe" is not a yes, so row 2 is unassigned and the email asks Priya by name.
- Jamie left before the reversal, so the email tells Jamie.
- No attendee list, no method notes, nothing after the email.
