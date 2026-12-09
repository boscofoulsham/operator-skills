# Template

Replace braces with content. Unknowns stay as `[missing: X]`. Use relative markers (T minus 14) whenever the date is unknown.

```
Launch: {what} for {who}. Success means {one outcome}.
Launch date: {date or [missing: launch date]}   Owner of the plan: {name or [missing: plan owner]}

Success metrics
| Metric | Definition | Baseline | Target | Source | Read at |
| --- | --- | --- | --- | --- | --- |
| {primary} | | {value, date or [missing: baseline for X]} | {value or [missing: target for X]} | | T plus 7 |
| {supporting} | | | | | |
| Guardrail: {metric} | | | must not exceed {value or [missing: limit]} | | |

Audience
- Primary: {group}. Needs: {}. Where they are: {}. Evidence: {user input or "assumption: check by {step}"}.
- Secondary: {}.

Channels
| Channel | Purpose | Owner | Effort | One number that says it worked |
| --- | --- | --- | --- | --- |

Timeline
| When | Task | Owner | Depends on | Status |
| --- | --- | --- | --- | --- |
| T minus 21 | {e.g. confirm message and audience} | {name or [missing: owner]} | | not started |
| T minus 14 | {} | | | |
| T minus 7 | {freeze scope, final test} | | | |
| T minus 1 | {pre-flight checks} | | | |
| T (launch day) | See runbook | | | |
| T plus 7 | {first read of metrics} | | | |
| {review date or [missing: review date]} | Post-launch review | | | |

Risks
| Risk | Likelihood | Impact | Early warning | Mitigation | Fallback trigger | Owner |
| --- | --- | --- | --- | --- | --- | --- |
(likelihood and impact are low, medium or high, as judgement)

Launch-day runbook
Roles: go and no-go call {name or [missing: decision maker]}; poster {}; monitor {}; support {}; comms {}.
Pre-flight (T minus 1 and morning of launch)
- [ ] Product, payments, sign-up and links tested end to end
- [ ] Analytics events firing
- [ ] Support inbox and macros ready
- [ ] Copy approved by {name or [missing: approver]}
- [ ] Rollback steps written and tested
Sequence (relative to launch time {time or [missing: launch time]})
- T minus 60 min: final go or no-go
- T: release; publish; send
- T plus 30 min: check errors, sign-ups, first replies
- T plus 2 hours: check metrics against guardrails; reply to comments
- End of day: summary note to the team
Incident path: who is told, in what order, and the rollback trigger.
No-go and rollback: {conditions and steps or [missing: rollback plan]}

Post-launch review
Date: {date or [missing: review date]}. Attendees: {}. Metrics read: {}. Questions: What worked, what did not, what do we repeat, what do we change, what is the next step?

Questions to close the gaps
Dates: 1. ...
Owners: 2. ...
Numbers: 3. ...
Approvals: 4. ...
```
