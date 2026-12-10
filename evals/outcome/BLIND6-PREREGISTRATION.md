# Blind set 6 (research-brief only): pre-registration

Committed before research-brief v3.2.0 was run on blind set 6.

## Why there is another blind test

Blind set 5 showed research-brief behind plain Claude in both runs (20 won, 27 lost, then 22 won, 25 lost). The skill wrote one page whatever was asked, and where no length was asked the judge preferred plain Claude's longer answer, which covered more of the facts the rubric listed.

The owner of this repository then decided that a brief may run longer when no length is asked, up to two pages. Version 3.2.0 makes that change. It was made because of what blind set 5 showed, so blind set 5 can no longer test it. Blind set 6 is the fresh test of that one change.

## What changed in research-brief 3.2.0

`git diff ef9c45f -- skills/research-brief` on this commit shows all of it: 27 lines in 2 files.

- With no length from the user, the brief is as long as the asks need, and never over two pages (nine hundred words). One narrow question still gets a page or less. Before, it was one page (four hundred and fifty words at most).
- On a second page, Findings may run to 12 lines and Risks to 5. No other part gets longer.
- The fuller version that is written only on request is now 1,000 to 1,400 words (it was 750 to 950, which the new ceiling overlapped).
- The description says the same. A length the user gives still replaces the default and is hard.

No other rule changed. The other four skills are unchanged at 3.1.1.

## The set

- 5 tasks, all for research-brief, ids `ho6-rb-01` to `ho6-rb-05`, in `evals/outcome/tasks-heldout6`.
- Written by a fresh agent from the brief saved verbatim as `evals/outcome/tasks-heldout6/BRIEF.md`. It is the blind set 5 brief cut down to one skill, with two changes that answer the weakness found in the earlier briefs:
  - The writer worked in a copy of the project with the `skills` folder removed, and checked its tasks against a stand-in skill that holds no instructions. So the skill text was never written anywhere the writer was told to work. It could still have opened the real repository on the same machine; it was told not to and reported that it did not. That cannot be proved.
  - The writer was told not to describe its tasks in its report. Its report to the agent that changed the skill said only that the five tasks were written and validated, and named two small doubts about its own checks.
- The 3.2.0 text was written before the writer finished, and nobody opened the tasks before this commit. The agent that changed the skill had not seen them when it fixed the text.
- One thing that agent did know: the 3.2.0 text was run once on the development set before this commit (27 won, 5 lost, 49 tied; quality checks 75 of 84 with the skill and 75 of 84 without). The text was not edited after that run.
- SHA-256 over the task files: `282c8a08364dd21b4e2215bd18dbc51ccb1c734d869a1d569ab82ff889451f0a`
  - Computed as: `cd evals/outcome/tasks-heldout6 && find . -type f ! -name BRIEF.md ! -name '*.sha256' | LC_ALL=C sort | xargs sha256sum | sha256sum`

## The skill text under test

| Skill | Version | Skill folder hash |
|---|---|---|
| research-brief | 3.2.0 | `7726e45b8a1a5014e7479e5517f2ca51d507bab1e34bba1645e2393e1c8fdbf7` |

The hash is the skill-folder hash the eval tool records in every run file.

## The plan

- The skill is run once on this set: 3 runs per task, with and without the skill, both generated fresh by Sonnet subagents, one blind Opus judge subagent per task. Every answer is checked for being filed under the wrong task before judging.
- **Claim tested: uplift.** The lower end of the task-clustered bootstrap 95% interval of the win rate, ties left out, is above 0.5.
- If it does not show uplift, the README says so. The claim CI holds it to on this set is then `no-harm` only if it passed the quality checks at least as often as plain Claude, its win rate is at least 0.4 and it won at least as many verdicts as it lost. Otherwise it is `reported`, which is no claim.
- This is 5 tasks, so the interval will be wide. A result that is ahead but not uplift is reported as not proven.
- The skill is also re-run on blind set 5 and on the development set, because the gate needs runs on the current text. Neither is a blind test of 3.2.0. Whatever the blind set 5 re-run shows, research-brief's claim on blind set 5 stays `reported`.
- The task writer set each task's length check from its own idea of a tight answer, without knowing the skill's limits. Longer briefs may fail those checks more often. The checks will not be changed.
- No skill is edited after this run in this release. If a check in a task turns out to be wrong, the fix and the before and after results will both be published.

## Notes added after the run (10 December 2026)

Nothing above this heading has been changed since it was committed in 2884911.

- **The result.** Uplift was not shown: 32 wins, 20 losses, 32 ties, interval 0.458 to 0.804. Quality checks passed 63 of 75 with the skill and 63 of 75 without. By the rule above the claim is `no-harm`. The run file is `evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json`. No answer was filed under the wrong task, and no check was changed.
- **What the writer's folder held.** "A copy of the project with the `skills` folder removed" was a folder holding the tool's source code, the three existing task folders, a stand-in skill and the brief, with a link to the real repository's dependencies folder. It had no git history, no run files and none of the project's documents.
- **One answer broke the skill's own ceiling.** Asked for a "deep dive", one of the 15 with-skill answers ran to 1,191 words with a claims table.

