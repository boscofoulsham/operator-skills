# Provenance of the run files

The `eval-run/*` branches on GitHub are kept on purpose: they hold the bot commits this file points to, so anyone can check the run files against them.

Every run file in the tables below was written by the `eval-live` workflow (`.github/workflows/eval-live.yml`), which runs the eval in API mode on a push to a branch named `eval-run/**` and commits the run files back to that branch as `github-actions[bot]` with the message `evals: live run 2026-12-09 [skip ci]`. This file records which bot commit and which GitHub Actions run produced each file, and whether the committed copy is the bot's file byte for byte. The method of every run file in the tables below is `anthropic-api` (see `meta.method`); the run files made later inside Claude Code are listed separately in "Runs made inside Claude Code"; outputs by `claude-sonnet-5-5`, judge `claude-opus-5-5`, trigger routers `claude-haiku-5-5` and `claude-sonnet-5-5`.

The `eval-run/*` branches may be deleted before release. The full commit SHAs and run ids below are what to keep: a run id stays valid (`https://github.com/boscofoulsham/operator-skills/actions/runs/<id>`) for as long as GitHub keeps the run, and a bot commit can be fetched by SHA while GitHub still has it. The `head_sha` of a run is the commit that was pushed; the bot commit is its direct child.

Check it yourself (needs the bot commits in the clone, for example `git fetch origin 'refs/heads/eval-run/*:refs/remotes/origin/eval-run/*'`):

```sh
node evals/runs/verify-provenance.ts
```

The script compares each file below with the file in its bot commit and prints byte identity, or which top-level fields differ. It exits 1 if the picks, outputs, verdicts or blinding key of any file differ.

## The runs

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

All bot commits have author `github-actions[bot]`.

## Committed files

| File in the repository | Bot commit (full SHA), file in it | Actions run | Relation to the bot's file |
|---|---|---|---|
| `evals/runs/outcome-2026-12-09.json` | `ba69583d45329ca4b1062783e255a542c5b44f18`, `evals/runs/outcome-2026-12-09.json` | 48312612404 | **Not byte-identical.** Outputs, verdicts, blinding key, tasks, leaks and `skillSha256` are identical. Differs in `checks` (see below), `meta.notes` (added), and `taskSha256` and `taskBodySha256` (added; the bot's file has neither). |
| `evals/runs/archive/outcome-2026-12-09T1410Z-weekly-metrics-review.json` (moved here from `evals/runs/`; see "Files moved" below) | `0b47bbc54ffdca3a2e76cc66af038c8f7831c9d4`, `evals/runs/outcome-2026-12-09T1410Z-meeting-to-actions_weekly-metrics-review.json` | 48320576985 | **A subset of a two-skill run.** The bot's file covers `meeting-to-actions` (4 tasks) and `weekly-metrics-review` (4 tasks); this file keeps the 4 weekly-metrics-review tasks. Compared on those tasks, `tasks`, `outputs`, `key`, `verdicts`, `checks`, `leaks` and `skillSha256` are identical. Differs in `meta` only: `meta.notes` says it is the weekly-metrics-review part, and the `usage` figures are those of the whole two-skill run (72 calls), as in the bot's file. |
| `evals/runs/trigger-2026-12-09-claude-haiku-5-5.json` | `799442c853ddffa9e89de05b813c5cfd95157c34`, same path | 48320725622 | Byte-identical. |
| `evals/runs/trigger-2026-12-09-claude-sonnet-5-5.json` | `799442c853ddffa9e89de05b813c5cfd95157c34`, same path | 48320725622 | Byte-identical. |

### What differs in `outcome-2026-12-09.json`

- **`checks`**: 98 of the 528 check results differ from the bot's. The bot computed them with the `checks:` that `task.yml` had when the run was made. They were re-scored from the stored outputs, with no model call, by `outcome recheck`, against the checks in the repository now (length targets, z-score checks marked as format, broader numeric regexes). The last re-score rewrote the two investor-update checks that failed every draft for quoting the founder's wrong claim in order to correct it (`iu-01` check 5, `iu-03` check 1, 12 results). The task bodies (prompts, inputs and rubric questions) did not change: see below.
- **`meta.notes`**: records the recheck. Nothing else in `meta` differs (date, models, method, seed, usage, runs).
- **`taskSha256`, `taskBodySha256`**: written by `outcome recheck`; they hash what is in the repository now.
- Not touched: `outputs`, `verdicts`, `key`, `tasks`, `leaks`, `skillSha256`.

### Task bodies are the ones the runs used

`taskBodySha256` is the hash of a task's `task.yml` without its `checks` plus its input files. It was computed for all twelve tasks at each of the eight pushed commits (`git archive <head_sha> evals/outcome/tasks`) and each of the eight bot commits, and compared with the tasks in the repository now. The result is the same for all sixteen: every task body is identical. So the current prompts, input files and rubric questions are the ones every committed outcome run was made with, and the stored outputs and verdicts answer these tasks. The whole-task hash (`taskSha256`, which includes the checks) differs from all pushed commits up to `d8a234e`, because the checks were rewritten after those runs (the re-score described above), and from `29ce045` on it differs only for `iu-01` and `iu-03`, the two tasks whose checks were rewritten in this review.

## Archived files

Archived files are earlier runs that were superseded. They are byte-identical to the bot's file in the first bot commit that has it (the bot's run branches renamed some of these files later; the name below is the name in the bot commit).

