# Worked example

Fictional. "Snoozly" is a sleep-tracking app. "Alex Example" is the product lead. All content is invented for illustration.

## Input

"We are launching a bedtime reminder feature in Snoozly. Alex Example owns product. We want more people to turn it on. I have a newsletter and an app store listing. No launch date yet. I do not know our current opt-in rate."

## Reply (abridged)

**Launch.** Bedtime reminders for existing Snoozly users. Success means more users turn the reminder on.

| Metric | Baseline | Target | Source | Read at |
| --- | --- | --- | --- | --- |
| Reminder opt-in rate among active users | [missing: baseline for opt-in rate] | [missing: target for opt-in rate] | [missing: analytics source] | T plus 7 |
| Guardrail: notification opt-outs | [missing: baseline for opt-outs] | must not rise (limit [missing: limit]) | [missing: source] | T plus 7 |

Once you give me the baseline I can propose two or three target options for you to choose from.

**Channels.** Newsletter (purpose: tell existing users; owner [missing: owner]); in-app prompt (purpose: reach active users; owner Alex Example if you agree, otherwise [missing: owner]); app store listing update (purpose: reach new users; owner [missing: owner]).

**Timeline** (no launch date, so relative markers only)

| When | Task | Owner |
| --- | --- | --- |
| T minus 14 | Confirm audience and message | [missing: owner] |
| T minus 7 | Freeze feature, test notifications on both platforms | [missing: owner] |
| T minus 1 | Pre-flight checks | [missing: owner] |
| T | Release, newsletter, in-app prompt | [missing: owner] |
| T plus 7 | First read of metrics | Alex Example (to confirm) |
| [missing: review date] | Post-launch review | [missing: owner] |

**Risks (labels are judgement).** Notifications fail on one platform (likelihood medium, impact high; mitigation: test both; fallback: turn the prompt off). Users find reminders annoying (likelihood [missing: judgement], impact medium; early warning: opt-outs rise; mitigation: easy way to turn off). Support gets confused (medium, low; mitigation: short help article).

**Runbook.** Go or no-go call: [missing: decision maker]. T minus 60 min check, T release, T plus 30 min error check, T plus 2 hours metrics and guardrail check, end of day note. Rollback: [missing: rollback plan].

**Questions**
1. Dates: what is the target launch date, and is anything fixed around it?
2. Owners: who owns the newsletter, app store update, support and the go or no-go call?
3. Numbers: what is the current opt-in rate and the notification opt-out rate?
4. Approvals: who signs off the copy?
5. When should the post-launch review happen?

## Why this is right

- No date was invented; the timeline is relative.
- Only Alex Example is named, because the user named them, and the T plus 7 ownership is marked "to confirm".
- Every gap is a marker and a question.
