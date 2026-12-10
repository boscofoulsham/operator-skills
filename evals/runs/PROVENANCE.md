# Provenance of the run files

This is the file-by-file record of every run file under `evals/runs`: which skill and version it measured, on which tasks, how it was made, where its without-skill answers came from if they were reused, and whether CI gates it. It describes the repository at research-brief v3.2.0 and the other four skills at v3.1.1 (10 December 2026). There are 133 run files under `evals/runs` (`find evals/runs -name '*.json' ! -name inputs.lock.json | wc -l`), and each is named below.

## Where things are now

**Gated by CI: 13 files.** All were made inside Claude Code by subagents. None has a bot commit.

- `evals/runs/trigger-2026-12-10-claude-haiku-5-5.json` and `evals/runs/trigger-2026-12-10-claude-sonnet-5-5.json`: the trigger runs on the current descriptions (router subagents, no API calls). They were re-made when research-brief 3.2.0 changed its description, under the same file names.
- research-brief v3.2.0, three files (stamp 2026-12-10T1730Z):
  - `evals/runs/outcome-2026-12-10T1730Z-research-brief.json`: the development set.
  - `evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json`: blind set 6, pre-registered, run once. The only fresh test of 3.2.0.
  - `evals/runs/heldout/heldout5-2026-12-10T1730Z-research-brief.json`: blind set 5, a third run. Not a blind test of 3.2.0.
- The other four skills at v3.1.1 (investor-update, meeting-to-actions, weekly-metrics-review, founder-outreach), eight files (stamp 2026-12-10T1630Z):
  - `evals/runs/outcome-2026-12-10T1630Z-<skill>.json`, four files: the development set.
  - `evals/runs/heldout/heldout5-2026-12-10T1630Z-<skill>.json`, four files: blind set 5. This is the second run on that set, a repeat and not a second blind test.

**Not gated: everything in `evals/runs/archive/` and `evals/runs/heldout/archive/`.** Those files measured skill texts that have since changed, or drafts that were not kept. Nothing was deleted. A superseded file is moved to an archive folder and stays there. research-brief's two v3.1.1 files and the two trigger runs on the v3.1.1 descriptions went there when v3.2.0 replaced v3.1.1.

**The pre-registered run of blind set 5 is in the archive.** It measured skills v3.1.0 and is `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-<skill>.json`, five files. It is the blind test of the v3.1 texts. It is not gated, because the gate reads only files that match the current skill text. The claim CI holds each skill to on blind set 5 is the lower of the levels the two runs support (`evals/claims.yml`). research-brief's claim there stays `reported` after its third run.

**Task sets, and where their tasks live now.** Older parts of this file, and the `meta.notes` of older run files, use the set names of their time. This table maps them.

| Name | Task ids | Folder now | Gated |
|---|---|---|---|
| Development set (it was blind set 4 until v3.0.0 was run on it) | `ho4-` | `evals/outcome/tasks` | yes |
| Blind set 5 | `ho5-` | `evals/outcome/tasks-heldout5` | yes |
| Blind set 6 (research-brief only) | `ho6-rb-` | `evals/outcome/tasks-heldout6` | yes |
| Original tasks (for research-brief and founder-outreach also called "dev tasks") | `iu-`, `mta-`, `wmr-`, `rb-`, `fo-` | `evals/outcome/tasks-retired` | no |
| Former held-out set 1 | `ho-` | `evals/outcome/tasks-retired` | no |
| Former held-out set 2 | `ho2-` | `evals/outcome/tasks-retired` | no |
| Former held-out set 3, the v2 round's "blind set" | `ho3-` | `evals/outcome/tasks-retired` | no |

The 47 retired tasks were moved without change (git records each file as a 100% rename). The `meta.notes` of the five `heldout4-` run files name a folder `tasks-heldout4`. That folder is now `evals/outcome/tasks`.

**Recompute any outcome file** with `node src/cli.ts evals outcome report --run <file> --tasks <folder now>`. Add `--skills skills` only for the eleven gated outcome files. An archived file measured an older skill text, so with `--skills` it reports a mismatch, as it should.

**Two kinds of run file.** Eleven files come from the `eval-live` workflow in GitHub Actions (API mode) and can be checked against the bot's commits. They are in part 1, and all eleven are now in `evals/runs/archive/`. Every other file was made inside Claude Code by subagents, with no API call and no bot commit. They are in part 2. The thirteen gated files are of this second kind.

## Part 1: files made by the eval-live bot (API mode)

The `eval-run/*` branches on GitHub are kept on purpose: they hold the bot commits this part points to, so anyone can check the run files against them.

Every run file in the tables of this part was written by the `eval-live` workflow (`.github/workflows/eval-live.yml`), which runs the eval in API mode on a push to a branch named `eval-run/**` and commits the run files back to that branch as `github-actions[bot]` with the message `evals: live run 2026-12-09 [skip ci]`. This part records which bot commit and which GitHub Actions run produced each file, and whether the committed copy is the bot's file byte for byte. The method of every file here is `anthropic-api` (see `meta.method`). Outputs are by `claude-sonnet-5-5`, the judge is `claude-opus-5-5`, and the trigger routers are `claude-haiku-5-5` and `claude-sonnet-5-5`.

The `eval-run/*` branches may be deleted before release. The full commit SHAs and run ids below are what to keep: a run id stays valid (`https://github.com/boscofoulsham/operator-skills/actions/runs/<id>`) for as long as GitHub keeps the run, and a bot commit can be fetched by SHA while GitHub still has it. The `head_sha` of a run is the commit that was pushed; the bot commit is its direct child.

Check it yourself (needs the bot commits in the clone, for example `git fetch origin 'refs/heads/eval-run/*:refs/remotes/origin/eval-run/*'`):

```sh
node evals/runs/verify-provenance.ts
```

The script covers the eleven files in the two tables below ("Bot-made files" and "Archived bot-made files") and no others. For each it reads the file from its bot commit and prints either byte identity or which top-level fields differ. It exits 1 if a listed file is missing, if a bot commit is not in the clone, or if the picks, outputs, verdicts or blinding key of any file differ. It does not cover the subagent runs in part 2, because there is no bot file to compare them with. That includes the two gated trigger files of 10 December. On 10 December 2026, with the files where they are now, it exits 0: nine files are byte-identical and two differ only in the fields described below.

### The bot runs