| File in `evals/runs/archive/` | Bot commit (full SHA), file in it | Actions run | Relation |
|---|---|---|---|
| `outcome-2026-12-09-round0.json` | `955100b5dbe6be78c86c97300ca8ae2e60447175`, `evals/runs/outcome-2026-12-09.json` | 48302092851 | Byte-identical. |
| `outcome-2026-12-09T1340Z-weekly-metrics-review-round1.json` | `f6a035a545dd09d88885b1378564020a596483b8`, `evals/runs/outcome-2026-12-09T1340Z-weekly-metrics-review.json` | 48314941788 | Byte-identical. |
| `outcome-2026-12-09T1410Z-meeting-to-actions_weekly-metrics-review.json` | `0b47bbc54ffdca3a2e76cc66af038c8f7831c9d4`, same path | 48320576985 | Byte-identical. This is the full two-skill run; its `meeting-to-actions` part is archived because that skill version was reverted. |
| `trigger-2026-12-09-claude-haiku-5-5-before-research-brief-fix.json` | `955100b5dbe6be78c86c97300ca8ae2e60447175`, `evals/runs/trigger-2026-12-09-claude-haiku-5-5.json` | 48302092851 | Byte-identical. |
| `trigger-2026-12-09-claude-sonnet-5-5-before-research-brief-fix.json` | `955100b5dbe6be78c86c97300ca8ae2e60447175`, `evals/runs/trigger-2026-12-09-claude-sonnet-5-5.json` | 48302092851 | Byte-identical. |
| `trigger-2026-12-09-claude-haiku-5-5-round0.json` | `354308a0cec6ddab04782e09398f1ba20d30c89a`, `evals/runs/trigger-2026-12-09-claude-haiku-5-5.json` | 48307201508 | Byte-identical. |
| `trigger-2026-12-09-claude-sonnet-5-5-round0.json` | `354308a0cec6ddab04782e09398f1ba20d30c89a`, `evals/runs/trigger-2026-12-09-claude-sonnet-5-5.json` | 48307201508 | Byte-identical. |

## Runs made inside Claude Code (no bot commit)

Every run file in this section was made after the first release candidate, with no GitHub Actions run and no API call. Claude Sonnet 5.5 subagents wrote the answers inside Claude Code and Claude Opus 5.5 subagents judged them blind (`meta.method` is `claude-code-subagent`, seed 7, 3 runs per task). So there is no bot commit to compare them with, and `node evals/runs/verify-provenance.ts` does not cover them. What backs them is the run file itself, which stores every output, verdict and blinding key, and `outcome report`, which recomputes every figure from it.

| File | Tasks | What it measured |
|---|---|---|
| `evals/runs/outcome-2026-12-09T2200Z-weekly-metrics-review.json` | the 4 original `weekly-metrics-review` tasks | weekly-metrics-review v2.0.0, with and without the skill. 23 wins, 9 losses, 28 ties. |
| `evals/runs/heldout/heldout-2026-12-09T2200Z-weekly-metrics-review.json` | `evals/outcome/tasks-heldout/weekly-metrics-review` (3 tasks) | v2.0.0 on the first held-out set. Not independent: the rewrite was briefed from the judges' reasons on this set. 11 wins, 8 losses, 26 ties. |
| `evals/runs/heldout/heldout2-2026-12-09T2200Z-weekly-metrics-review.json` | `evals/outcome/tasks-heldout2/weekly-metrics-review` (3 tasks) | v2.0.0 on tasks written after the rewrite was briefed, by an agent that never saw the skill. The fair test on figures, though it uses the same kind of task the v2 rewrite targeted (derived rates moving against headline counts). 12 wins, 5 losses, 28 ties. |

The two earlier held-out files, `evals/runs/heldout/heldout-2026-12-09-investor-update.json` and `evals/runs/heldout/heldout-2026-12-09-meeting-to-actions.json`, were made the same way (Claude Code subagents, no API calls). They have no bot commit either.

### Flawed first runs, kept as archives

The first version 2 runs had a method flaw. One generator subagent was given two runs of the same task and copied its first answer, so 8 of 10 tasks had two identical with-skill answers. The gate now fails any run file with identical output text across two runs of one task and condition. All with-skill answers were regenerated with one generator per run, re-judged blind by Opus subagents and re-scored. The without-skill answers are unchanged. The three flawed files are kept, unchanged apart from their path:

- `evals/runs/archive/outcome-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` (replaced by the T2200Z original-tasks file above)
- `evals/runs/heldout/archive/heldout-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` (replaced by the T2200Z first held-out file above)
- `evals/runs/heldout/archive/heldout2-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` (replaced by the T2200Z fresh-set file above)

### Files moved, not changed

- `evals/runs/outcome-2026-12-09T1410Z-weekly-metrics-review.json` moved to `evals/runs/archive/outcome-2026-12-09T1410Z-weekly-metrics-review.json`. It is the old top-level run of weekly-metrics-review v1 (38 wins, 10 losses, 12 ties on the original tasks), superseded by the v2 run above. The file is the same; only its path changed. It is the weekly-metrics-review part of the two-skill bot run described above, with the same relation to the bot's file.
- `evals/runs/heldout/heldout-2026-12-09-weekly-metrics-review.json` moved to `evals/runs/heldout/archive/heldout-2026-12-09-weekly-metrics-review-v1.json`. It is the v1 held-out run (7 wins, 16 losses, 22 ties) that showed v1 was worse than no skill. It is kept because the v2 rewrite followed from it.

## Bot output that is not committed here

- Run 48308050669 (`7415792537b727256cfcc0f63fbb7b47126597fb`): `outcome-2026-12-09-call-to-proposal.json`, and trigger files over a larger case set for four skills that this release does not ship.
- Run 48312612404 (`ba69583d45329ca4b1062783e255a542c5b44f18`): trigger Haiku and Sonnet files, superseded by run 48320725622.
- Run 48319205108 (`835a173f05626c1656c5f9184f12d9fa7801f656`): a trigger Haiku file from a run that failed; superseded by run 48320725622.
