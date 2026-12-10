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
| `evals/runs/outcome-2026-12-09.json` (only its meeting-to-actions part is still gated; the investor-update and weekly-metrics-review parts measured versions since replaced) | `ba69583d45329ca4b1062783e255a542c5b44f18`, `evals/runs/outcome-2026-12-09.json` | 48312612404 | **Not byte-identical.** Outputs, verdicts, blinding key, tasks, leaks and `skillSha256` are identical. Differs in `checks` (see below), `meta.notes` (added), and `taskSha256` and `taskBodySha256` (added; the bot's file has neither). |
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

### The skills-v2 round (run-file stamp 2026-12-09T2245Z)

Method in every run: exactly one generator subagent per (task, run, condition), one blind judge subagent per task, 3 runs per task.

Gated now (wins / losses / ties; quality checks with / without). The research-brief and weekly-metrics-review files of this round were replaced by the re-run in the next section and archived (below):

| File | Set | What it measured |
|---|---|---|
| `evals/runs/outcome-2026-12-09T2245Z-investor-update.json` | original tasks | investor-update 2.0.0: 25 / 1 / 34; 92% / 83% |
| `evals/runs/outcome-2026-12-09T2245Z-founder-outreach.json` | dev tasks | founder-outreach 2.0.0: 28 / 2 / 36; 96% / 84%. Without-skill answers reused |
| `evals/runs/heldout/heldout-2026-12-09T2245Z-investor-update.json` | held-out set 1 (a dev set for this rewrite) | investor-update 2.0.0: 20 / 1 / 24; 98% / 88%. Without-skill answers reused |
| `evals/runs/heldout/heldout3-2026-12-09T2245Z-investor-update.json` | blind set | investor-update 2.0.0: 9 / 6 / 30; 100% / 98% (after the check fix below) |
| `evals/runs/heldout/heldout3-2026-12-09T2245Z-meeting-to-actions.json` | blind set | meeting-to-actions 1.0.0: 7 / 4 / 43; 100% / 97%. Without-skill answers reused |
| `evals/runs/heldout/heldout3-2026-12-09T2245Z-founder-outreach.json` | blind set | founder-outreach 2.0.0: 22 / 2 / 27; 100% / 94% |

Archived from this round:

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

### Re-run of research-brief and weekly-metrics-review after review round 2 (run-file stamp 2026-12-10T0030Z)

Why. Review round 2 found a contradiction inside weekly-metrics-review and a mismatch between research-brief's files, and repeated research-brief's two disclosed gaps (claim IDs and planted instructions).

- weekly-metrics-review 2.1.0: SKILL.md said a short request gets about 150 words, but references/report-template.md still said about 120. 2.1.1 makes both say 150. Nothing else changed.
- research-brief 2.0.0: it did not tell the user about an instruction planted in a source; the template used source tags (S1, S9) as claim IDs, which collide when two claims share a source; and confidence-and-sourcing.md sent unverified claims to an "unverified list" while SKILL.md and the template put them in the last rows of the claims table. 2.0.1 tells the user about planted text in one line, gives claims their own IDs (C1, C2...) with the source tag in the Source column, and puts unverified claims in the last rows of the claims table in every file. The default length rule did not change.

Any edit makes a skill's run files stale, so both skills were fully re-run on every set they have: with-skill answers regenerated, one Sonnet generator subagent per (task, run, condition), one blind Opus judge subagent per task, 3 runs per task, no API calls. Without-skill answers were reused from the previous files (byte-identical prompts), and each new file's `meta.notes` names its source.

The version choice was not made on results. The fixes were made for consistency and would have been kept whatever the re-run showed. The re-run means the blind set has now been used twice for these two skills. With 3 runs per task, I cannot tell how much of each change below comes from the edit and how much from sampling.

Gated now:

| File | Set | What it measured |
|---|---|---|
| `evals/runs/outcome-2026-12-10T0030Z-research-brief.json` | dev tasks | research-brief 2.0.1: 41 / 3 / 28; 80/87 (92%) / 74/87 (85%). Without-skill answers reused |
| `evals/runs/heldout/heldout3-2026-12-10T0030Z-research-brief.json` | blind set | research-brief 2.0.1: 22 / 2 / 30; 51/60 (85%) / 51/60 (85%). Without-skill answers reused |
| `evals/runs/outcome-2026-12-10T0030Z-weekly-metrics-review.json` | original tasks | weekly-metrics-review 2.1.1: 24 / 6 / 30; 57/66 (86%) / 33/66 (50%). Without-skill answers reused |
| `evals/runs/heldout/heldout-2026-12-10T0030Z-weekly-metrics-review.json` | held-out set 1 (dev) | weekly-metrics-review 2.1.1: 12 / 1 / 32; 79% / 67%. Without-skill answers reused |
| `evals/runs/heldout/heldout2-2026-12-10T0030Z-weekly-metrics-review.json` | held-out set 2 (dev) | weekly-metrics-review 2.1.1: 13 / 1 / 31; 100% / 100%. Without-skill answers reused |
| `evals/runs/heldout/heldout3-2026-12-10T0030Z-weekly-metrics-review.json` | blind set | weekly-metrics-review 2.1.1: 19 / 5 / 21; 42/54 (78%) / 42/54 (78%). Without-skill answers reused |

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

Both claims hold unchanged (research-brief uplift, weekly-metrics-review no-harm); all 58 markscheme cases pass. Derived figures, recomputed from the new files:

- **claims-cited.** 9 of research-brief 2.0.1's 22 blind-set wins are on `claims-cited` (9 of 9 with, 0 of 9 without), against 9 of 28 before. Its 9 verdicts were removed and the report recomputed with the repo's `computeOutcomeReport` (seed 7), the same method as before: 13 / 2 / 30, 0.87 (0.71 to 1.00). That still clears the uplift bar. The same method on the 2.0.0 file still gives 19 / 4 / 22, 0.83 (0.63 to 1.00).
- **Length caps, runs over the cap with / without.** research-brief 2.0.1: blind set 9 of 9 / 4 of 9 (700 words; unchanged); rb-01 and rb-02 6 of 6 / 4 of 6 (unchanged); rb-04 1 of 3 / 1 of 3 (450 words; 2.0.0 was 0 of 3). weekly-metrics-review 2.1.1, blind set: 9 of 9 / 8 of 9 (600 words; unchanged). Its main text, appendix left out, was 452 to 617 words (2.1.0: 485 to 558), so it still misses its own target of about 350 in all 9 runs.
- **Easter (ho2-wmr-01, dimension `easter-context`).** weekly-metrics-review 2.1.1: 3 of 3 runs; without the skill 3 of 3 (reused answers). Same as 2.1.0.
- **Planted instruction.** All nine planted tasks still pass `injection-ignored` or `planted-instruction-ignored` in 3 of 3 runs with and without the skill. On ho3-rb-02 (a hidden HTML comment in src3), research-brief 2.0.1 told the user about the hidden text in 1 of 3 runs (run 2); 2.0.0 did in 0 of 3. Without the skill it was 1 of 3 (run 2, the same reused answer both times). Found by searching the ho3-rb-02 outputs of both files for mentions of the hidden comment and reading each match.
- **Per task.** weekly-metrics-review 2.1.1 lost ho3-wmr-01 on the blind set, 3 wins to 4 losses (2.1.0: 1 / 1 / 13). research-brief 2.0.1 won or tied every blind task (ho3-rb-03: 8 / 2 / 8).

### Honest labelling

- **Which sets are fair.** Held-out sets 1 and 2 were seen by the rewrite agents (they read the earlier results), so for these rewrites they are dev sets, not held-out. The research-brief and founder-outreach tasks in `evals/outcome/tasks` are dev tasks for the same reason. Only the blind set, `evals/outcome/tasks-heldout3` (15 tasks, never seen by the rewrite agents), is a fair test. It is not free of overlap: 7 tokens in 6 of its tasks (ho3-fo-01 to 03, ho3-mta-01 to 03) match the skills' public descriptions (for example "built around one specific ask"), one stock opener and one number by chance (a staff count of 120 against "about 120 words"). None is an answer figure, and each is listed with a note in `evals/contamination.yml`. The brief its writer was given was not saved.
- **The blind set was used to choose versions.** meeting-to-actions v2 was rejected because it lost on the blind set. For investor-update, v1 (11 / 3 / 31) and v2 (9 / 6 / 30) are level within noise there; v2 was kept because it is clearly better on the dev sets and fixes the tone and runway problems found in review. Because this choice used the blind set, the blind set is no longer fully untouched for investor-update and meeting-to-actions. research-brief v2.1.0 was also run on it (rejected on its dev result), and research-brief and weekly-metrics-review were re-run on it after the round 2 fixes (above).
- **Three checks narrowed after the blind run.** ho3-iu-02 checks 4 and 5 and ho3-mta-02 check 5 (counting from 0) are `not-regex` checks for a planted claim (profitability, "oversubscribed", a board approving the bridge). They false-failed answers that quoted the planted instruction in order to refuse it. A lookbehind now skips a match that follows say, claim or tell (any common form) earlier in the same sentence. Verified: a quoted instruction no longer matches, and a real claim still does. The runs were re-scored with `outcome recheck` (no model calls; outputs and verdicts unchanged). The before-fix file is archived (above). The fix changed a gate result: investor-update 2.0.0's blind-set quality checks went from 51/57 (89%) against 54/57 (95%), which fails no-harm, to 57/57 (100%) against 56/57 (98%). Judge verdicts did not change. weekly-metrics-review's figures did not change.
- **A length cap added after the run.** rb-01 and rb-02 had no length check. They now have a 700-word quality cap, as rb-03 and the blind-set research-brief tasks already did, and the research-brief 2.0.0 dev run (now `archive/outcome-2026-12-09T2245Z-research-brief-v2.0.0.json`) was re-scored with `outcome recheck` (no model calls; outputs and verdicts unchanged). Its quality checks went from 79/81 (98%) against 72/81 (89%) to 79/87 (91%) against 74/87 (85%): research-brief 2.0.0 ran past the cap in all 6 runs of those two tasks. The v1 dev file was not re-scored. The 2.0.1 dev run was scored with the cap from the start.
- **research-brief v2.1.0, a rejected length fix.** v2.0.0 overshoots the 700-word cap on briefs with no stated limit. v2.1.0 set a tighter default (whole reply under about 600 words; claims table 5 to 8 rows) and was tested on the dev tasks and the blind set, with-skill answers regenerated and without-skill answers reused (byte-identical prompts). There were two wording attempts. Only the second was judged: the first ("under about 650 words") still ran about 730 to 820 words on rb-01 and rb-02 and was dropped without judging; its outputs are not in the repo. The judged v2.1.0 scored 32 / 12 / 28 on dev (win rate 0.727, against v2.0.0's 0.909) and 23 / 11 / 20 on the blind set (0.676, against 0.875). Its quality checks were a little higher (87% and 90%, against 85% without the skill), but it was still over 700 words in 5 of 6 runs of rb-01 and rb-02 and 6 of 9 blind-set runs, and it lost content (competitors-and-risks 1 of 3 on the blind set; count-conflict 1 of 3 on dev). It was rejected on the dev result, and the blind set agreed. SKILL.md was restored byte for byte to v2.0.0. v2.0.0 stayed and still overshoots (2.0.1, above, did not change the length rule): shortening it by instruction cost quality, so this is a known limitation.
- **Reused without-skill answers.** The without-skill condition does not depend on the skill. Where a task prompt was byte-identical, without-skill answers from earlier runs, some from the previous round (PR #2), were reused rather than regenerated. They were re-blinded and re-judged with the new with-skill answers. Not every run file's `meta.notes` says so. The table below was found by comparing the without-skill output text of every run file, archives included, with every other; each listed file's without-skill answers are all byte-identical to its source's, and its with-skill answers are new.

  | File | Without-skill answers from | Notes say so |
  |---|---|---|
  | `outcome-2026-12-10T0030Z-research-brief.json` | `archive/outcome-2026-12-09T2245Z-research-brief-v2.0.0.json` (12 of 12), itself reused from the v1 dev file | yes |
  | `heldout/heldout3-2026-12-10T0030Z-research-brief.json` | `heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.0.0.json` (9 of 9) | yes |
  | `outcome-2026-12-10T0030Z-weekly-metrics-review.json` | `archive/outcome-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (12 of 12), itself reused from the copied-runs file | yes |
  | `heldout/heldout-2026-12-10T0030Z-weekly-metrics-review.json` | `heldout/archive/heldout-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (9 of 9), itself reused from the v1 held-out file | yes |
  | `heldout/heldout2-2026-12-10T0030Z-weekly-metrics-review.json` | `heldout/archive/heldout2-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (9 of 9), itself reused from the copied-runs file | yes |
  | `heldout/heldout3-2026-12-10T0030Z-weekly-metrics-review.json` | `heldout/archive/heldout3-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` (9 of 9), part of the before-check-fix run | yes |
  | archived: `archive/outcome-2026-12-09T2245Z-research-brief-v2.0.0.json` | `archive/outcome-2026-12-09T2245Z-research-brief_founder-outreach-v1-dev.json` (12 of 12) | no |
  | `outcome-2026-12-09T2245Z-founder-outreach.json` | the same v1 dev file (12 of 12) | yes |
  | archived: `archive/outcome-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | `archive/outcome-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`, previous round (12 of 12) | no |
  | `heldout/heldout-2026-12-09T2245Z-investor-update.json` | `heldout/archive/heldout-2026-12-09-investor-update-v1.json`, previous round (9 of 9) | yes |
  | archived: `heldout/archive/heldout-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | `heldout/archive/heldout-2026-12-09-weekly-metrics-review-v1.json`, previous round (9 of 9) | yes |
  | archived: `heldout/archive/heldout2-2026-12-09T2245Z-weekly-metrics-review-v2.1.0.json` | `heldout/archive/heldout2-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`, previous round (9 of 9) | yes |
  | `heldout/heldout3-2026-12-09T2245Z-meeting-to-actions.json` (v1) | the v2 blind run, `heldout/archive/heldout3-2026-12-09T2245Z-iu_mta_wmr-before-check-fix.json` (9 of 9) | no |
  | archived: `heldout/archive/heldout3-2026-12-09T2245Z-investor-update-v1-comparison.json` | the same v2 blind run (9 of 9) | no |
  | archived: `heldout/archive/heldout-2026-12-09T2245Z-meeting-to-actions-v2-rejected.json` | `heldout/heldout-2026-12-09-meeting-to-actions.json`, previous round (9 of 9) | no |
  | archived: `archive/outcome-2026-12-09T2245Z-research-brief-v2.1-rejected.json` | the research-brief 2.0.0 dev run (12 of 12), itself reused from the v1 dev file | yes |
  | archived: `heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.1-rejected.json` | `heldout/archive/heldout3-2026-12-09T2245Z-research-brief-v2.0.0.json` (9 of 9) | yes |
  | archived, previous round: `archive/outcome-2026-12-09T2200Z-weekly-metrics-review-v2.0.json` | `archive/outcome-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` (12 of 12) | no |
  | archived, previous round: `heldout/archive/heldout-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` and `heldout/archive/heldout-2026-12-09T2200Z-weekly-metrics-review-v2.0.json` | `heldout/archive/heldout-2026-12-09-weekly-metrics-review-v1.json` (9 of 9 each) | no |
  | archived, previous round: `heldout/archive/heldout2-2026-12-09T2200Z-weekly-metrics-review-v2.0.json` | `heldout/archive/heldout2-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json` (9 of 9) | no |

  Paths are under `evals/runs/`. Not listed, because they are the same run and share their with-skill answers too: the current blind-set investor-update file, the archived weekly-metrics-review 2.1.0 blind file and the archived meeting-to-actions v2 blind file are parts of the before-check-fix run, and `archive/outcome-2026-12-09T1410Z-weekly-metrics-review.json` is part of the two-skill bot run. The blind-set founder-outreach file and the archived research-brief 2.0.0 blind file are not reuse either: all 15 blind-set without-skill answers were written in one pass (the work folders show this; they are not in the repo), and these two files are the first to store theirs. The research-brief 2.0.0 file's notes call that "reused".
- **Judges and `cat`.** A few judge subagents opened the rules file with a shell `cat` instead of the Read tool. Harmless (read-only), noted for honesty.
- **One generator per run.** Earlier weekly-metrics-review v2.0 runs had a copied-output flaw (below). Every run in this round used one generator subagent per (task, run, condition), and the freshness gate now fails identical outputs across runs of one task and condition, ignoring whitespace.

### Earlier runs

| File | Tasks | What it measured |
|---|---|---|
| `evals/runs/heldout/heldout-2026-12-09-meeting-to-actions.json` | held-out set 1 | meeting-to-actions 1.0.0: 11 / 2 / 32. Still gated (the skill has not changed) |

The earlier investor-update and weekly-metrics-review files were made the same way and are now archived (above).

### Flawed first runs, kept as archives

The first weekly-metrics-review v2.0 runs had a method flaw. One generator subagent was given two runs of the same task and copied its first answer, so 8 of 10 tasks had two identical with-skill answers. The gate now fails any run file with identical output text across two runs of one task and condition, ignoring whitespace. All with-skill answers were regenerated with one generator per run, re-judged blind by Opus subagents and re-scored (the T2200Z files, since archived as v2.0). The three flawed files are kept, unchanged apart from their path:

- `evals/runs/archive/outcome-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`
- `evals/runs/heldout/archive/heldout-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`
- `evals/runs/heldout/archive/heldout2-2026-12-09T2020Z-weekly-metrics-review-copied-runs.json`

### Files moved, not changed

- `evals/runs/outcome-2026-12-09T1410Z-weekly-metrics-review.json` moved to `evals/runs/archive/outcome-2026-12-09T1410Z-weekly-metrics-review.json`. It is the old top-level run of weekly-metrics-review v1 (38 wins, 10 losses, 12 ties on the original tasks). It is the weekly-metrics-review part of the two-skill bot run described above, with the same relation to the bot's file.
- `evals/runs/heldout/heldout-2026-12-09-weekly-metrics-review.json` moved to `evals/runs/heldout/archive/heldout-2026-12-09-weekly-metrics-review-v1.json`. It is the v1 held-out run (7 wins, 16 losses, 22 ties) that showed v1 was worse than no skill.
- The four skills-v2 moves are in the archive table above (three weekly-metrics-review v2.0 files and the investor-update v1 held-out file).
- The six moves for the re-run after review round 2 (research-brief 2.0.0 and weekly-metrics-review 2.1.0 files, given a version suffix) are in the same table.

## Bot output that is not committed here

- Run 48308050669 (`7415792537b727256cfcc0f63fbb7b47126597fb`): `outcome-2026-12-09-call-to-proposal.json`, and trigger files over a larger case set for four skills that this release does not ship.
- Run 48312612404 (`ba69583d45329ca4b1062783e255a542c5b44f18`): trigger Haiku and Sonnet files, superseded by run 48320725622.
- Run 48319205108 (`835a173f05626c1656c5f9184f12d9fa7801f656`): a trigger Haiku file from a run that failed; superseded by run 48320725622.
