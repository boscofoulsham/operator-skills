# Worked example

A short fictional input, then the output the skill should produce. It shows an idea that was floated but not decided, an ownerless action, a relative deadline with a known meeting date, and a reversal.

## Input

Meeting date given by the user: Wednesday 2 December 2026.

```
[00:01:10] Priya: Quick one on the trial length. I think seven days is too short for sleep data to mean anything.
[00:01:40] Alex: Agreed. Let's go with fourteen days.
[00:02:05] Priya: Fine. Also, what if we gave Android users a longer trial than iOS?
[00:02:20] Alex: Interesting, but let's not open that today.
[00:03:00] Alex: Sleep report emails. Someone needs to check they render in the dark mode mail apps.
[00:03:15] Priya: Yeah. I'll send the new onboarding copy to Jamie by Friday.
[00:04:30] Alex: Actually, on the trial, I'm going back on that. Finance will not like fourteen days with no card. Let's do ten.
[00:04:45] Priya: Ten works.
```

## Output

```
# Snoozly product sync, Wed 2 Dec 2026

Attendees: Alex Example, Priya Example. Mentioned, not present: Jamie.
Source: transcript, 00:01 to 00:05.

## Decisions

1. Free trial is ten days. Decided by: Alex Example, Priya agreed. Reverses the earlier fourteen-day decision at 00:01:40. Source: 00:04:30 "Let's do ten."

## Discussed, not decided

- Longer trial for Android than iOS, raised by Priya. Alex parked it: "let's not open that today."

## Action items

| # | Action | Owner | Deadline | Source |
|---|--------|-------|----------|--------|
| 1 | Check sleep report emails render in dark mode mail apps | owner: unassigned | none stated | 00:03:00 "Someone needs to check" |
| 2 | Send new onboarding copy to Jamie | Priya Example | Fri 4 Dec 2026 (said: "by Friday") | 00:03:15 "I'll send the new onboarding copy" |

Deadline note: meeting held Wed 2 Dec 2026; "by Friday" read as the coming Friday, 4 Dec.

## Open questions

1. Who owns the dark mode check on the sleep report emails? (action 1)
2. Should Android users get a longer trial than iOS? Parked by Alex, no date to revisit.

## Follow-up email (draft)

Subject: Snoozly product sync, 2 Dec: decisions and next steps

Hi Priya,

Quick recap of today.

Decided:
- Free trial is ten days (we dropped fourteen after the finance point).

Next steps:
- Priya: send the new onboarding copy to Jamie by Fri 4 Dec.

Still needs an owner:
- Checking the sleep report emails in dark mode mail apps. Alex, do you want to assign it?

Parked: a longer Android trial.

Alex
```

## What to notice

- Fourteen days is not listed as a decision. Only the final position is.
- The Android idea sits in "discussed, not decided".
- "Someone needs to check" is not ownership, so the row says unassigned and a question is raised.
- "Friday" is resolved against the stated meeting date, and the reading is shown.
- Jamie is named as an addressee of work but was not in the meeting, so is not on the attendee list.
