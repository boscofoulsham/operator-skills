# Blind set 5: pre-registration

Committed before any skill was run on blind set 5.

## Why there is a second blind test

Blind set 4 was run once on the v3.0.0 skills, as pre-registered. No skill showed uplift on it (results in `evals/runs/heldout/`). The skills were then edited against those 25 tasks, so blind set 4 is now a development set. Blind set 5 is the fresh test of the edited skills, v3.1.0.

## The set

- 25 tasks (5 per skill), written by an agent that was told not to open `skills/`, the eval work folders or `evals/runs/`. Its brief is the blind set 4 brief with the set number and paths changed. It is saved verbatim as `evals/outcome/tasks-heldout5/BRIEF.md`.
- The tasks were held outside the repository while the skills were edited. The agents that edited the skills were told not to open them.
- SHA-256 over the task files: `5685650f0a69b76ba9dcb4a3642694be4971c1c63222d860412255f9713081b6`
  - Computed as: `cd evals/outcome/tasks-heldout5 && find . -type f ! -name BRIEF.md ! -name '*.sha256' | LC_ALL=C sort | xargs sha256sum | sha256sum`

## The skill texts under test

Fixed before this commit and not to be edited before the run. The hash is the skill-folder hash the eval tool records in every run file.

| Skill | Version | Skill folder hash |
|---|---|---|
| founder-outreach | 3.1.0 | `3d373683bc7dde1c74a7695faf5de32748ed6216a48432b2961b7764f0ea92be` |
| investor-update | 3.1.0 | `4cf7706551c896db3b6b2c4f6b0e597b17167b8cee287c08db270e276ffb2ce5` |
| meeting-to-actions | 3.1.0 | `51c9d391e891dbd1af9bb6f2626262b7fcdffb91211d2991101d686d199ca37b` |
| research-brief | 3.1.0 | `b138b05a6b26a72aa1cf81df57620cbc5e7c60272466d63926e170787a0ce3d0` |
| weekly-metrics-review | 3.1.0 | `dfadaad27bc4e1db34854c6228fdd4bc89569b0bb5b44a51012a60f70bba6dfd` |

Two drafts of founder-outreach, meeting-to-actions and research-brief were measured on the development set. The rule for choosing between them was wins minus losses, the later draft on a tie. That kept the later draft for meeting-to-actions and research-brief and the earlier one for founder-outreach.

One thing the orchestrating agent knew when the texts were fixed: the writer's short report on blind set 5 (a few words per task) arrived before the second drafts were scored. No skill text was edited after that report arrived. The only decision made afterwards was the mechanical choice above.

## The plan

- Each skill is run once on this set: 3 runs per task, with and without the skill, both generated fresh by Sonnet subagents, one blind Opus judge subagent per task.
- **Per-skill claim tested: uplift.** The lower end of the task-clustered bootstrap 95% interval of the win rate, ties left out, is above 0.5.
- **Whole-pack figure, reported whatever it shows:** the same statistic over all 25 tasks together, and the total wins and losses.
- If a skill does not show uplift, the README says so and the claim CI holds it to is lowered to what the run supports.
- No skill is edited in this release after the run. If a check in a task turns out to be wrong, the fix and the before and after results will both be published.

## Notes added after the run (10 December 2026)

Nothing above this heading has been changed since it was committed in 5df1af1. These notes record what happened next.

- **Where the files are now.** The blind-set-4 run files named above moved to `evals/runs/heldout/archive/` (same names). The run made under this plan is in `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-<skill>.json`. It moved there when skills v3.1.1 replaced v3.1.0, because the gate reads only files that match the current skill text.
- **The result.** Four of the five skills did not show uplift. Only weekly-metrics-review did. Whole pack: 107 wins, 87 losses, 199 ties, interval 0.467 to 0.644.
- **One correction to the run**, as the plan allows for: two without-skill research-brief answers were saved under each other's task names by a generator subagent. They were swapped back and those two pairs re-judged. Before and after are both published (see `evals/runs/PROVENANCE.md`).
- **The plan's "no skill is edited in this release after the run" was not kept.** Version 3.1.1 edits three descriptions and two lines after the run. `evals/outcome/BLIND5-RERUN-NOTE.md`, committed before the second run, says exactly what changed and how the two runs are read together.
- **A weakness in how this set was written.** The brief saved as `evals/outcome/tasks-heldout5/BRIEF.md` told the writer to check its tasks with `outcome prepare ... --skills skills`. That command writes each task's with-skill prompt, which contains the full skill text, into the writer's scratch folder. So the statement above that the writer worked from the public descriptions alone is what the writer was told and what it reported. It is not something this repository can prove. Blind set 4's brief had the same line.
- **Order of events.** GitHub's activity log for the branch records the push of this file at 2026-12-10T15:01:52Z and the push of the results at 15:15:07Z. It cannot show when the answers were generated.

