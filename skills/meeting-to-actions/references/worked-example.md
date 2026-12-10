# Worked example

A short fictional input and the reply it should get. The user said: "I'm Alex, can you write this up?" That asks for no particular shape, so the reply takes the default one.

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
[03:40] Alex: We ship the new trial next Monday. That is settled.
[03:50] Priya: I'll submit the build tomorrow. App review takes a week, mind.
[04:30] Alex: Actually, finance will not accept fourteen days with no card. Let's do ten.
[04:45] Priya: Ten works.
```

## Output

```
Clash: the build goes in on Thu 5 Nov and app review takes a week, so it clears on Thu 12 Nov, after the Mon 9 Nov ship date.

# Snoozly product sync, Wed 4 Nov 2026

## Decisions

1. The free trial is ten days (Alex, 04:30, Priya agreed). This reverses Alex's earlier fourteen days (01:40), because finance will not accept fourteen with no card.
2. The new trial ships Mon 9 Nov ("next Monday") (Alex, 03:40). To confirm: see the clash above.

## Action items

| # | Action | Owner | Deadline | Source |
|---|---|---|---|---|
| 1 | Send Jamie the new onboarding copy | Priya | Fri 6 Nov ("by Friday") | 03:15 "I'll send Jamie" |
| 2 | Submit the build for app review | Priya | Thu 5 Nov ("tomorrow") | 03:50 "I'll submit the build" |
| 3 | Check sleep report emails in dark mode | unassigned (Priya: "Maybe") | before the trial ships, Mon 9 Nov | 03:00 "Someone needs to check them" |

## Open questions

- A longer trial on Android than on iOS: floated by Priya, parked by Alex, whose call it is. Nothing waits on it.

## Follow-up email (draft)

Subject: Product sync, 4 Nov: trial length and next steps

Hi Priya, hi Jamie,

Thanks for today. Jamie, one change after you dropped off: the trial will be ten days, not the fourteen we first agreed, because finance will not accept fourteen with no card.

- Priya: new onboarding copy to Jamie by Fri 6 Nov, and the build in for app review on Thu 5 Nov.
- The sleep report emails break in dark mode and need checking before the new trial ships. Priya, can you take that? Yes or no is fine. If not, can someone else?

Still to confirm: the Mon 9 Nov ship date. A week of app review from Thu 5 Nov runs to Thu 12 Nov. I will confirm it.

Parked for now: a longer trial on Android.

Alex
```

## What to notice

- Fourteen days is not a decision. Decision 1 says who reversed it and why.
- The ship date cannot work with a week of review: a clash line at the top, decision 2 marked to confirm, and Alex, who set the date, writes "I will confirm" and does not poll the group.
- The Android idea is an open question, not a decision.
- "Maybe" is not a yes: row 3 is unassigned, the email asks Priya by name, and Open questions does not repeat it.
- Jamie left before the reversal, so the email tells Jamie.