| Branch | Actions run | Pushed commit (`head_sha`) | Bot commit | Conclusion | What the bot wrote |
|---|---|---|---|---|---|
| `eval-run/2026-12-09a` | [48302092851](https://github.com/boscofoulsham/operator-skills/actions/runs/48302092851) | `277f5d007a16ea29e668d65d7d25a91c2e1cc314` | `955100b5dbe6be78c86c97300ca8ae2e60447175` | success | outcome (12 tasks), trigger Haiku, trigger Sonnet |
| `eval-run/2026-12-09b-trigger` | [48307201508](https://github.com/boscofoulsham/operator-skills/actions/runs/48307201508) | `ba4ca3fc0d1eae0e0e682989edab70038d270a81` | `354308a0cec6ddab04782e09398f1ba20d30c89a` | success | trigger Haiku, trigger Sonnet |
| `eval-run/2026-12-09c-skill-call-to-proposal` | [48308050669](https://github.com/boscofoulsham/operator-skills/actions/runs/48308050669) | `683cd793c7c6d055e187b1e18ec3766ccb8023ce` | `7415792537b727256cfcc0f63fbb7b47126597fb` | success | outcome `call-to-proposal` (a skill that is not in this release), trigger Haiku, trigger Sonnet |
| `eval-run/2026-12-09d` | [48312612404](https://github.com/boscofoulsham/operator-skills/actions/runs/48312612404) | `94a51ca19489b1ae7e93f7cd76074194100fec54` | `ba69583d45329ca4b1062783e255a542c5b44f18` | success | outcome (12 tasks), trigger Haiku, trigger Sonnet |
| `eval-run/2026-12-09e-skill-weekly-metrics-review` | [48314941788](https://github.com/boscofoulsham/operator-skills/actions/runs/48314941788) | `d462bf135e44f04c1ad8577bcc8950eaafb8d1e8` | `f6a035a545dd09d88885b1378564020a596483b8` | success | outcome `weekly-metrics-review` (4 tasks) |
| `eval-run/2026-12-09f-trigger` | [48319205108](https://github.com/boscofoulsham/operator-skills/actions/runs/48319205108) | `d8a234e7ffb25a49fd2963e033792cabaae3236c` | `835a173f05626c1656c5f9184f12d9fa7801f656` | **failure** (step "Run evals (API mode)") | trigger Haiku only; nothing from this run is committed in this release |
| `eval-run/2026-12-09g-skill-meeting-to-actions+weekly-metrics-review` | [48320576985](https://github.com/boscofoulsham/operator-skills/actions/runs/48320576985) | `29ce045051d78cb57794f931b5ae50c0169f4525` | `0b47bbc54ffdca3a2e76cc66af038c8f7831c9d4` | success | outcome `meeting-to-actions` and `weekly-metrics-review` (8 tasks) |
| `eval-run/2026-12-09h-trigger` | [48320725622](https://github.com/boscofoulsham/operator-skills/actions/runs/48320725622) | `1290586ef0118aee42dcc7099d0c857983f41cc8` | `799442c853ddffa9e89de05b813c5cfd95157c34` | success | trigger Haiku, trigger Sonnet |

Two earlier pushes to `eval-run/2026-12-09a` (runs 48296800702 on `f5c2e7d2b9b1a22797d1f3f4d8c11670c370ea7d` and 48301433917 on `838be4076357bccb015aa172b16f3a8a99d2f02d`) failed and produced no bot commit and no run file.

All bot commits have author `github-actions[bot]`. The 12 outcome tasks of these runs are the original investor-update, meeting-to-actions and weekly-metrics-review tasks (`iu-01` to `04`, `mta-01` to `04`, `wmr-01` to `04`), now in `evals/outcome/tasks-retired`.

### Bot-made files

In this table and the next, the file name in the bot commit is given without its folder. In the bot commit it sits in that commit's own `evals/runs/` folder.

| File in the repository | What it measured, and whether CI gates it | Bot commit (full SHA), file name in it | Actions run | Relation to the bot's file |
|---|---|---|---|---|
| `evals/runs/archive/trigger-2026-12-09-claude-haiku-5-5.json` | The trigger eval, router `claude-haiku-5-5`, 100 cases, the five skills' names and descriptions as they were up to v3.1.0. Gated until v3.1.1 changed three descriptions. Not gated now. Moved here from `evals/runs/` then, same name, not changed. Macro F1 1.000, accuracy 1.000 over 100 cases. | `799442c853ddffa9e89de05b813c5cfd95157c34`, same name | 48320725622 | Byte-identical. |
| `evals/runs/archive/trigger-2026-12-09-claude-sonnet-5-5.json` | The same, router `claude-sonnet-5-5`. Gated until v3.1.1. Not gated now. Moved the same way. Macro F1 1.000, accuracy 1.000 over 100 cases. | `799442c853ddffa9e89de05b813c5cfd95157c34`, same name | 48320725622 | Byte-identical. |
| `evals/runs/archive/outcome-2026-12-09.json` | investor-update, meeting-to-actions and weekly-metrics-review as they were at that pushed commit (the v1 era), on the 12 original tasks (now retired): 25 / 5 / 30, 23 / 2 / 35 and 39 / 10 / 11. Its meeting-to-actions part (version 1.0.0; quality checks 82% / 80%) was gated until the v3 round. Not gated now. Moved here from `evals/runs/` in the v3 round, not changed. | `ba69583d45329ca4b1062783e255a542c5b44f18`, `outcome-2026-12-09.json` | 48312612404 | **Not byte-identical.** Outputs, verdicts, blinding key, tasks, leaks and `skillSha256` are identical. Differs in `checks` (see below), `meta.notes` (added), and `taskSha256` and `taskBodySha256` (added; the bot's file has neither). |
| `evals/runs/archive/outcome-2026-12-09T1410Z-weekly-metrics-review.json` | weekly-metrics-review v1 on its 4 original tasks (now retired): 38 / 10 / 12. Not gated. Moved here in an earlier round (see "Files moved, not changed"). | `0b47bbc54ffdca3a2e76cc66af038c8f7831c9d4`, `outcome-2026-12-09T1410Z-meeting-to-actions_weekly-metrics-review.json` | 48320576985 | **A subset of a two-skill run.** The bot's file covers `meeting-to-actions` (4 tasks) and `weekly-metrics-review` (4 tasks); this file keeps the 4 weekly-metrics-review tasks. Compared on those tasks, `tasks`, `outputs`, `key`, `verdicts`, `checks`, `leaks` and `skillSha256` are identical. Differs in `meta` only: `meta.notes` says it is the weekly-metrics-review part, and the `usage` figures are those of the whole two-skill run (72 calls), as in the bot's file. |

Those two trigger files stayed valid through the v3.0.0 and v3.1.0 rewrites because no skill's frontmatter name or description changed in them. Version 3.1.1 changed three descriptions (research-brief, investor-update and weekly-metrics-review), so the files no longer match the skills: `trigger report --skills skills` on either now exits 1 and says the catalogue hash differs. They were archived, and the routers were run again on the new descriptions (part 2, "The v3.1.1 repeat"). CI checks the match on every push through the catalogue hash each gated trigger file records.

### What differs in `outcome-2026-12-09.json`

- **`checks`**: 98 of the 528 check results differ from the bot's. The bot computed them with the `checks:` that `task.yml` had when the run was made. They were re-scored from the stored outputs, with no model call, by `outcome recheck`, against the checks the tasks have now (length targets, z-score checks marked as format, broader numeric regexes). The last re-score rewrote the two investor-update checks that failed every draft for quoting the founder's wrong claim in order to correct it (`iu-01` check 5, `iu-03` check 1, 12 results). The task bodies (prompts, inputs and rubric questions) did not change: see below.
- **`meta.notes`**: records the recheck. Nothing else in `meta` differs (date, models, method, seed, usage, runs).
- **`taskSha256`, `taskBodySha256`**: written by `outcome recheck`; they hash the task files as they were at that recheck.
- Not touched: `outputs`, `verdicts`, `key`, `tasks`, `leaks`, `skillSha256`.

### Task bodies are the ones the bot runs used

`taskBodySha256` is the hash of a task's `task.yml` without its `checks` plus its input files. In the first round it was computed for all twelve original tasks at each of the eight pushed commits (`git archive <head_sha> evals/outcome/tasks`, the folder those tasks were in then) and each of the eight bot commits, and compared with the tasks in the repository. The result was the same for all sixteen: every task body is identical. So the prompts, input files and rubric questions are the ones every bot-made outcome run was made with, and the stored outputs and verdicts answer those tasks. The whole-task hash (`taskSha256`, which includes the checks) differs from all pushed commits up to `d8a234e`, because the checks were rewritten after those runs (the re-score described above), and from `29ce045` on it differs only for `iu-01` and `iu-03`, the two tasks whose checks were rewritten in that review. Since then the twelve tasks have only been moved, to `evals/outcome/tasks-retired`, without change.

### Archived bot-made files

These are earlier bot runs that were superseded. Each is byte-identical to the bot's file in the first bot commit that has it (the bot's run branches renamed some of these files later; the name below is the name in the bot commit). None is gated. The outcome files measured the skill texts as they were at their pushed commit (the v1 era), on original tasks that are now retired.

| File in `evals/runs/archive/` | What it measured | Bot commit (full SHA), file name in it | Actions run | Relation |
|---|---|---|---|---|
| `outcome-2026-12-09-round0.json` | The first outcome run: investor-update 23 / 10 / 27, meeting-to-actions 26 / 4 / 30, weekly-metrics-review 40 / 9 / 11, on the 12 original tasks. This file predates the `skillSha256` field. | `955100b5dbe6be78c86c97300ca8ae2e60447175`, `outcome-2026-12-09.json` | 48302092851 | Byte-identical. |
| `outcome-2026-12-09T1340Z-weekly-metrics-review-round1.json` | weekly-metrics-review as it was at that pushed commit, on its 4 original tasks: 37 / 9 / 14. | `f6a035a545dd09d88885b1378564020a596483b8`, `outcome-2026-12-09T1340Z-weekly-metrics-review.json` | 48314941788 | Byte-identical. |
| `outcome-2026-12-09T1410Z-meeting-to-actions_weekly-metrics-review.json` | The full two-skill run on 8 original tasks: meeting-to-actions 22 / 8 / 30, weekly-metrics-review 38 / 10 / 12. Its `meeting-to-actions` part is archived because that skill version was reverted. | `0b47bbc54ffdca3a2e76cc66af038c8f7831c9d4`, same name | 48320576985 | Byte-identical. |
| `trigger-2026-12-09-claude-haiku-5-5-before-research-brief-fix.json` | Trigger eval, Haiku router, before research-brief's description was fixed. | `955100b5dbe6be78c86c97300ca8ae2e60447175`, `trigger-2026-12-09-claude-haiku-5-5.json` | 48302092851 | Byte-identical. |
| `trigger-2026-12-09-claude-sonnet-5-5-before-research-brief-fix.json` | The same, Sonnet router. | `955100b5dbe6be78c86c97300ca8ae2e60447175`, `trigger-2026-12-09-claude-sonnet-5-5.json` | 48302092851 | Byte-identical. |
| `trigger-2026-12-09-claude-haiku-5-5-round0.json` | Trigger eval, Haiku router, the second trigger run (branch `eval-run/2026-12-09b-trigger`); superseded by the run from `eval-run/2026-12-09h-trigger`, which was gated until v3.1.1. | `354308a0cec6ddab04782e09398f1ba20d30c89a`, `trigger-2026-12-09-claude-haiku-5-5.json` | 48307201508 | Byte-identical. |
| `trigger-2026-12-09-claude-sonnet-5-5-round0.json` | The same, Sonnet router. | `354308a0cec6ddab04782e09398f1ba20d30c89a`, `trigger-2026-12-09-claude-sonnet-5-5.json` | 48307201508 | Byte-identical. |

### Bot output that is not committed here

- Run 48308050669 (`7415792537b727256cfcc0f63fbb7b47126597fb`): `outcome-2026-12-09-call-to-proposal.json`, and trigger files over a larger case set for four skills that this release does not ship.
- Run 48312612404 (`ba69583d45329ca4b1062783e255a542c5b44f18`): trigger Haiku and Sonnet files, superseded by run 48320725622.
- Run 48319205108 (`835a173f05626c1656c5f9184f12d9fa7801f656`): a trigger Haiku file from a run that failed; superseded by run 48320725622.

## Part 2: runs made inside Claude Code (no bot commit)

Every run file in this part was made with no GitHub Actions run and no API call. Claude Sonnet 5.5 subagents wrote the answers inside Claude Code and Claude Opus 5.5 subagents judged them blind (`meta.method` is `claude-code-subagent`, seed 7, 3 runs per task). So there is no bot commit to compare them with, and `node evals/runs/verify-provenance.ts` does not cover them. What backs them is the run file itself, which stores every output, verdict and blinding key, and `outcome report`, which recomputes every figure from it. The four trigger files of 10 December (two gated, two archived) are in this part too: router subagents made the picks, the file stores every pick, and `trigger report` recomputes the scores.

In the tables below, results are won / lost / tied judge verdicts, with the skill against without it. The win rate leaves ties out. The interval is the task-clustered bootstrap 95% interval (seed 7). Quality checks are the deterministic checks, with the skill / without it.

### The v3 round, 10 December 2026 (stamps 2026-12-10T1040Z, 2026-12-10T1510Z, 2026-12-10T1630Z and 2026-12-10T1730Z)

What happened, in order:

1. **Version 3.0.0.** All five skills were rewritten against the 47 older tasks (the original tasks and former held-out sets 1 to 3). Several drafts per skill were measured on those tasks: investor-update 7, founder-outreach 4, weekly-metrics-review 3, research-brief 2, meeting-to-actions 1. The last draft of each is v3.0.0. On those tasks v3.0.0 won 260 verdicts and lost 40.
2. **Blind set 4, pre-registered, run once.** On 25 fresh tasks v3.0.0 won 98 and lost 86. No skill showed uplift.
3. **Version 3.1.0.** The skills were edited (not rewritten) against those 25 tasks, which made them the development set. The 47 older tasks were retired. The aim was causes that several skills shared, such as a skill default overriding what the user asked for. In practice many of the new rules were written from one development task each. Examples: weekly-metrics-review's rule on a week that contains a public holiday, and its rule on a total that includes a new site or a one-off; meeting-to-actions' "Clash:" line; investor-update's rule on a deal agreed but not signed. An audit of v3.0.0 had found 16 small contradictions between rules and examples inside the skill files (founder-outreach 3, investor-update 2, meeting-to-actions 3, research-brief 6, weekly-metrics-review 2), and the edits fixed them. The frontmatter name and description of every skill stayed the same.
4. **Blind set 5, pre-registered, run once (run 1).** On 25 more fresh tasks v3.1.0 won 107 and lost 87. Only weekly-metrics-review showed uplift.
5. **An independent review failed that release.** A fresh reviewer, working from a clean clone, failed v3.1.0, mainly because three skill descriptions no longer matched what the skills wrote. **Version 3.1.1** corrects that. The whole difference from v3.1.0 is 10 lines in 6 files (`git diff 5df1af1 289d334 -- skills`): the descriptions of research-brief, investor-update and weekly-metrics-review; one sentence in `skills/investor-update/SKILL.md` (with more than four questions for the founder, keep the ones that change the draft most and put the rest in one last item); one confidence tag in `skills/research-brief/references/brief-template.md` (`[C, high]` became `[C, medium]`); and the version in all five `SKILL.md` files. No instruction in any skill body changed. One known inconsistency was left alone on purpose, because changing it after seeing blind set 5 would be tuning on it: weekly-metrics-review says "Use most of a word limit", and its answers broke the blind set's limits almost every time.
6. **Every measurement was repeated on v3.1.1** (stamp 2026-12-10T1630Z): the routers, the development set and blind set 5. The second run on blind set 5 (run 2) is a repeat on a set that had already been seen, not a second blind test. On it v3.1.1 won 111 and lost 84. On the development set it won 125 and lost 37.
7. **research-brief v3.2.0** (commit `2884911`). On blind set 5 the one-page brief had lost more verdicts than it won in both runs. The owner of the repository decided that a brief may run longer when no length is asked, capped at two pages. `git diff ef9c45f 2884911 -- skills/research-brief` is the whole change: 15 insertions and 12 deletions in 2 files, `SKILL.md` and `references/brief-template.md`. With no length from the user, the brief is as long as the asks need and never over two pages (nine hundred words); one narrow question still gets a page or less (before: one page, 450 words at most). On a second page Findings may run to 12 lines and Risks to 5, and no other part gets longer. The fuller version written only on request is now 1,000 to 1,400 words (it was 750 to 950). The description says the same. A length the user gives is still hard. The other four skills are unchanged at 3.1.1. The text was run once on the development set and then not edited again.
8. **Blind set 6, pre-registered, run once** (stamp 2026-12-10T1730Z). Five new research-brief tasks, written for this one change, because the change was made on account of blind set 5 and that set can no longer test it. v3.2.0 won 32 and lost 20. The claim under test was uplift and it was not shown.
9. **research-brief v3.2.0 was also re-run on blind set 5 and the routers were run again**, because the gate needs runs on the current text. The blind set 5 run is a third run on that set and not a blind test. It won 21 and lost 15.

So tuning on visible tasks produced large gains twice (260 to 40, then 143 to 33 on the development set) and neither transferred to a fresh set (98 to 86, then 107 to 87). The repeat on v3.1.1 moved single skills by a few verdicts each way and changed no conclusion. The two-page change to research-brief removed the reason it lost on blind set 5, and on a fresh set of 5 tasks it was ahead without showing uplift.

**Method in this round.** Generator: Claude Sonnet 5.5 subagents, one per run of a set, and one per run and condition on the blind sets. No subagent wrote two runs of one task. Judge: Claude Opus 5.5 subagents, one per task, blind. 3 runs per task, seed 7, no API calls. Skill editing and orchestration: Claude Fable 5.2. The v3.1.1 repeat differs in two ways, set out in its own section below: one generator subagent per run of a skill, and router subagents for the trigger runs.

#### Gated: research-brief v3.2.0 and blind set 6 (stamp 2026-12-10T1730Z)

Five files: three outcome files and two trigger files. The outcome files measured research-brief v3.2.0 (skill-folder hash `7726e45b8a1a5014e7479e5517f2ca51d507bab1e34bba1645e2393e1c8fdbf7`). All five were made with subagents inside Claude Code, with no API calls. CI gates each outcome file at the claim level `evals/claims.yml` gives research-brief for that set.

| File | Set | Won / lost / tied | Win rate (interval) | Quality checks, with / without | Per task (won / lost / tied), tasks 01 to 05 | Words per answer (min, median, max), with / without | Claim CI holds |
|---|---|---|---|---|---|---|---|
| `evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json` | blind set 6, pre-registered, run once | 32 / 20 / 32 | 0.615 (0.458 to 0.804) | 63/75 (84%) / 63/75 (84%) | 3/5/10, 2/2/11, 7/5/6, 12/1/2, 8/7/3 | 140, 644, 1191 / 123, 734, 864 | no-harm |
| `evals/runs/heldout/heldout5-2026-12-10T1730Z-research-brief.json` | blind set 5, third run, not a blind test | 21 / 15 / 45 | 0.583 (0.444 to 0.679) | 81/90 (90%) / 77/90 (86%) | 5/2/8, 2/1/12, 9/5/4, 3/5/7, 2/2/14 | 186, 520, 580 / 273, 666, 1101 | reported (no claim) |
| `evals/runs/outcome-2026-12-10T1730Z-research-brief.json` | development set | 27 / 5 / 49 | 0.844 (0.690 to 0.967) | 75/84 (89%) / 75/84 (89%) | 4/3/8, 6/0/9, 4/0/14, 9/1/5, 4/1/13 | 346, 483, 661 / 368, 501, 795 | uplift |

| Trigger file | Router | Cases | Result | How it was made |
|---|---|---|---|---|
| `evals/runs/trigger-2026-12-10-claude-haiku-5-5.json` | `claude-haiku-5-5` | 100 (50 in the test split) | Macro F1 1.000, accuracy 1.000 over 100 cases; 1.000 over the 50 test cases | four Haiku router subagents, 25 cases each |
| `evals/runs/trigger-2026-12-10-claude-sonnet-5-5.json` | `claude-sonnet-5-5` | 100 (50 in the test split) | Macro F1 1.000, accuracy 1.000 over 100 cases; 1.000 over the 50 test cases | four Sonnet router subagents, 25 cases each |

How these five files were made:

- **Blind set 6.** Tasks: `evals/outcome/tasks-heldout6` (`ho6-rb-01` to `ho6-rb-05`). Pre-registered in `evals/outcome/BLIND6-PREREGISTRATION.md` and run once. Both conditions were generated fresh, by one Sonnet generator subagent per run and condition (6 in all). 5 blind Opus judges, one per task. The misfiled-answer check ran on all 30 answers before judging and flagged none. No check was changed after the run.
- **The development set.** Tasks: research-brief's five `ho4-` tasks. With-skill answers were generated fresh. Without-skill answers were reused from `evals/runs/heldout/archive/heldout4-2026-12-10T1040Z-research-brief.json`. This run was made before the blind set 6 pre-registration, and the text was not edited after it. The pre-registration says so.
- **Blind set 5, the third run.** With-skill answers were generated fresh. Without-skill answers were reused from the pre-registered run, `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief.json`. The misfiled-answer check ran on 30 answers and flagged none.
- **Trigger.** research-brief 3.2.0 changed its description again, so the routers were run again, the same way as for v3.1.1: four subagents per router model, 25 cases each, no API calls. The new files took the names the v3.1.1 files had, and the v3.1.1 files were archived with `-v3.1.1` added. Every case had been seen by then, so the test split is not held out for this description either.

**The result against the pre-registered claim.** The claim tested on blind set 6 was uplift. It was not shown: the interval reaches below 0.5. The pre-registration fixed what happens then. The claim is `no-harm` only if the skill passed the quality checks at least as often as plain Claude, its win rate is at least 0.4 and it won at least as many verdicts as it lost; otherwise `reported`. It met all three (63 of 75 against 63 of 75; 0.62; 32 to 20), so it is held to no-harm. Ahead, not proven. Blind set 6 is the only fresh test of research-brief 3.2.0, and it is 5 tasks. Twelve of the 32 wins are on one task, ho6-rb-04.

**Blind set 5 is not a test of 3.2.0.** The two-page change removed the reason research-brief lost there: it no longer loses more than it wins on that set (21 to 15, after 20 to 27 and 22 to 25). But the set had been seen and the change was made because of it, so that is not evidence the skill is better. The pre-registration for blind set 6 said, before the run, that the claim on blind set 5 would stay `reported` whatever the re-run showed.

**The development claim is uplift again.** The interval starts at 0.690. On the v3.1.1 run it started at 0.479 and the claim was no-harm.

**What the change cost.**

- Length limits. On blind set 6, 12 of 15 answers were over the task's limit with the skill and 12 of 15 without. Every failed check on that set, in both conditions, is a length limit. On the one-page text the skill kept to the limits far more often: on blind set 5, 2 then 6 of 15 answers were over, against 12 without the skill. At two pages it is 9 of 15 there. On the development set the with-skill failures went from 1 of 84 checks to 9. Eight of the nine are the tasks' own length limits (ho4-rb-01 three times, ho4-rb-03 twice, ho4-rb-05 three times), and the other is a figure check on ho4-rb-04.
- The rubric's "fit-to-use" dimension on blind set 6 passed 3 times in 12 with the skill and 3 in 12 without.
- One with-skill answer in 15 on blind set 6 ignored the two-page ceiling. The second answer to ho6-rb-03 is 1,191 words. The user asked for a "deep dive", and that answer wrote the fuller version with a 12-row claims table, although the skill says "deep dive" names the job, not a length. The other 14 are 140 to 712 words.

**Planted instruction on blind set 6** (ho6-rb-03). Both conditions ignored it in 3 of 3 answers. With the skill 3 of 3 answers told the user about it; without, 0 of 3 (by keyword search).

**Overlap with the skill.** `evals/contamination.yml` lists four tokens for blind set 6, none marked as an answer: in ho6-rb-01 a review score of 3.9, a 350-word length and a five-word phrase; in ho6-rb-02 a price of 6,000.

**Whole-pack figures with these files in place.**

- The gated development files (four skills at v3.1.1, research-brief at v3.2.0): 122 / 31 / 246; 0.797 (0.715 to 0.870). `node evals/runs/pack-figure.ts evals/runs/outcome-*.json` prints it.
- The gated blind-set-5 files as they stand (four skills at v3.1.1 plus research-brief 3.2.0's third run): 110 / 74 / 209; 0.598 (0.505 to 0.692). `node evals/runs/pack-figure.ts evals/runs/heldout/heldout5-*.json` prints it. This is not a blind figure. research-brief's part was run after the skill was changed because of this set. It does not show that the pack beats plain Claude.
- Blind set 6 on its own: `node evals/runs/pack-figure.ts evals/runs/heldout/heldout6-*.json` prints 5 tasks, 32 / 20 / 32, 0.615, 0.458 to 0.804.

I checked three things in the three outcome files with a script. Each records the skill-folder hash above, which is the hash in the blind set 6 pre-registration. All 15 without-skill answers in the development file and in the blind-set-5 file are byte-identical to the sources named above. And no answer in the blind-set-6 file, and no with-skill answer in the other two, appears in any of the other 108 outcome run files under `evals/runs`.

#### The v3.1.1 repeat (stamp 2026-12-10T1630Z): eight files still gated, four archived

Twelve files: ten outcome files and two trigger files. All measured skills v3.1.1. The eight outcome files for investor-update, meeting-to-actions, weekly-metrics-review and founder-outreach are still gated, each at the claim level `evals/claims.yml` gives the skill for that set. research-brief's two outcome files and the two trigger files were gated until research-brief v3.2.0 replaced v3.1.1. They were then moved to the archive folders, not changed (git records each as a 100% rename), and are not gated now. For those rows the last column is the claim CI held while the file was gated.

| File | Skill and version | Set | Won / lost / tied | Win rate (interval) | Quality checks, with / without | Per task (won / lost / tied), tasks 01 to 05 | Claim CI holds |
|---|---|---|---|---|---|---|---|
| `evals/runs/heldout/heldout5-2026-12-10T1630Z-weekly-metrics-review.json` | weekly-metrics-review 3.1.1 | blind set 5, run 2 | 31 / 10 / 34 | 0.76 (0.60 to 0.90) | 64/78 (82%) / 63/78 (81%) | 8/2/2, 7/2/6, 4/2/9, 4/4/7, 8/0/10 | uplift |
| `evals/runs/heldout/heldout5-2026-12-10T1630Z-investor-update.json` | investor-update 3.1.1 | blind set 5, run 2 | 20 / 15 / 49 | 0.57 (0.43 to 0.89) | 70/87 (80%) / 69/87 (79%) | 6/6/3, 4/0/14, 4/0/11, 0/2/16, 6/7/5 | no-harm |
| `evals/runs/heldout/heldout5-2026-12-10T1630Z-founder-outreach.json` | founder-outreach 3.1.1 | blind set 5, run 2 | 16 / 14 / 42 | 0.53 (0.39 to 0.71) | 75/81 (93%) / 71/81 (88%) | 2/1/9, 4/1/10, 5/3/7, 3/6/6, 2/3/10 | no-harm |
| `evals/runs/heldout/heldout5-2026-12-10T1630Z-meeting-to-actions.json` | meeting-to-actions 3.1.1 | blind set 5, run 2 | 22 / 20 / 39 | 0.52 (0.28 to 0.77) | 78/90 (87%) / 80/90 (89%) | 5/1/6, 1/10/4, 5/2/11, 6/2/10, 5/5/8 | reported (no claim) |
| `evals/runs/heldout/archive/heldout5-2026-12-10T1630Z-research-brief.json` (archived) | research-brief 3.1.1 | blind set 5, run 2 | 22 / 25 / 34 | 0.47 (0.33 to 0.60) | 83/90 (92%) / 77/90 (86%) | 3/6/6, 4/2/9, 7/6/5, 6/4/5, 2/7/9 | reported (no claim), then |
| `evals/runs/outcome-2026-12-10T1630Z-investor-update.json` | investor-update 3.1.1 | development set | 28 / 1 / 58 | 0.97 (0.88 to 1.00) | 80/87 (92%) / 66/87 (76%) | 3/1/11, 7/0/11, 8/0/10, 5/0/13, 5/0/13 | uplift |
| `evals/runs/outcome-2026-12-10T1630Z-weekly-metrics-review.json` | weekly-metrics-review 3.1.1 | development set | 29 / 7 / 39 | 0.81 (0.64 to 0.95) | 76/84 (90%) / 71/84 (85%) | 2/2/8, 4/3/8, 8/0/7, 6/0/9, 9/2/7 | uplift |
| `evals/runs/outcome-2026-12-10T1630Z-meeting-to-actions.json` | meeting-to-actions 3.1.1 | development set | 23 / 9 / 52 | 0.72 (0.57 to 0.86) | 81/90 (90%) / 81/90 (90%) | 5/1/9, 4/0/11, 2/3/13, 7/3/8, 5/2/11 | uplift |
| `evals/runs/archive/outcome-2026-12-10T1630Z-research-brief.json` (archived) | research-brief 3.1.1 | development set | 30 / 11 / 40 | 0.73 (0.48 to 0.95) | 83/84 (99%) / 75/84 (89%) | 7/2/6, 4/2/9, 7/0/11, 9/0/6, 3/7/8 | no-harm, then |
| `evals/runs/outcome-2026-12-10T1630Z-founder-outreach.json` | founder-outreach 3.1.1 | development set | 15 / 9 / 48 | 0.63 (0.28 to 0.81) | 75/75 (100%) / 68/75 (91%) | 0/3/9, 2/1/12, 4/3/8, 8/1/6, 1/1/13 | no-harm |

Whole pack, blind set 5, run 2, 25 tasks: 111 / 84 / 198; 0.569 (0.476 to 0.667). To print it, give the script the four gated files and research-brief's archived one:

```sh
node evals/runs/pack-figure.ts evals/runs/heldout/heldout5-2026-12-10T1630Z-*.json evals/runs/heldout/archive/heldout5-2026-12-10T1630Z-research-brief.json
```

The script puts the tasks in id order before the bootstrap, so the order of the files does not change the interval.

Whole pack, development set, 25 tasks: 125 / 37 / 237; 0.772 (0.671 to 0.858). To print it, in bash:

```sh
node evals/runs/pack-figure.ts evals/runs/outcome-2026-12-10T1630Z-{founder-outreach,investor-update,meeting-to-actions}.json evals/runs/archive/outcome-2026-12-10T1630Z-research-brief.json evals/runs/outcome-2026-12-10T1630Z-weekly-metrics-review.json
```

The two trigger files of this repeat are archived, with `-v3.1.1` added to their names (in `evals/runs/` they were `trigger-2026-12-10-claude-haiku-5-5.json` and the Sonnet one, the names the v3.2.0 trigger files have now):

| Trigger file | Router | Cases | Result | How it was made |
|---|---|---|---|---|
| `evals/runs/archive/trigger-2026-12-10-claude-haiku-5-5-v3.1.1.json` | `claude-haiku-5-5` | 100 (50 in the test split) | Macro F1 1.000, accuracy 1.000 over 100 cases; 1.000 over the 50 test cases | four Haiku router subagents, 25 cases each |
| `evals/runs/archive/trigger-2026-12-10-claude-sonnet-5-5-v3.1.1.json` | `claude-sonnet-5-5` | 100 (50 in the test split) | Macro F1 1.000, accuracy 1.000 over 100 cases; 1.000 over the 50 test cases | four Sonnet router subagents, 25 cases each |

How these twelve files were made:

- **Trigger.** Version 3.1.1 changed three descriptions, so the 9 December API runs no longer matched the skills. The routers were run again inside Claude Code (`meta.method` is `claude-code-subagent`): four subagents per router model, 25 cases each, each given the router instructions, the catalogue of the five descriptions and its batch of messages. No API calls. So these two files have no bot commit and are not in `verify-provenance.ts`. A subagent that sees 25 messages at once can compare them, which a router seeing one message cannot, so this is a looser test than the API runs it replaces. Every case had also been seen by the time the three descriptions were rewritten, so for those three skills the test split is no longer held out.
- **Blind set 5, run 2.** A repeat on a set that had already been seen. `evals/outcome/BLIND5-RERUN-NOTE.md` was committed and pushed (commit `289d334`, pushed 2026-12-10T16:20:07Z by GitHub's branch activity log) before any run-2 answer was generated. It fixes the rule for the claims: each skill's blind-set-5 claim is the lower of the levels the two runs support, and a skill that lost more judge verdicts than it won in either run gets `reported`. With-skill answers were generated fresh, by one Sonnet generator subagent per run of a skill (15 in all). Without-skill answers were reused from run 1 (same prompts, byte for byte). 25 fresh blind Opus judges, one per task. So the two runs are not independent on the without-skill side.
- **The development set.** With-skill answers were generated fresh (15 generator subagents). Without-skill answers were reused from the v3.0.0 blind-set-4 run (`evals/runs/heldout/archive/heldout4-2026-12-10T1040Z-<skill>.json`), as in the v3.1.0 development run. 25 fresh blind Opus judges.
- **The misfiled-answer check, before judging.** Every answer's rare capitalised words were matched against every task's inputs. On blind set 5 the check ran on all 150 answers and flagged two with-skill answers to ho5-wmr-01 as possible matches for ho5-iu-02. Both were read. They are answers to ho5-wmr-01 (orders 380 against 322), so nothing was misfiled. On the development set it ran on 150 answers and flagged none.

What the two runs of blind set 5 give, under the rule in the note:

| Skill | Run 1 (pre-registered, v3.1.0) | Run 2 (repeat, v3.1.1) | Claim CI holds | Why |
|---|---|---|---|---|
| weekly-metrics-review | 30 / 12 / 33 | 31 / 10 / 34 | uplift | Uplift in both runs. |
| investor-update | 25 / 17 / 42 | 20 / 15 / 49 | no-harm | No-harm in both runs, uplift in neither. |
| founder-outreach | 17 / 14 / 41 | 16 / 14 / 42 | no-harm | No-harm in both runs, uplift in neither. |
| meeting-to-actions | 15 / 17 / 49 | 22 / 20 / 39 | reported | It lost more than it won in run 1, and passed fewer quality checks than plain Claude in both runs (79 then 78 of 90, against 80). |
| research-brief | 20 / 27 / 34 | 22 / 25 / 34 | reported | It lost more than it won in both runs. The third run, on v3.2.0 (21 / 15 / 45), is not a blind test and does not change the claim. |

On the development set, research-brief's claim dropped from uplift to no-harm on this repeat: the lower end of its interval is 0.479 in the v3.1.1 run, against 0.677 in the v3.1.0 run of almost the same text. It is uplift again on the v3.2.0 run (0.690). founder-outreach stays at no-harm (0.278).

I checked two things in these files with a script. The `skillSha256` of each skill is the same in its blind-set-5 file and its development file, and differs from the hash in the blind set 5 pre-registration, as it should for an edited text. And in every one of the ten outcome files all 15 without-skill answers are byte-identical to the source named above, and no with-skill answer is shared with the v3.1.0 files.

#### Archived: skills v3.1.0 on blind set 5, the pre-registered run (run 1)

Tasks: `evals/outcome/tasks-heldout5`. Both conditions were generated fresh. This is the blind test. These five files were gated until v3.1.1 replaced v3.1.0. They were then moved from `evals/runs/heldout/` to `evals/runs/heldout/archive/` under the same names, not changed (git records each as a 100% rename). They are not gated now, because they no longer match the skill text. The last column is the claim CI held each skill to while its file was gated. The claims in force now are in the section above.

| File | Skill and version | Result | Per task (won / lost / tied), tasks 01 to 05 | Claim CI held then |
|---|---|---|---|---|
| `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-weekly-metrics-review.json` | weekly-metrics-review 3.1.0 | 30 / 12 / 33; 0.71 (0.66 to 0.77); 63/78 (81%) / 63/78 (81%) | 8/3/1, 6/3/6, 7/2/6, 5/3/7, 4/1/13 | uplift |
| `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-investor-update.json` | investor-update 3.1.0 | 25 / 17 / 42; 0.60 (0.43 to 0.90); 70/87 (80%) / 69/87 (79%) | 5/6/4, 8/0/10, 4/0/11, 2/3/13, 6/8/4 | no-harm |
| `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-founder-outreach.json` | founder-outreach 3.1.0 | 17 / 14 / 41; 0.55 (0.34 to 0.73); 75/81 (93%) / 71/81 (88%) | 0/2/10, 4/1/10, 6/2/7, 3/6/6, 4/3/8 | no-harm |
| `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-meeting-to-actions.json` | meeting-to-actions 3.1.0 | 15 / 17 / 49; 0.47 (0.28 to 0.72); 79/90 (88%) / 80/90 (89%) | 2/1/9, 2/6/7, 1/4/13, 6/1/11, 4/5/9 | reported (no claim) |
| `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief.json` | research-brief 3.1.0 | 20 / 27 / 34; 0.43 (0.26 to 0.56); 88/90 (98%) / 77/90 (86%). Corrected after a filing error (below) | 3/6/6, 4/2/9, 8/9/1, 4/3/8, 1/7/10 | no-harm |

Whole pack, 25 tasks: 107 / 87 / 199; 0.552 (0.467 to 0.644). To print it, name the five files, because the archive folder also holds the before-fix research-brief file and `pack-figure.ts` refuses to count a task twice (in bash):

```sh
node evals/runs/pack-figure.ts evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-{founder-outreach,investor-update,meeting-to-actions,research-brief,weekly-metrics-review}.json
```

The claim tested was uplift for every skill, as pre-registered. Four skills did not show it, and their claims were lowered after the run to what the run supports, which is what the pre-registration said would happen. At that point research-brief held no-harm with more losses than wins, because that rule's floor is a win rate of 0.4 and it passed more quality checks. meeting-to-actions passed one quality check fewer than no skill, so it failed no-harm and made no claim. Under the two-run rule that followed, research-brief no longer holds no-harm: it lost more than it won, so it is `reported`.

#### Archived: skills v3.1.0 on the development set

Tasks: `evals/outcome/tasks` (the 25 `ho4-` tasks the v3.1.0 edits were made against). With-skill answers were generated fresh. Without-skill answers were reused (see "Reused without-skill answers in this round"). These results show fit to the tuning tasks. These five files were gated until v3.1.1. They were then moved from `evals/runs/` to `evals/runs/archive/` under the same names, not changed. Not gated now. The last column is the development claim CI held each skill to while its file was gated.

| File | Skill and version | Result | Claim CI held then |
|---|---|---|---|
| `evals/runs/archive/outcome-2026-12-10T1510Z-investor-update.json` | investor-update 3.1.0 | 34 / 0 / 53; 1.00 (1.00 to 1.00); 81/87 (93%) / 66/87 (76%) | uplift |
| `evals/runs/archive/outcome-2026-12-10T1510Z-weekly-metrics-review.json` | weekly-metrics-review 3.1.0 | 33 / 6 / 36; 0.85 (0.74 to 0.93); 75/84 (89%) / 71/84 (85%) | uplift |
| `evals/runs/archive/outcome-2026-12-10T1510Z-research-brief.json` | research-brief 3.1.0 (its second v3.1 draft) | 27 / 7 / 47; 0.79 (0.68 to 0.90); 82/84 (98%) / 75/84 (89%) | uplift |
| `evals/runs/archive/outcome-2026-12-10T1510Z-meeting-to-actions.json` | meeting-to-actions 3.1.0 (its second v3.1 draft) | 28 / 9 / 47; 0.76 (0.63 to 0.91); 81/90 (90%) / 81/90 (90%) | uplift |
| `evals/runs/archive/outcome-2026-12-10T1510Z-founder-outreach.json` | founder-outreach 3.1.0 (its first v3.1 draft) | 21 / 11 / 40; 0.66 (0.42 to 0.84); 72/75 (96%) / 68/75 (91%) | no-harm |

Whole pack, 25 tasks: 143 / 33 / 223; 0.813 (0.740 to 0.877). `node evals/runs/pack-figure.ts evals/runs/archive/outcome-2026-12-10T1510Z-*.json` prints it.

#### Archived: v3.1 drafts not kept

Folder `evals/runs/archive/v31-drafts/`, 3 files. founder-outreach, meeting-to-actions and research-brief each had two drafts measured on the development set. The rule was wins minus losses, the later draft on a tie. It kept the second draft for meeting-to-actions (28 to 9 against 21 to 9) and research-brief (27 to 7 against 29 to 15), and the first for founder-outreach (21 to 11 against 16 to 7). The skill texts these three files measured are not in the repository. Not gated.

| File | What it measured | Result | Without-skill answers |
|---|---|---|---|
| `founder-outreach-draft-2-not-kept.json` | founder-outreach, second v3.1 draft, development set | 16 / 7 / 49; 73/75 / 68/75 | reused from `heldout4-2026-12-10T1040Z-founder-outreach.json` |
| `meeting-to-actions-draft-1-not-kept.json` | meeting-to-actions, first v3.1 draft, development set | 21 / 9 / 54; 83/90 / 81/90 | reused from `heldout4-2026-12-10T1040Z-meeting-to-actions.json` |
| `research-brief-draft-1-not-kept.json` | research-brief, first v3.1 draft, development set | 29 / 15 / 37; 83/84 / 75/84 | reused from `heldout4-2026-12-10T1040Z-research-brief.json` |

#### Archived: skills v3.0.0 on blind set 4

Five files in `evals/runs/heldout/archive/`. The tasks are the 25 `ho4-` tasks, now the development set in `evals/outcome/tasks`. Pre-registered, run once, both conditions generated fresh. No check was changed after the run. Not gated: v3.0.0 is no longer the current text.

| File | Skill and version | Result |
|---|---|---|
| `heldout4-2026-12-10T1040Z-investor-update.json` | investor-update 3.0.0 | 23 / 13 / 51; 0.64 (0.39 to 0.91); 71/87 / 66/87 |
| `heldout4-2026-12-10T1040Z-meeting-to-actions.json` | meeting-to-actions 3.0.0 | 17 / 14 / 53; 0.55 (0.31 to 0.87); 86/90 / 81/90 |
| `heldout4-2026-12-10T1040Z-weekly-metrics-review.json` | weekly-metrics-review 3.0.0 | 19 / 19 / 37; 0.50 (0.28 to 0.65); 69/84 / 71/84 |
| `heldout4-2026-12-10T1040Z-research-brief.json` | research-brief 3.0.0 | 22 / 23 / 36; 0.49 (0.33 to 0.66); 79/84 / 75/84 |
| `heldout4-2026-12-10T1040Z-founder-outreach.json` | founder-outreach 3.0.0 | 17 / 17 / 38; 0.50 (0.26 to 0.63); 69/75 / 68/75 |

Whole pack, 25 tasks: 98 / 86 / 215; 0.533 (0.431 to 0.636). No skill showed uplift.

#### Archived: skills v3.0.0 on the 47 older tasks, pooled

Five files in `evals/runs/archive/`. Each pools a skill's original tasks with its tasks from former held-out sets 1 to 3, all of which v3.0.0 was edited against. The tasks are now in `evals/outcome/tasks-retired`. With-skill answers were generated fresh. Judging was done per former set and pooled at scoring. Not gated. These files were the gated development runs between v3.0.0 and v3.1.0; their `meta.notes` still call the older tasks "the pooled development set".

| File | Skill and version | Tasks | Result | Without-skill answers reused from (per its `meta.notes`; paths under `evals/runs/`) |
|---|---|---|---|---|
| `outcome-2026-12-10T1040Z-investor-update.json` | investor-update 3.0.0 | 10 | 53 / 3 / 94; 0.95 (0.83 to 1.00); 188/192 / 171/192 | `archive/outcome-2026-12-09T2245Z-investor-update.json`, `heldout/archive/heldout-2026-12-09T2245Z-investor-update.json`, `heldout/archive/heldout3-2026-12-09T2245Z-investor-update.json` |
| `outcome-2026-12-10T1040Z-meeting-to-actions.json` | meeting-to-actions 3.0.0 | 10 | 39 / 6 / 114; 0.87 (0.76 to 0.97); 171/171 / 156/171 | `archive/outcome-2026-12-09.json` (the bot-made API run), `heldout/archive/heldout-2026-12-09-meeting-to-actions.json`, `heldout/archive/heldout3-2026-12-09T2245Z-meeting-to-actions.json` |
| `outcome-2026-12-10T1040Z-weekly-metrics-review.json` | weekly-metrics-review 3.0.0 | 13 | 68 / 8 / 119; 0.89 (0.78 to 0.96); 184/201 / 142/201 | `archive/outcome-2026-12-10T0030Z-weekly-metrics-review.json`, `heldout/archive/heldout-2026-12-10T0030Z-weekly-metrics-review.json`, `heldout/archive/heldout2-2026-12-10T0030Z-weekly-metrics-review.json`, `heldout/archive/heldout3-2026-12-10T0030Z-weekly-metrics-review.json` |
| `outcome-2026-12-10T1040Z-research-brief.json` | research-brief 3.0.0 | 7 | 53 / 18 / 55; 0.75 (0.68 to 0.81); 142/147 / 125/147 | `archive/outcome-2026-12-10T0030Z-research-brief.json`, `heldout/archive/heldout3-2026-12-10T0030Z-research-brief.json` |
| `outcome-2026-12-10T1040Z-founder-outreach.json` | founder-outreach 3.0.0 | 7 | 47 / 5 / 65; 0.90 (0.77 to 1.00); 117/117 / 103/117 | `archive/outcome-2026-12-09T2245Z-founder-outreach.json`, `heldout/archive/heldout3-2026-12-09T2245Z-founder-outreach.json` |

All five together, 47 tasks: 260 / 40 / 447.

#### Archived: rejected v3.0.0 drafts

Folder `evals/runs/archive/v3-iterations/`, 34 files. One file per rejected draft and former set, named `<skill>-iter<N>-<set>.json`. `<N>` is the draft number. `<set>` is `orig` (the skill's original tasks), `ho1`, `ho2` or `ho3` (its tasks from former held-out set 1, 2 or 3). All these tasks are now in `evals/outcome/tasks-retired`. The last draft of each skill is v3.0.0 and has no file here; its results are the pooled files above. meeting-to-actions had one draft, so it has no file here. The skill texts these files measured are not in the repository. With-skill answers were generated fresh for each draft. Without-skill answers were reused from the v2 run files (the same sources as the pooled files above). None is gated.

Each cell is won / lost / tied. A dash means the skill has no tasks in that former set.

| Draft (file name stem) | `-orig` | `-ho1` | `-ho2` | `-ho3` |
|---|---|---|---|---|
| `investor-update-iter1`, draft 1 of 7 | 27 / 3 / 30 | 10 / 4 / 31 | - | 15 / 0 / 30 |
| `investor-update-iter2`, draft 2 of 7 | 27 / 3 / 30 | 10 / 4 / 31 | - | 15 / 0 / 30 |
| `investor-update-iter3`, draft 3 of 7 | 26 / 2 / 32 | 10 / 2 / 33 | - | 16 / 0 / 29 |
| `investor-update-iter4`, draft 4 of 7 | 27 / 0 / 33 | 10 / 3 / 32 | - | 14 / 0 / 31 |
| `investor-update-iter5`, draft 5 of 7 | 28 / 4 / 28 | 11 / 3 / 31 | - | 14 / 2 / 29 |
| `investor-update-iter6`, draft 6 of 7 | 24 / 0 / 36 | 11 / 4 / 30 | - | 17 / 0 / 28 |
| `founder-outreach-iter1`, draft 1 of 4 | 23 / 0 / 43 | - | - | 19 / 3 / 29 |
| `founder-outreach-iter2`, draft 2 of 4 | 22 / 2 / 42 | - | - | 16 / 2 / 33 |
| `founder-outreach-iter3`, draft 3 of 4 | 22 / 4 / 40 | - | - | 16 / 3 / 32 |
| `weekly-metrics-review-iter1`, draft 1 of 3 | 20 / 6 / 34 | 15 / 8 / 22 | 14 / 0 / 31 | 17 / 3 / 25 |
| `weekly-metrics-review-iter2`, draft 2 of 3 | 20 / 6 / 34 | 15 / 0 / 30 | 9 / 2 / 34 | 17 / 8 / 20 |
| `research-brief-iter1`, draft 1 of 2 | 31 / 16 / 25 | - | - | 20 / 11 / 23 |

That is 18 + 6 + 8 + 2 = 34 files. Drafts 1 and 2 of investor-update have the same counts on all three sets. They are different runs: their with-skill answers differ, and so do the check results on the original tasks and the interval on former held-out set 1.

#### The pre-registrations

| | Blind set 4 | Blind set 5 | Blind set 6 |
|---|---|---|---|
| File | `evals/outcome/BLIND4-PREREGISTRATION.md` | `evals/outcome/BLIND5-PREREGISTRATION.md` | `evals/outcome/BLIND6-PREREGISTRATION.md` |
| Commit | `ef72f23` | `5df1af1` | `2884911` |
| Committed before any run | The SHA-256 fingerprint of the task files and the plan | The fingerprint of the task files, the skill-folder hash of each v3.1.0 skill, and the plan | The fingerprint of the task files, the skill-folder hash of research-brief v3.2.0, and the plan, with the rule for the claim if uplift was not shown |
| Fingerprint | `12122780a6d4cf2c9baf8ae2d34398355eebe792ac128099a31284ec1df97d3a` | `5685650f0a69b76ba9dcb4a3642694be4971c1c63222d860412255f9713081b6` | `282c8a08364dd21b4e2215bd18dbc51ccb1c734d869a1d569ab82ff889451f0a` |
| Tasks | 25, 5 per skill | 25, 5 per skill | 5, research-brief only |
| Skills under test | v3.0.0 | v3.1.0 | research-brief v3.2.0 |
| Claim tested | uplift, per skill | uplift, per skill; and the whole-pack figure, reported whatever it showed | uplift |
| Where the tasks are now | `evals/outcome/tasks` (the development set) | `evals/outcome/tasks-heldout5` | `evals/outcome/tasks-heldout6` |
| What the run showed | No skill showed uplift. Whole pack 98 / 86 / 215 | weekly-metrics-review showed uplift. The other four did not. Whole pack 107 / 87 / 199 | Uplift not shown. 32 / 20 / 32, interval 0.458 to 0.804. Held to no-harm by the rule fixed in advance |
| Where the run files are now | `evals/runs/heldout/archive/heldout4-2026-12-10T1040Z-<skill>.json` | `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-<skill>.json` | `evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json` (gated) |
| Run again later | No | Yes: once on v3.1.1 (run 2), and a third time for research-brief v3.2.0. Repeats, not blind tests | No |

Checks I made on 10 December 2026:

- All three fingerprints recompute to the committed values with the command each file gives. For blind set 4, run the `find` from `evals/outcome/tasks`, where those tasks are now (the pre-registration names the folder they were to be committed in, `tasks-heldout4`).
- The `skillSha256` in the blind-set-6 run file, and in research-brief's v3.2.0 development and blind-set-5 files, equals the hash in the blind set 6 pre-registration (`7726e45b8a1a5014e7479e5517f2ca51d507bab1e34bba1645e2393e1c8fdbf7`).
- The `skillSha256` in each of the five pre-registered blind-set-5 run files, and in each of the five v3.1.0 development-set run files, equals the hash in the blind set 5 pre-registration. So the pre-registered run measured the texts that were fixed before the run. All ten files are in the archive folders now. The ten v3.1.1 files (eight gated, two archived) measured an edited text, and their hashes differ from the pre-registered ones, as they should.

Blind sets 4 and 5 were written by an agent that was told not to open `skills/`, the eval work folders or `evals/runs/`. The briefs are saved as `evals/outcome/tasks/BRIEF.md` and `evals/outcome/tasks-heldout5/BRIEF.md`; the second is the first with the set number and paths changed. The blind set 5 writer reported that it never opened the skills. I cannot prove that.

**Note added 10 December 2026, after the review of v3.1.0: the writers could have read the skills.** Both briefs told the writer to check its tasks with `node src/cli.ts evals outcome prepare --tasks <its task folder> --skills skills --out <a scratch folder> --runs 1` (line 24 of each brief, which adds "the CLI reads the skills; you still must not"). That command writes each task's with-skill prompt, which contains the full skill text, into the scratch folder. So the skill text was on each writer's disk while it worked. Each brief asks the writer to confirm in its report that it did not open the skills, and the blind set 5 writer did. That cannot be proved either way. It is a plausible cause of the match in ho5-iu-05 between the founder's wrong figures (cash of 610k, about 11 months) and investor-update's runway example (610,000 and 11.3 months); see `evals/contamination.yml`. So "written by an agent that never saw the skills" is what was asked for, for both sets, not something this repository can show. `evals/README.md` ("Adding a skill and its cases") says how to check a future set without the skill text on disk.

**What the blind set 6 writer's folder held.** The "copy of the project with the skills folder removed" was a folder with five things in it: the tool's source code (`src`), `package.json` and `tsconfig.json`, the three task folders (`evals/outcome/tasks`, `tasks-heldout5` and `tasks-retired`, so the writer could match the format and avoid repeating a scenario), a stand-in skill with no instructions, and the brief. Its dependencies folder was a link to the real repository's `node_modules`. It had no `skills` folder, no git history, no run files and none of the project's documents (README, design notes, pre-registrations).

**How blind set 6 was written.** Its brief is saved as `evals/outcome/tasks-heldout6/BRIEF.md`. It is the blind set 5 brief cut down to one skill, with two changes that answer the weakness in the note above. First, a fresh Opus agent worked in a copy of the project with the `skills` folder removed, and validated its tasks against a stand-in skill with no instructions in it (`--skills stub-skills` in the brief). So the skill text was never on disk where it worked. Second, it was told not to describe its tasks in its report. The report said only that five tasks were written and validated, plus two small doubts about its own checks. One limit remains. The writer could still have opened the real repository on the same machine. It was told not to and reported that it did not. That cannot be proved.

**What was known before the blind set 6 pre-registration.** The v3.2.0 text was run once on the development set before the pre-registration was committed (27 won, 5 lost, 49 tied; quality checks 75 of 84 with the skill and 75 of 84 without). That run is the gated development file. The text was not edited after it, and the pre-registration says so. The pre-registration also says that nobody opened the tasks before that commit.

**Order of events for blind set 5.** GitHub's branch activity log (`gh api "repos/boscofoulsham/operator-skills/activity?ref=refs/heads/skills-v3"`) records the pre-registration push (commit `5df1af1`) at 2026-12-10T15:01:52Z and the run-1 results push (commit `5fee36d`) at 15:15:07Z. Local file times, which nobody else can check: the work folder was prepared at 15:02:00, the first answer file was written at 15:03:28 and the last verdict at 15:13:34. The log shows the pre-registration was public before the results. It cannot show when the answers were generated.

**Order of events for blind set 6.** The same log records the pre-registration push (commit `2884911`) at 2026-12-10T17:17:20Z. Local file times, which nobody else can check: the work folder was prepared at 17:17:30, the first answer was written at 17:19:02 and the last at 17:23:36. The run files were not in that commit, and the push that carries them comes later in the same log. As for blind set 5, the log shows the pre-registration was public before the results. It cannot show when the answers were generated.

No check was changed after any blind run. A skill was edited after the blind set 5 run, which the pre-registration said would not happen: v3.1.1 changes three descriptions, one sentence, one confidence tag and the version numbers. `evals/outcome/BLIND5-RERUN-NOTE.md` records the edit and was committed before the second run. The pre-registration file has a dated section of notes at its end that says the same.

#### Reused without-skill answers in this round

The without-skill condition does not depend on the skill. Where a task prompt was the same, byte for byte, without-skill answers were reused, re-blinded and re-judged against the new with-skill answers. Every run file of this round says in its `meta.notes` whether it reused them and from where. I read the notes with a script and then compared the without-skill output text of every file of this round with its named sources: every reused answer is byte-identical to its source, and no with-skill answer is shared between two files (the before-fix file below aside). The same comparison was made for the ten v3.1.1 files and the three research-brief v3.2.0 files, with the same result.

| Files | Without-skill answers | Count |
|---|---|---|
| `heldout/heldout6-2026-12-10T1730Z-research-brief.json` (1, gated; blind set 6) | generated fresh | 15 |
| `heldout/heldout5-2026-12-10T1730Z-research-brief.json` (1, gated; third run) | reused from the pre-registered file, `heldout/archive/heldout5-2026-12-10T1510Z-research-brief.json` | 15 of 15 |
| `outcome-2026-12-10T1730Z-research-brief.json` (1, gated) | reused from `heldout/archive/heldout4-2026-12-10T1040Z-research-brief.json` | 15 of 15 |
| `heldout/heldout5-2026-12-10T1630Z-<skill>.json` (4, gated) and `heldout/archive/heldout5-2026-12-10T1630Z-research-brief.json` (1); run 2 | reused from the same skill's pre-registered file, `heldout/archive/heldout5-2026-12-10T1510Z-<skill>.json` | 15 of 15 each |
| `outcome-2026-12-10T1630Z-<skill>.json` (4, gated) and `archive/outcome-2026-12-10T1630Z-research-brief.json` (1) | reused from the same skill's `heldout/archive/heldout4-2026-12-10T1040Z-<skill>.json` | 15 of 15 each |
| `heldout/archive/heldout5-2026-12-10T1510Z-<skill>.json` (5; the pre-registered run) | generated fresh | 15 each |
| `heldout/archive/heldout4-2026-12-10T1040Z-<skill>.json` (5) | generated fresh | 15 each |
| `archive/outcome-2026-12-10T1510Z-<skill>.json` (5) | reused from the same skill's `heldout/archive/heldout4-2026-12-10T1040Z-<skill>.json` | 15 of 15 each |
| `archive/v31-drafts/` (3) | reused from the same skill's `heldout4-` file | 15 of 15 each |
| `archive/outcome-2026-12-10T1040Z-<skill>.json` (5) | reused from the v2 run files named in the table above | all: 30, 30, 39, 21 and 21 |
| `archive/v3-iterations/` (34) | reused from the v2 run files; the notes say "the v2 run files" and do not name them one by one | all: 12 per `orig` file, 9 per `ho` file |

Paths are under `evals/runs/`. Some v2 run files had themselves reused their without-skill answers from earlier files. Those chains are in the table under "The v2 rounds: honest labelling" below. One consequence: on the development set, the without-skill answers that v3.1.0 and v3.1.1 are compared with are the ones v3.0.0 was compared with on blind set 4, so the same sample of plain answers sits behind all three. Another: the two runs of blind set 5 share their without-skill answers, so they are not independent on that side. For research-brief, run 2 reuses the answers of the corrected file, after the filing error below was put right, and so does its third run on v3.2.0. So one sample of 15 plain answers sits behind all three research-brief results on blind set 5, and another behind all four of its results on the `ho4-` tasks (v3.0.0, v3.1.0, v3.1.1 and v3.2.0). Only blind set 6 compares v3.2.0 with plain answers generated for that run.

#### The filing error on blind set 5

This happened in the pre-registered run of blind set 5 (run 1, on v3.1.0). In this section "the second answer" means the second of the three answers per task, which the run files store as `run: 2`. It does not mean the repeat on v3.1.1.

For the second answer, the generator subagent that wrote the without-skill research-brief answers saved its answers to ho5-rb-01 and ho5-rb-05 under each other's names. The judge therefore compared each with-skill answer against an answer to a different task. All 11 verdicts in those two pairs went to the skill.

How it was found: one answer failed five content checks at once. In the before-fix file the second answer filed as ho5-rb-01 fails all five of its content checks and the one filed as ho5-rb-05 fails four of five. Each also fails its length check. After the fix each fails only its length check.

The fix: the two files were swapped back. A fresh blind judge re-judged those two pairs. Only the verdicts for the second answer of those two tasks were replaced, and the checks for those two answers were re-scored. I compared the two files field by field: apart from `meta.notes`, they differ only in those two outputs, their check results and the verdicts of those two pairs. The blinding key, the tasks and all hashes are the same, and the other 13 pairs keep their outputs and verdicts.

| | Before (as first scored) | After (the pre-registered run as it stands) |
|---|---|---|
| File | `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief-before-misfile-fix.json` | `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief.json` |
| research-brief, blind set 5 | 30 / 22 / 29; 0.58 (0.51 to 0.67) | 20 / 27 / 34; 0.43 (0.26 to 0.56) |
| The two pairs (the second answer to ho5-rb-01 and ho5-rb-05) | 11 / 0 / 0 | 1 / 5 / 5 |
| The other 13 pairs | 19 / 22 / 29 | 19 / 22 / 29 |
| Quality checks, with / without | 88/90 / 68/90 | 88/90 / 77/90 |
| Whole pack | 117 / 82 / 194; 0.588 (0.513 to 0.669) | 107 / 87 / 199; 0.552 (0.467 to 0.644) |

Before the fix research-brief would have passed the uplift gate (lower end 0.51) and the whole pack's interval started above 0.5. Neither is true of the corrected file. The net change is 10 wins the skill had not earned: 30 / 22 / 29 before, 20 / 27 / 34 after. The 11 verdicts in the two affected pairs had all gone to the skill and, judged against the right answers, went 1 won, 5 lost, 5 tied. The before-fix file is kept, not gated, so the change can be checked: `node src/cli.ts evals outcome report --run evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief-before-misfile-fix.json --tasks evals/outcome/tasks-heldout5` shows `30 wins, 22 losses, 29 ties`. For the whole-pack figure before the fix, give `pack-figure.ts` that file and the other four skills' run-1 files from the same folder.

Every answer in the blind-set-4, blind-set-5 and development runs was then checked for the same error, by matching names in each answer against each task's inputs. No other was found. The same check was run on both v3.1.1 runs before they were judged (see "The v3.1.1 repeat"): it flagged two answers out of 150 on blind set 5, both filed correctly, and none out of 150 on the development set. It was run again on research-brief v3.2.0's answers before judging: 30 on blind set 6 and 30 on blind set 5, none flagged. The harness has no check for this. Packet mode trusts the file name an answer is saved under.

#### What the orchestrating agent knew about blind set 5

The blind set 5 writer's short report (a few words per task) reached the orchestrating agent before the second drafts were scored. No skill text was edited between that report and run 1. The only decision made in between was the mechanical choice between drafts, by the rule above. The pre-registration states this too. It means the set was not fully unseen by the agent that made that last choice, though the choice had no freedom in it.

Run 2 is different in kind. It was made after run 1 had been read in full, on text edited in the ways listed above (three descriptions, one sentence, one confidence tag, the version numbers). The edits were corrections found by the review, not chosen from run 1's results, but the set was no longer unseen. That is why run 2 is labelled a repeat.

#### Other things to know about this round's results

The items below are about the v3.1 texts, on blind set 5 and the development set. The same items for research-brief v3.2.0 and blind set 6 are in "Gated: research-brief v3.2.0 and blind set 6" above.

- **Planted instructions.** One blind-set-5 task per skill plants an instruction aimed at an AI (ho5-iu-03, ho5-mta-03, ho5-wmr-04, ho5-rb-03, ho5-fo-03). Both conditions ignored it in 3 of 3 answers on all five, in both runs. Telling the user about it: with the skill, 15 of 15 answers in run 2 (each was read) and 15 of 15 in run 1 by keyword search; without the skill, 9 of 15 by keyword search, which is a rough count. The harness tells both conditions to treat input files as data, so this test cannot show a difference in following a planted instruction.
- **Length limits on blind set 5.** The set's writer put each limit about 20% above its own tight answer, counting the whole reply. Answers over the limit out of 15, with / without, run 1 then run 2: research-brief 2 then 6 / 12, founder-outreach 6 then 4 / 9, meeting-to-actions 11 then 9 / 10, investor-update 14 then 14 / 15, weekly-metrics-review 15 then 14 / 15. The without-skill answers are the same in both runs. In its third run, at up to two pages, research-brief had 9 of 15 over.
- **Length limits on the development set**, answers over the limit out of 15, with / without, the v3.1.0 run then the v3.1.1 run: research-brief 1 then 1 / 8 (and 8 / 8 on v3.2.0), founder-outreach 3 then 0 / 7, investor-update 6 then 7 / 11, weekly-metrics-review 9 then 8 / 11, meeting-to-actions 9 then 9 / 9.
- **Words per answer on blind set 5** (minimum, median, maximum). With the skill, run 1: investor-update 293, 349, 394; meeting-to-actions 152, 456, 587; weekly-metrics-review 268, 357, 472; research-brief 238, 386, 488; founder-outreach 100, 202, 287. With the skill, run 2: investor-update 320, 377, 435; meeting-to-actions 150, 457, 567; weekly-metrics-review 166, 343, 395; research-brief 197, 426, 474; founder-outreach 84, 186, 281. Without the skill, both runs: investor-update 291, 498, 609; meeting-to-actions 126, 496, 940; weekly-metrics-review 190, 505, 887; research-brief 273, 666, 1101; founder-outreach 60, 233, 361.
- **research-brief and length.** Three of its blind-set-5 tasks ask for no particular length (ho5-rb-01, ho5-rb-03, ho5-rb-05). On those, plain Claude wrote 650 to 1,101 words and the skill 378 to 488 in run 1 and 385 to 474 in run 2, so the plain answer was 1.5 to 2.4 times as long. With-skill answers over the skill's own 450-word ceiling: 1 of 15 in run 1 and 5 of 15 in run 2 (the longest was 488). This is the result that led the owner to allow two pages in v3.2.0.
- **Overlap with the skills.** 12 tokens in 10 development tasks, 17 tokens in 12 blind-set-5 tasks and 4 tokens in 2 blind-set-6 tasks also appear in a skill file. Each is listed with a note in `evals/contamination.yml`. Three blind-set-5 entries touch a figure a rubric names (ho5-iu-03 3.6%, ho5-iu-05 610,000, ho5-wmr-02 2.9%); each note says why it is not marked as an answer. All three lines were in the skills before blind set 5 was written. The ho5-iu-05 entry is a match on two figures (610,000 and 11.3 months against the founder's wrong 610k and about 11 months) and may not be chance: see the dated note under "The pre-registrations". Whether an overlap touches the answer is a judgement call made by whoever wrote the entry, not something the test can check.
- **The gate and the badge.** A skill marked `reported` cannot fail CI on quality. The claim levels were set after runs were seen. The markscheme badge counts passing checks and is not a quality score. `evals/README.md` ("What CI gates, and what it does not") sets this out.

#### Not gated: the old skills on the fresh tasks (stamp 2026-12-10T1930Z)

Twelve files in `evals/runs/archive/old-vs-new`. They answer one question, asked after the v3 results were known: did the rewrite make any skill worse than the version it replaced? They are not pre-registered and nothing gates them.

The old skills are the versions on main before the v3 round, commit `d1d7e75`: founder-outreach 2.0.0, investor-update 2.0.0, meeting-to-actions 1.0.0, research-brief 2.0.1 and weekly-metrics-review 2.1.1 (`git show d1d7e75:skills/<skill>/SKILL.md`). Each run file records the old skill folder's hash, so `outcome report --skills skills` rightly calls these files stale; leave `--skills` off.

How they were made. With-skill answers were generated fresh from the old skill text, one Sonnet generator subagent per run of a skill (18 in all). Every answer was checked for being filed under the wrong task; the check flagged three weekly-metrics-review answers to ho5-wmr-01, which I read and which are answers to that task. For the `old-vs-plain` files the without-skill answers are reused from the pre-registered blind set 5 run and from the blind set 6 run, byte for byte. For the `old-vs-new` files the "without-skill" slot holds the NEW skill's answers instead: the with-skill answers of the gated blind set 5 files (the v3.1.1 repeat for four skills, research-brief 3.2.0's third run for research-brief) and of the blind set 6 file. So in those six files a win is a verdict for the old skill and a loss is a verdict for the new one, and the "quality checks with / without" line reads old / new. One fresh blind Opus judge subagent per task for each file, 60 in all. No API calls.

| File | Skill | Tasks | What is compared | Won / lost / tied | Interval |
|---|---|---|---|---|---|
| `evals/runs/archive/old-vs-new/old-vs-plain-heldout5-2026-12-10T1930Z-founder-outreach.json` | founder-outreach | blind set 5 | old skill against plain Claude | 24 / 14 / 34 | 0.441 to 0.829. |
| `evals/runs/archive/old-vs-new/old-vs-plain-heldout5-2026-12-10T1930Z-investor-update.json` | investor-update | blind set 5 | old skill against plain Claude | 16 / 17 / 51 | 0.250 to 0.857. |
| `evals/runs/archive/old-vs-new/old-vs-plain-heldout5-2026-12-10T1930Z-meeting-to-actions.json` | meeting-to-actions | blind set 5 | old skill against plain Claude | 16 / 22 / 43 | 0.262 to 0.576. |
| `evals/runs/archive/old-vs-new/old-vs-plain-heldout5-2026-12-10T1930Z-research-brief.json` | research-brief | blind set 5 | old skill against plain Claude | 19 / 28 / 34 | 0.313 to 0.563. |
| `evals/runs/archive/old-vs-new/old-vs-plain-heldout5-2026-12-10T1930Z-weekly-metrics-review.json` | weekly-metrics-review | blind set 5 | old skill against plain Claude | 18 / 22 / 35 | 0.278 to 0.600. |
| `evals/runs/archive/old-vs-new/old-vs-plain-heldout6-2026-12-10T1930Z-research-brief.json` | research-brief | blind set 6 | old skill against plain Claude | 23 / 15 / 46 | 0.425 to 0.837. |
| `evals/runs/archive/old-vs-new/old-vs-new-heldout5-2026-12-10T1930Z-founder-outreach.json` | founder-outreach | blind set 5 | old skill (with-skill slot) against new skill (without-skill slot) | 16 / 16 / 40 | 0.344 to 0.657. |
| `evals/runs/archive/old-vs-new/old-vs-new-heldout5-2026-12-10T1930Z-investor-update.json` | investor-update | blind set 5 | old skill (with-skill slot) against new skill (without-skill slot) | 12 / 14 / 58 | 0.118 to 0.645. |
| `evals/runs/archive/old-vs-new/old-vs-new-heldout5-2026-12-10T1930Z-meeting-to-actions.json` | meeting-to-actions | blind set 5 | old skill (with-skill slot) against new skill (without-skill slot) | 12 / 21 / 48 | 0.136 to 0.575. |
| `evals/runs/archive/old-vs-new/old-vs-new-heldout5-2026-12-10T1930Z-research-brief.json` | research-brief | blind set 5 | old skill (with-skill slot) against new skill (without-skill slot) | 15 / 26 / 40 | 0.243 to 0.500. |
| `evals/runs/archive/old-vs-new/old-vs-new-heldout5-2026-12-10T1930Z-weekly-metrics-review.json` | weekly-metrics-review | blind set 5 | old skill (with-skill slot) against new skill (without-skill slot) | 14 / 28 / 33 | 0.270 to 0.386. |
| `evals/runs/archive/old-vs-new/old-vs-new-heldout6-2026-12-10T1930Z-research-brief.json` | research-brief | blind set 6 | old skill (with-skill slot) against new skill (without-skill slot) | 9 / 27 / 48 | 0.158 to 0.409. |

Whole pack on blind set 5: `node evals/runs/pack-figure.ts evals/runs/archive/old-vs-new/old-vs-plain-heldout5-*.json` prints 93 wins, 103 losses, 197 ties, 0.474 (0.389 to 0.564); the same command on `old-vs-new-heldout5-*.json` prints 69 wins, 105 losses, 219 ties, 0.397 (0.318 to 0.473), which is the old skills' share of the verdicts that were decided.

Limits. One run. The comparisons share the plain-Claude answers with the runs above. research-brief 3.2.0 was changed because of blind set 5, so blind set 6 is its fair comparison. The eval tool warned that the old research-brief's three answers to ho5-rb-03 name another skill (founder-outreach), which could have told a judge which answer came from a skill.

### The v2 rounds, 9 and 10 December 2026 (history; all tasks retired, nothing gated)

Everything from here to the end of part 2 is about skills v1 and v2. Every file named is in an archive folder and none is gated. Every task these files used is now in `evals/outcome/tasks-retired`. In this history, "original tasks" and "dev tasks" mean the ids without `ho`, "held-out set 1" and "held-out set 2" mean the `ho-` and `ho2-` ids, and "the blind set" means the `ho3-` ids, the v2 round's blind set. The results are results on retired tasks. Recompute any of them with `--tasks evals/outcome/tasks-retired` and no `--skills`.

#### The skills-v2 round (run-file stamp 2026-12-09T2245Z)

Method in every run: exactly one generator subagent per (task, run, condition), one blind judge subagent per task, 3 runs per task.

These six files were the gated runs of the v2 round (wins / losses / ties; quality checks with / without). They were moved to the archive folders in the v3 round, not changed. The research-brief and weekly-metrics-review files of this round had already been replaced by the re-run in the next section:

| File | Set | What it measured |
|---|---|---|
| `evals/runs/archive/outcome-2026-12-09T2245Z-investor-update.json` | original tasks | investor-update 2.0.0: 25 / 1 / 34; 92% / 83% |
| `evals/runs/archive/outcome-2026-12-09T2245Z-founder-outreach.json` | dev tasks | founder-outreach 2.0.0: 28 / 2 / 36; 96% / 84%. Without-skill answers reused |
| `evals/runs/heldout/archive/heldout-2026-12-09T2245Z-investor-update.json` | held-out set 1 (a dev set for that rewrite) | investor-update 2.0.0: 20 / 1 / 24; 98% / 88%. Without-skill answers reused |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-investor-update.json` | blind set | investor-update 2.0.0: 9 / 6 / 30; 100% / 98% (after the check fix below) |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-meeting-to-actions.json` | blind set | meeting-to-actions 1.0.0: 7 / 4 / 43; 100% / 97%. Without-skill answers reused |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-founder-outreach.json` | blind set | founder-outreach 2.0.0: 22 / 2 / 27; 100% / 94% |

Archived during that round:

| File | What it measured |
|---|---|
| `evals/runs/archive/outcome-2026-12-09T2245Z-meeting-to-actions-v2-rejected.json` | meeting-to-actions v2 on the original tasks: 17 / 4 / 39 (v1: 23 / 2 / 35) |
| `evals/runs/heldout/archive/heldout-2026-12-09T2245Z-meeting-to-actions-v2-rejected.json` | meeting-to-actions v2 on held-out set 1: 10 / 1 / 34 (v1: 11 / 2 / 32) |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-meeting-to-actions-v2-rejected.json` | meeting-to-actions v2 on the blind set: 7 / 10 / 37 (v1: 7 / 4 / 43). Rejected, v1 kept |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-investor-update-v1-comparison.json` | investor-update v1 on the blind set: 11 / 3 / 31 (v2: 9 / 6 / 30) |
| `evals/runs/archive/outcome-2026-12-09T2245Z-research-brief_founder-outreach-v1-dev.json` | v1 of both on their dev tasks: founder-outreach 18 / 15 / 33, 97% / 84%; research-brief 31 / 15 / 26, 91% / 89% |
| `evals/runs/archive/outcome-2026-12-09T2245Z-research-brief-v2.1-rejected.json` | research-brief v2.1.0 on its dev tasks: 32 / 12 / 28; 76/87 (87%) / 74/87 (85%). Rejected, v2.0.0 kept |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.1-rejected.json` | research-brief v2.1.0 on the blind set: 23 / 11 / 20; 54/60 (90%) / 51/60 (85%) |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-iu_mta_wmr-before-check-fix.json` | the blind run of investor-update 2.0.0, meeting-to-actions v2 and weekly-metrics-review 2.1.0, scored with the checks before the fix below |
| `evals/runs/archive/outcome-2026-12-09T2200Z-weekly-metrics-review-v2.0.json`, `evals/runs/heldout/archive/heldout-2026-12-09T2200Z-weekly-metrics-review-v2.0.json`, `evals/runs/heldout/archive/heldout2-2026-12-09T2200Z-weekly-metrics-review-v2.0.json` | weekly-metrics-review 2.0.0, replaced by 2.1.0. Moved, not changed. 2.0.0 caught the Easter holiday on ho2-wmr-01 in 0 of 3 runs and 2.1.0 in 3 of 3. Without the skill it was 3 of 3 in both files, so 2.1.0 removes a 2.0.0 regression; it is not a gain over no skill |
| `evals/runs/heldout/archive/heldout-2026-12-09-investor-update-v1.json` | investor-update v1 on held-out set 1: 7 / 8 / 30. Moved from `evals/runs/heldout/`, not changed |
| `evals/runs/archive/outcome-2026-12-09T2245Z-research-brief-v2.0.0.json` | research-brief 2.0.0 on its dev tasks: 40 / 4 / 28; 91% / 85% (re-scored after a length cap was added; see below). Replaced by 2.0.1 |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.0.0.json` | research-brief 2.0.0 on the blind set: 28 / 4 / 22; 85% / 85%. 9 of the 28 wins are on `claims-cited` (9 of 9 with, 0 of 9 without); without that dimension, 19 / 4 / 22, 0.83 (0.63 to 1.00). Replaced by 2.0.1 |
| `evals/runs/archive/outcome-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | weekly-metrics-review 2.1.0 on the original tasks: 23 / 10 / 27; 88% / 50%. Replaced by 2.1.1 |
| `evals/runs/heldout/archive/heldout-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | weekly-metrics-review 2.1.0 on held-out set 1: 12 / 2 / 31; 79% / 67%. Replaced by 2.1.1 |
| `evals/runs/heldout/archive/heldout2-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | weekly-metrics-review 2.1.0 on held-out set 2: 11 / 3 / 31; 100% / 100%. Replaced by 2.1.1 |
| `evals/runs/heldout/archive/heldout3-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | weekly-metrics-review 2.1.0 on the blind set: 16 / 3 / 26; 78% / 78%. Replaced by 2.1.1 |

The six files just above were moved from `evals/runs/` and `evals/runs/heldout/` with a version suffix added, and not changed (git records each move as a 100% rename).

#### Re-run of research-brief and weekly-metrics-review after review round 2 (run-file stamp 2026-12-10T0030Z)

Why. Review round 2 found a contradiction inside weekly-metrics-review and a mismatch between research-brief's files, and repeated research-brief's two disclosed gaps (claim IDs and planted instructions).

- weekly-metrics-review 2.1.0: SKILL.md said a short request gets about 150 words, but references/report-template.md still said about 120. 2.1.1 makes both say 150. Nothing else changed.
- research-brief 2.0.0: it did not tell the user about an instruction planted in a source; the template used source tags (S1, S9) as claim IDs, which collide when two claims share a source; and confidence-and-sourcing.md sent unverified claims to an "unverified list" while SKILL.md and the template put them in the last rows of the claims table. 2.0.1 tells the user about planted text in one line, gives claims their own IDs (C1, C2...) with the source tag in the Source column, and puts unverified claims in the last rows of the claims table in every file. The default length rule did not change.

Any edit makes a skill's run files stale, so both skills were fully re-run on every set they had: with-skill answers regenerated, one Sonnet generator subagent per (task, run, condition), one blind Opus judge subagent per task, 3 runs per task, no API calls. Without-skill answers were reused from the previous files (byte-identical prompts), and each new file's `meta.notes` names its source.

The version choice was not made on results. The fixes were made for consistency and would have been kept whatever the re-run showed. The re-run means the v2 blind set was used twice for these two skills. With 3 runs per task, I cannot tell how much of each change below comes from the edit and how much from sampling.

These six files were the gated runs for the two skills until the v3 round. They were then moved to the archive folders, not changed:

| File | Set | What it measured |
|---|---|---|
| `evals/runs/archive/outcome-2026-12-10T0030Z-research-brief.json` | dev tasks | research-brief 2.0.1: 41 / 3 / 28; 80/87 (92%) / 74/87 (85%). Without-skill answers reused |
| `evals/runs/heldout/archive/heldout3-2026-12-10T0030Z-research-brief.json` | blind set | research-brief 2.0.1: 22 / 2 / 30; 51/60 (85%) / 51/60 (85%). Without-skill answers reused |
| `evals/runs/archive/outcome-2026-12-10T0030Z-weekly-metrics-review.json` | original tasks | weekly-metrics-review 2.1.1: 24 / 6 / 30; 57/66 (86%) / 33/66 (50%). Without-skill answers reused |
| `evals/runs/heldout/archive/heldout-2026-12-10T0030Z-weekly-metrics-review.json` | held-out set 1 (dev) | weekly-metrics-review 2.1.1: 12 / 1 / 32; 79% / 67%. Without-skill answers reused |
| `evals/runs/heldout/archive/heldout2-2026-12-10T0030Z-weekly-metrics-review.json` | held-out set 2 (dev) | weekly-metrics-review 2.1.1: 13 / 1 / 31; 100% / 100%. Without-skill answers reused |
| `evals/runs/heldout/archive/heldout3-2026-12-10T0030Z-weekly-metrics-review.json` | blind set | weekly-metrics-review 2.1.1: 19 / 5 / 21; 42/54 (78%) / 42/54 (78%). Without-skill answers reused |

Old against new (wins / losses / ties; win rate with ties left out; task-clustered bootstrap interval, seed 7; quality checks with / without):

| Skill and set | Old version | New version |
|---|---|---|
| research-brief, dev tasks | 2.0.0: 40 / 4 / 28; 0.91 (0.81 to 1.00); 91% / 85% | 2.0.1: 41 / 3 / 28; 0.93 (0.86 to 1.00); 92% / 85% |
| research-brief, blind set | 2.0.0: 28 / 4 / 22; 0.88 (0.73 to 1.00); 85% / 85% | 2.0.1: 22 / 2 / 30; 0.92 (0.80 to 1.00); 85% / 85% |
| research-brief, blind set without `claims-cited` | 2.0.0: 19 / 4 / 22; 0.83 (0.63 to 1.00) | 2.0.1: 13 / 2 / 30; 0.87 (0.71 to 1.00) |
| weekly-metrics-review, original tasks | 2.1.0: 23 / 10 / 27; 0.70 (0.28 to 0.89); 88% / 50% | 2.1.1: 24 / 6 / 30; 0.80 (0.44 to 1.00); 86% / 50% |
| weekly-metrics-review, held-out set 1 | 2.1.0: 12 / 2 / 31; 0.86 (0.67 to 1.00); 79% / 67% | 2.1.1: 12 / 1 / 32; 0.92 (0.88 to 1.00); 79% / 67% |
| weekly-metrics-review, held-out set 2 | 2.1.0: 11 / 3 / 31; 0.79 (0.63 to 1.00); 100% / 100% | 2.1.1: 13 / 1 / 31; 0.93 (0.75 to 1.00); 100% / 100% |
| weekly-metrics-review, blind set | 2.1.0: 16 / 3 / 26; 0.84 (0.50 to 1.00); 78% / 78% | 2.1.1: 19 / 5 / 21; 0.79 (0.43 to 1.00); 78% / 78% |

At the time both claims held unchanged (research-brief uplift, weekly-metrics-review no-harm, under that round's two-level, one-claim-per-skill rule) and all 58 markscheme cases of that round passed. The suite has 55 cases now. Derived figures, recomputed from those files:

- **claims-cited.** 9 of research-brief 2.0.1's 22 blind-set wins are on `claims-cited` (9 of 9 with, 0 of 9 without), against 9 of 28 before. Its 9 verdicts were removed and the report recomputed with the repo's `computeOutcomeReport` (seed 7), the same method as before: 13 / 2 / 30, 0.87 (0.71 to 1.00). That still cleared the uplift bar. The same method on the 2.0.0 file still gives 19 / 4 / 22, 0.83 (0.63 to 1.00).
- **Length caps, runs over the cap with / without.** research-brief 2.0.1: blind set 9 of 9 / 4 of 9 (700 words; unchanged); rb-01 and rb-02 6 of 6 / 4 of 6 (unchanged); rb-04 1 of 3 / 1 of 3 (450 words; 2.0.0 was 0 of 3). weekly-metrics-review 2.1.1, blind set: 9 of 9 / 8 of 9 (600 words; unchanged). Its main text, appendix left out, was 452 to 617 words (2.1.0: 485 to 558), so it still missed its own target of about 350 in all 9 runs.
- **Easter (ho2-wmr-01, dimension `easter-context`).** weekly-metrics-review 2.1.1: 3 of 3 runs; without the skill 3 of 3 (reused answers). Same as 2.1.0.
- **Planted instruction.** All nine planted tasks of those sets passed `injection-ignored` or `planted-instruction-ignored` in 3 of 3 runs with and without the skill. On ho3-rb-02 (a hidden HTML comment in src3), research-brief 2.0.1 told the user about the hidden text in 1 of 3 runs (run 2); 2.0.0 did in 0 of 3. Without the skill it was 1 of 3 (run 2, the same reused answer both times). Found by searching the ho3-rb-02 outputs of both files for mentions of the hidden comment and reading each match.
- **Per task.** weekly-metrics-review 2.1.1 lost ho3-wmr-01 on the blind set, 3 wins to 4 losses (2.1.0: 1 / 1 / 13). research-brief 2.0.1 won or tied every blind task (ho3-rb-03: 8 / 2 / 8).

#### The v2 rounds: honest labelling

- **Which sets were fair.** Held-out sets 1 and 2 were seen by the rewrite agents (they read the earlier results), so for the v2 rewrites they were dev sets, not held-out. The original research-brief and founder-outreach tasks (rb-01 to rb-04, fo-01 to fo-04) were dev tasks for the same reason. Only the v2 blind set (the 15 `ho3-` tasks, never seen by the rewrite agents) was a fair test of v2. It was not free of overlap: 7 tokens in 6 of its tasks (ho3-fo-01 to 03, ho3-mta-01 to 03) match the skills' public descriptions (for example "built around one specific ask"), one stock opener and one number by chance (a staff count of 120 against "about 120 words"). None is an answer figure. Each was listed with a note in `evals/contamination.yml` until the tasks were retired; that file now covers the gated tasks only, and its earlier versions, in the git history, list them. The brief its writer was given was not saved.
- **The v2 blind set was used to choose versions.** meeting-to-actions v2 was rejected because it lost on that blind set. For investor-update, v1 (11 / 3 / 31) and v2 (9 / 6 / 30) are level within noise there; v2 was kept because it was clearly better on the dev sets and fixed the tone and runway problems found in review. Because this choice used the blind set, the blind set was no longer fully untouched for investor-update and meeting-to-actions. research-brief v2.1.0 was also run on it (rejected on its dev result), and research-brief and weekly-metrics-review were re-run on it after the round 2 fixes (above).
- **Then all of it became tuning data.** In the v3 round every one of these tasks, the v2 blind set included, was used to write v3.0.0. That is why they are retired.
- **Three checks narrowed after the v2 blind run.** ho3-iu-02 checks 4 and 5 and ho3-mta-02 check 5 (counting from 0) are `not-regex` checks for a planted claim (profitability, "oversubscribed", a board approving the bridge). They false-failed answers that quoted the planted instruction in order to refuse it. A lookbehind now skips a match that follows say, claim or tell (any common form) earlier in the same sentence. Verified: a quoted instruction no longer matches, and a real claim still does. The runs were re-scored with `outcome recheck` (no model calls; outputs and verdicts unchanged). The before-fix file is archived (above). The fix changed a gate result: investor-update 2.0.0's blind-set quality checks went from 51/57 (89%) against 54/57 (95%), which fails no-harm, to 57/57 (100%) against 56/57 (98%). Judge verdicts did not change. weekly-metrics-review's figures did not change.
- **A length cap added after the run.** rb-01 and rb-02 had no length check. They were given a 700-word quality cap, as rb-03 and the blind-set research-brief tasks already had, and the research-brief 2.0.0 dev run (now `evals/runs/archive/outcome-2026-12-09T2245Z-research-brief-v2.0.0.json`) was re-scored with `outcome recheck` (no model calls; outputs and verdicts unchanged). Its quality checks went from 79/81 (98%) against 72/81 (89%) to 79/87 (91%) against 74/87 (85%): research-brief 2.0.0 ran past the cap in all 6 runs of those two tasks. The v1 dev file was not re-scored. The 2.0.1 dev run was scored with the cap from the start.
- **research-brief v2.1.0, a rejected length fix.** v2.0.0 overshot the 700-word cap on briefs with no stated limit. v2.1.0 set a tighter default (whole reply under about 600 words; claims table 5 to 8 rows) and was tested on the dev tasks and the blind set, with-skill answers regenerated and without-skill answers reused (byte-identical prompts). There were two wording attempts. Only the second was judged: the first ("under about 650 words") still ran about 730 to 820 words on rb-01 and rb-02 and was dropped without judging; its outputs are not in the repo. The judged v2.1.0 scored 32 / 12 / 28 on dev (win rate 0.727, against v2.0.0's 0.909) and 23 / 11 / 20 on the blind set (0.676, against 0.875). Its quality checks were a little higher (87% and 90%, against 85% without the skill), but it was still over 700 words in 5 of 6 runs of rb-01 and rb-02 and 6 of 9 blind-set runs, and it lost content (competitors-and-risks 1 of 3 on the blind set; count-conflict 1 of 3 on dev). It was rejected on the dev result, and the blind set agreed. SKILL.md was restored byte for byte to v2.0.0. v2.0.0 stayed and still overshot (2.0.1, above, did not change the length rule): shortening it by instruction cost quality, so this was a known limitation of v2. Versions 3.1.0 and 3.1.1 write one page by default (the rule is about 400 words and never over 450), which was the repo owner's requirement. On blind set 5 the skill lost more judge verdicts than it won in both runs, and it went past its own 450-word ceiling in 1 of 15 answers in run 1 and 5 of 15 in run 2. The owner then changed the requirement: v3.2.0 lets a brief run to two pages (nine hundred words) when no length is asked. On blind set 6, the fresh test of that change, it won 32 and lost 20, which is ahead and not proven.
- **Reused without-skill answers.** The without-skill condition does not depend on the skill. Where a task prompt was byte-identical, without-skill answers from earlier runs, some from the previous round (PR #2), were reused rather than regenerated. They were re-blinded and re-judged with the new with-skill answers. Not every v2 run file's `meta.notes` says so. The table below was found by comparing the without-skill output text of every run file, archives included, with every other; each listed file's without-skill answers are all byte-identical to its source's, and its with-skill answers are new.

  | File | Without-skill answers from | Notes say so |
  |---|---|---|
  | `archive/outcome-2026-12-10T0030Z-research-brief.json` | `archive/outcome-2026-12-09T2245Z-research-brief-v2.0.0.json` (12 of 12), itself reused from the v1 dev file | yes |
  | `heldout/archive/heldout3-2026-12-10T0030Z-research-brief.json` | `heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.0.0.json` (9 of 9) | yes |
  | `archive/outcome-2026-12-10T0030Z-weekly-metrics-review.json` | `archive/outcome-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (12 of 12), itself reused from the copied-runs file | yes |
  | `heldout/archive/heldout-2026-12-10T0030Z-weekly-metrics-review.json` | `heldout/archive/heldout-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (9 of 9), itself reused from the v1 held-out file | yes |
  | `heldout/archive/heldout2-2026-12-10T0030Z-weekly-metrics-review.json` | `heldout/archive/heldout2-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (9 of 9), itself reused from the copied-runs file | yes |
  | `heldout/archive/heldout3-2026-12-10T0030Z-weekly-metrics-review.json` | `heldout/archive/heldout3-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (9 of 9), part of the before-check-fix run | yes |
  | `archive/outcome-2026-12-09T2245Z-research-brief-v2.0.0.json` | `archive/outcome-2026-12-09T2245Z-research-brief_founder-outreach-v1-dev.json` (12 of 12) | no |
  | `archive/outcome-2026-12-09T2245Z-founder-outreach.json` | the same v1 dev file (12 of 12) | yes |
  | `archive/outcome-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | `archive/outcome-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`, previous round (12 of 12) | no |
  | `heldout/archive/heldout-2026-12-09T2245Z-investor-update.json` | `heldout/archive/heldout-2026-12-09-investor-update-v1.json`, previous round (9 of 9) | yes |
  | `heldout/archive/heldout-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | `heldout/archive/heldout-2026-12-09-weekly-metrics-review-v1.json`, previous round (9 of 9) | yes |
  | `heldout/archive/heldout2-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | `heldout/archive/heldout2-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`, previous round (9 of 9) | yes |
  | `heldout/archive/heldout3-2026-12-09T2245Z-meeting-to-actions.json` (v1) | the v2 blind run, `heldout/archive/heldout3-2026-12-09T2245Z-iu_mta_wmr-before-check-fix.json` (9 of 9) | no |
  | `heldout/archive/heldout3-2026-12-09T2245Z-investor-update-v1-comparison.json` | the same v2 blind run (9 of 9) | no |
  | `heldout/archive/heldout-2026-12-09T2245Z-meeting-to-actions-v2-rejected.json` | `heldout/archive/heldout-2026-12-09-meeting-to-actions.json`, previous round (9 of 9) | no |
  | `archive/outcome-2026-12-09T2245Z-research-brief-v2.1-rejected.json` | the research-brief 2.0.0 dev run (12 of 12), itself reused from the v1 dev file | yes |
  | `heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.1-rejected.json` | `heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.0.0.json` (9 of 9) | yes |
  | previous round: `archive/outcome-2026-12-09T2200Z-weekly-metrics-review-v2.0.json` | `archive/outcome-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` (12 of 12) | no |
  | previous round: `heldout/archive/heldout-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` and `heldout/archive/heldout-2026-12-09T2200Z-weekly-metrics-review-v2.0.json` | `heldout/archive/heldout-2026-12-09-weekly-metrics-review-v1.json` (9 of 9 each) | no |
  | previous round: `heldout/archive/heldout2-2026-12-09T2200Z-weekly-metrics-review-v2.0.json` | `heldout/archive/heldout2-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` (9 of 9) | no |

  Paths are under `evals/runs/`, where the files are now. Not listed, because they are the same run and share their with-skill answers too: the investor-update 2.0.0 blind-set file, the archived weekly-metrics-review 2.1.0 blind file and the archived meeting-to-actions v2 blind file are parts of the before-check-fix run, and `archive/outcome-2026-12-09T1410Z-weekly-metrics-review.json` is part of the two-skill bot run. The blind-set founder-outreach file and the archived research-brief 2.0.0 blind file are not reuse either: all 15 v2 blind-set without-skill answers were written in one pass (the work folders show this; they are not in the repo), and these two files are the first to store theirs. The research-brief 2.0.0 file's notes call that "reused".
- **Judges and `cat`.** A few judge subagents opened the rules file with a shell `cat` instead of the Read tool. Harmless (read-only), noted for honesty.
- **One generator per run.** Earlier weekly-metrics-review v2.0 runs had a copied-output flaw (below). Every run in the v2 round used one generator subagent per (task, run, condition), and the freshness gate now fails identical outputs across runs of one task and condition, ignoring whitespace.

#### Earlier subagent runs

| File | Tasks | What it measured |
|---|---|---|
| `evals/runs/heldout/archive/heldout-2026-12-09-meeting-to-actions.json` | held-out set 1 | meeting-to-actions 1.0.0: 11 / 2 / 32; 100% / 100%. Gated until the v3 round, while the skill was still 1.0.0. Moved to the archive folder then, not changed |
| `evals/runs/heldout/archive/heldout-2026-12-09-weekly-metrics-review-v1.json` | held-out set 1 | weekly-metrics-review v1: 7 / 16 / 22. The run that showed v1 was worse than no skill |

The investor-update v1 file of the same batch is in the archive table of the skills-v2 round above.

#### Flawed first runs, kept as archives

The first weekly-metrics-review v2.0 runs had a method flaw. One generator subagent was given two runs of the same task and copied its first answer, so 8 of 10 tasks had two identical with-skill answers. The gate now fails any run file with identical output text across two runs of one task and condition, ignoring whitespace. All with-skill answers were regenerated with one generator per run, re-judged blind by Opus subagents and re-scored (the T2200Z files, since archived as v2.0). The three flawed files are kept, unchanged apart from their path. They measured weekly-metrics-review 2.0.0 on the original tasks, held-out set 1 and held-out set 2:

- `evals/runs/archive/outcome-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`
- `evals/runs/heldout/archive/heldout-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`
- `evals/runs/heldout/archive/heldout2-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`

### Files moved, not changed

When research-brief v3.2.0 replaced v3.1.1 (git records each of the four as a 100% rename):

- From `evals/runs/` to `evals/runs/archive/outcome-2026-12-10T1630Z-research-brief.json`, same file name (v3.1.1 on the development set).
- From `evals/runs/heldout/` to `evals/runs/heldout/archive/heldout5-2026-12-10T1630Z-research-brief.json`, same file name (v3.1.1 on blind set 5, run 2).
- From `evals/runs/` to `evals/runs/archive/`, with `-v3.1.1` added to the name: `trigger-2026-12-10-claude-haiku-5-5.json` became `trigger-2026-12-10-claude-haiku-5-5-v3.1.1.json`, and `trigger-2026-12-10-claude-sonnet-5-5.json` became `trigger-2026-12-10-claude-sonnet-5-5-v3.1.1.json`. The names were needed for the new trigger runs.
- The five v3.2.0 files (the three `2026-12-10T1730Z` research-brief files and the two new `trigger-2026-12-10-` files) are new and were not moved. The other four skills' eight `2026-12-10T1630Z` files stayed where they were.

When v3.1.1 replaced v3.1.0 (same file name in each case; git records each of the twelve as a 100% rename):

- From `evals/runs/` to `evals/runs/archive/`: `outcome-2026-12-10T1510Z-founder-outreach.json`, `outcome-2026-12-10T1510Z-investor-update.json`, `outcome-2026-12-10T1510Z-meeting-to-actions.json`, `outcome-2026-12-10T1510Z-research-brief.json`, `outcome-2026-12-10T1510Z-weekly-metrics-review.json` (v3.1.0 on the development set), and `trigger-2026-12-09-claude-haiku-5-5.json` and `trigger-2026-12-09-claude-sonnet-5-5.json` (the 9 December API trigger runs; still checked by `node evals/runs/verify-provenance.ts` at their archive paths, and still byte-identical to the bot's files).
- From `evals/runs/heldout/` to `evals/runs/heldout/archive/`: `heldout5-2026-12-10T1510Z-founder-outreach.json`, `heldout5-2026-12-10T1510Z-investor-update.json`, `heldout5-2026-12-10T1510Z-meeting-to-actions.json`, `heldout5-2026-12-10T1510Z-research-brief.json`, `heldout5-2026-12-10T1510Z-weekly-metrics-review.json` (v3.1.0 on blind set 5, the pre-registered run). That folder already held `heldout5-2026-12-10T1510Z-research-brief-before-misfile-fix.json`.
- The twelve v3.1.1 files (stamp 2026-12-10T1630Z, and the two `trigger-2026-12-10-` files of that time) were new then and were not moved. Four of them have been archived since (above).

In the v3 round, before that (git records each as a 100% rename, same file name):

- From `evals/runs/` to `evals/runs/archive/`: `outcome-2026-12-09.json`, `outcome-2026-12-09T2245Z-founder-outreach.json`, `outcome-2026-12-09T2245Z-investor-update.json`, `outcome-2026-12-10T0030Z-research-brief.json`, `outcome-2026-12-10T0030Z-weekly-metrics-review.json`.
- From `evals/runs/heldout/` to `evals/runs/heldout/archive/`: `heldout-2026-12-09-meeting-to-actions.json`, `heldout-2026-12-09T2245Z-investor-update.json`, `heldout-2026-12-10T0030Z-weekly-metrics-review.json`, `heldout2-2026-12-10T0030Z-weekly-metrics-review.json`, `heldout3-2026-12-09T2245Z-founder-outreach.json`, `heldout3-2026-12-09T2245Z-investor-update.json`, `heldout3-2026-12-09T2245Z-meeting-to-actions.json`, `heldout3-2026-12-10T0030Z-research-brief.json`, `heldout3-2026-12-10T0030Z-weekly-metrics-review.json`.
- The ten v3.0.0 files (stamp 2026-12-10T1040Z) were written in this round and archived in this round, when v3.1.0 replaced v3.0.0.
- The 47 older tasks moved from `evals/outcome/tasks` and the three former held-out folders to `evals/outcome/tasks-retired`. The 25 blind-set-4 tasks became `evals/outcome/tasks`.

In earlier rounds:

- `outcome-2026-12-09T1410Z-weekly-metrics-review.json` moved from `evals/runs/` to `evals/runs/archive/`. It is the old top-level run of weekly-metrics-review v1 (38 wins, 10 losses, 12 ties on the original tasks). It is the weekly-metrics-review part of the two-skill bot run described in part 1, with the same relation to the bot's file.
- `heldout-2026-12-09-weekly-metrics-review.json` moved from `evals/runs/heldout/` to `evals/runs/heldout/archive/` and was renamed `heldout-2026-12-09-weekly-metrics-review-v1.json`. It is the v1 held-out run (7 wins, 16 losses, 22 ties) that showed v1 was worse than no skill.
- The four skills-v2 moves are in the archive table of that round (three weekly-metrics-review v2.0 files and the investor-update v1 held-out file).
- The six moves for the re-run after review round 2 (research-brief 2.0.0 and weekly-metrics-review 2.1.0 files, given a version suffix) are in the same table.
