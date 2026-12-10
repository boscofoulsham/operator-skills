# Evals

Each skill in this repository is tested three ways: does it trigger when it should, does it make the output better, and is it safe to install. This folder holds the cases and the committed run files. The code is in `src/evals/` and runs through `skillcheck evals`, which is `node src/cli.ts evals` from a clone.

| Eval | Question | Needs a model? | Cases |
|---|---|---|---|
| Trigger | Does a router pick the right skill, or none? | Yes | `evals/trigger/cases.yml` |
| Outcome | Is the output better with the skill than without it? | Yes | `evals/outcome/tasks/<skill>/<task>/task.yml` (the development set, 25 tasks), `evals/outcome/tasks-heldout5/` (blind set 5, 25 tasks), `evals/outcome/tasks-heldout6/` (blind set 6, 5 research-brief tasks) and `evals/outcome/tasks-retired/` (47 older tasks, not gated) |
| markscheme CI suite | Do lint, scan, the fixtures and the committed numbers still hold? | No | `markscheme.yml` |

A rule runs through all of it: a check that did not run is reported as skipped and never counts as a pass. Without `ANTHROPIC_API_KEY`, the `run` commands print `SKIPPED: no ANTHROPIC_API_KEY, so nothing was run and no file was written. Skipped is not a pass.` and write nothing. They still exit 0, so a CI job without the secret is not red, but the log and the job summary say SKIPPED.

Exit codes: 0 fine, 1 a threshold was missed or a run file no longer matches the current skills, 2 bad usage or invalid input.

## Two ways to get model answers

**API mode** (`trigger run`, `outcome run`) calls the Anthropic Messages API directly with `fetch` and needs `ANTHROPIC_API_KEY`. Model output is untrusted: it is parsed strictly, and anything outside the allowed set (an unknown skill, extra keys, prose around the JSON) fails the whole run rather than being counted as "none". A trigger answer that cannot be parsed is asked once more, with the same message plus the line "(Reply with only the JSON object.)"; a second failure fails the run. Requests retry on 429 and 5xx with backoff, at most four tries each. `--concurrency` defaults to 4. `--max-calls` (default 400) stops a run before it spends more, and the run files record total calls and tokens in `meta.usage`.

**Packet mode** (`prepare`, then `score`) writes self-contained packets to a work folder. Someone else answers them (for example Claude Code subagents) into a picks or verdicts file, and `score` computes everything. It needs no API key. Work folders live in `.eval-work/` and are not committed. Packet mode trusts file names: an answer is scored as the answer to whichever task it is saved under. Check that before judging (see "Check your outputs are filed under the right task" below).

## Trigger eval

The router sees a catalogue (each skill's name and description, order shuffled by seed) and one user message, and must name a skill or none. Cases are in `evals/trigger/cases.yml` with a `dev` and a `test` split. Expected labels never reach the work folder, and packet ids are opaque hashes (`q-...`) because ids such as `iu-pos-01` would give the answer away.

Metrics, for each skill s over the scored cases:

- tp: expected s and picked s. fp: picked s and expected something else (another skill or none). fn: expected s and picked something else.
- precision = tp / (tp + fp), recall = tp / (tp + fn), F1 = 2PR / (P + R). Each is 0 when its denominator is 0, so a skill that is never picked scores precision 0 rather than getting credit for having no evidence.
- Macro F1 is the unweighted mean of the per-skill F1. Accuracy counts every case, including expected-none ones.
- The report ends with a confusion matrix: rows are what was expected (including `none`), columns what was picked.

## Outcome eval

For each task and run (default 3) the harness builds two prompts. The with-skill prompt is the skill's `SKILL.md`, its `references/` files and any script the skill mentions (as text, with a note that the model may run it only if it has code execution), followed by exactly the without-skill prompt: the task and its input files, which are marked as data. So in the with-skill condition the skill's `SKILL.md` and references are given to the generator as context, which is how a loaded skill behaves. Generation ran without code execution: the model never ran a skill's script, so an output that quotes script results was worked by hand (a skill that tells the model to run code is measured on its fallback path). A judge then sees the two outputs labelled A and B, with no mention of skills or conditions. Which condition is A is balanced across pairs (half each) and shuffled by seed; the key is kept in `key.json`, outside `judge/`.

The harness makes one judge call per (task, run) pair; the judge returns a separate verdict for each rubric dimension: does A meet it, does B meet it, which is better (A, B or tie), and one sentence why. The dimensions of a pair are therefore judged in the same call and can influence each other. Answers are JSON lines matching `DimensionVerdict`. `outcome score` unblinds them, runs the deterministic checks from `task.yml` on every output and reports, per skill:

- **Pairwise results** of with-skill over without-skill, counted per (task, run, dimension) verdict: wins, losses and ties out of N. From those the report shows:
  - the **win rate excluding ties**, wins / (wins + losses), `n/a` if there are no decisive verdicts (never 0 or 1 by default);
  - the **score with ties as half a win**, (wins + ties / 2) / N;
  - the **Wilson 95% interval** for the tie-excluded win rate (reported, labelled as Wilson, and not the gate). It treats the verdicts as independent, which they are not (the dimensions of one task and run are correlated), so it is too narrow, and the report says so;
  - a **task-clustered bootstrap 95% interval**, which is the interval the CI gate uses: tasks are resampled with replacement (as many as there are), the decisive wins and losses of the drawn tasks are added up, and wins / (wins + losses) is recorded. 10,000 resamples, seeded with the run's seed, so recomputing gives the same interval; resamples with no decisive verdict are skipped; the interval is the 2.5th and 97.5th percentile. Resampling tasks respects the correlation inside a task. With few tasks it is coarse, and with one task it collapses to a point;
  - **per-task decisive wins**, losses and ties, so a reader can see whether the uplift rests on one task.
- **Per-dimension pass rates** for both conditions.
- **Deterministic check pass rates**, quality checks and format checks separately (see below).
- **pass^k**: the fraction of tasks where the condition passes every dimension and every quality check in all k runs. **Mean pass@1**: the fraction of all (task, run) attempts that pass every dimension and every quality check. Format checks are left out of both.
- **Blinding leaks** per skill: how many outputs could reveal their condition (see below).

Checks in `task.yml`: `contains` (case sensitive), `icontains`, `regex`, `not-regex` and `max-words`. `max-words` may carry `before: <regex>`: only the words before the first (multiline) match are counted, so a trailing "Appendix: working" or "Questions" list is excluded. Each check may carry `kind: quality` (the default) or `kind: format`. The test is "would a competent analyst without this skill be expected to write this?". If yes, the check is quality: content a reader needs (a figure, a flagged gap, a hedge). If not, it is format: it only tests the skill's own method or house conventions (the literal word "unassigned", `[missing` markers, dash bans, tag formats, and z-score values, which only the skill's own script method produces). The 55 gated tasks have no format checks today; those examples are from the retired tasks.

Length checks on the gated tasks. Each of the 55 gated tasks (the development set, blind set 5 and blind set 6) has exactly one `max-words` check. It is a quality check and it has no `before`, so it counts the whole reply. The writer of each blind set set each limit about 20% above what its own tight, complete answer needed, or at the user's stated limit plus 10% where the prompt states one (the briefs are `evals/outcome/tasks/BRIEF.md`, `evals/outcome/tasks-heldout5/BRIEF.md` and `evals/outcome/tasks-heldout6/BRIEF.md`). The limits run from 115 to 550 words on the development set, from 90 to 500 on blind set 5 and from 165 to 540 on blind set 6. `tests/evals/gate.test.ts` pins every limit, task by task. The limits are tight. On blind sets 5 and 6 most answers went over them, with and without the skill (see "Task sets and results").

The older tasks' length checks are with the retired tasks in `evals/outcome/tasks-retired`: caps of 150 to 720 words, some counted with `before`, three founder-outreach tasks bounded by a regex on the code block, and nine tasks with no length check at all (ho-iu-01 to 03, ho2-wmr-01 to 03 and ho3-iu-01 to 03). They are not gated. The same test pins them, so the record of what the archived runs measured cannot change unnoticed.

A length overshoot shows up in the quality pass rates and pass^k. Quality and format pass rates are reported separately, and only quality checks count towards pass^k and pass@1. Numeric checks accept equivalent figures: a regex such as `13[34](\.\d+)?\s*%` matches 133.93%, 133.9% and 134%. A regex may be written `/pattern/flags`, with a leading `(?i)` style group (translated to flags, since JavaScript lacks it) or as a bare pattern. An invalid regex stops loading with the file name.

## Blinding leaks

The judge sees A and B with no mention of skills, but an output can give itself away. The harness flags, stores in the run file (`leaks`) and prints, in API and packet mode, every output that mentions "the skill", `SKILL.md`, "I cannot run code" or "I can't run code", a script file name from a skill (for example `metrics.py`) or a skill name. The report shows the count per skill, split by condition, and lists each one. This is detection only: outputs are not edited and judging is unchanged. Treat a run with many with-skill leaks as one where the judge may have known which side was which. A run file without a `leaks` field was made before this check, so its leak count is unknown (not zero).

## Staleness: run files must match the current skills

A committed number is only worth something while the skill it measured is unchanged. Every run file records what it measured:

- Trigger run files record `catalogueSha256`, the hash of the catalogue text (names and descriptions, in the run's seeded order) that the router saw.
- Outcome run files record `skillSha256`, a hash per measured skill of its whole folder (sorted relative paths and file bytes), taken when the outputs were generated.

`trigger report --skills DIR` and `outcome report --skills DIR` recompute those hashes from the current skills and exit 1 with a message ending in "re-run needed" on a mismatch. An outcome run file with no recorded hash (made before this check) counts as a mismatch, never as a pass. The CI gate always passes `--skills skills`.

The same gate also checks the **inputs** the numbers were computed from, so a label or a check cannot be edited without a re-run:

- Trigger run files record `casesSha256`: the sha256 of the canonical parsed cases (id, expected, split, prompt, sorted by id) that the picks cover. `trigger run` and `trigger score` write it. Editing an `expected` label, a prompt or a split in `evals/trigger/cases.yml` changes the hash, and the run file fails as stale ("re-run needed").
- Outcome run files record `taskSha256`: per task, the sha256 of `task.yml` (raw bytes) and each input file it lists. `outcome run`, `outcome score` and `outcome recheck` write it (a checks-only edit changes it, which is what `outcome recheck` is for). Raising a `max-words` limit or editing a check or an input changes the hash and fails the run file.
- Outcome run files also record `taskBodySha256`: per task, the sha256 of `task.yml` with its `checks` key removed (parsed, so comments, spacing and key order do not matter) plus every input file. It is the part of the task that the stored outputs and verdicts depend on: the prompt, the inputs and the rubric questions. The checks are the only part that can be re-scored without a model.
- Run files committed before these fields existed cannot record them. `evals/runs/inputs.lock.json`, written by `skillcheck evals lock`, holds the hashes for those files, by run file name (`casesSha256` for trigger files, `taskSha256` and `taskBodySha256` for outcome files). The gate uses a run file's own recorded hash if it has one, else the lock entry. A run file with neither fails as "inputs unverified, re-run or lock needed". When only the checks changed (the body hash still matches), the gate says so and points at `outcome recheck`; when the body changed it says re-run needed.
- **The lock is a reviewed record, not a build artefact.** It is how old run files are tied to the inputs they were made with, so anything that changes it shows in the diff and needs a person to read that diff. `skillcheck evals lock` is append-only: it adds entries for run files that record no hashes of their own, and refuses (exit 1, naming each entry) to change or drop an existing entry. `--force` rewrites it, and prints every added, changed and removed entry hash by hash. It never writes an entry for a run file that records its own hashes. The suite checks the other direction: the case `lock-agrees-with-run-files` fails if any lock entry disagrees with the hashes a run file records itself, or names a file that does not exist, so a lock cannot be re-cut to contradict a run file.
- `outcome recheck` re-scores the stored outputs against the current `checks:` without a model call, and it refuses unless the checks are the only difference from what the run was made with. It compares each task's current body hash with the one the run recorded (in the run file, else in the lock) and the run file's dimension ids with `task.yml`. If a prompt, an input file or a rubric question changed, or if no body hash is recorded at all, it exits 1 with a message naming each task and writes nothing: the stored outputs and verdicts then describe a different task and the eval has to be re-run. Only on success does it rewrite the file's `checks`, `taskSha256` and `taskBodySha256`, add a note to `meta.notes`, and update that file's lock entry. Review the diff of a recheck commit: outputs and verdicts must be unchanged.

The lock in the repository has four entries: the two 9 December trigger files, which were the gated trigger runs until v3.1.1, and two outcome files of the first round. All four files are now in `evals/runs/archive/` under the names they had before (the `lock-consistency` case looks there too, so a superseded file's entry still has a file to agree with). The two trigger files gated today, of 10 December, record their own `casesSha256` and need no entry. The lock was generated from the inputs at the time it was added, and `taskBodySha256` was added to it afterwards. The claim that the task bodies were the ones those first runs used was checked against git: the bodies at the `eval-run/*` commits that produced each run file (see `evals/runs/PROVENANCE.md`) hash identically, for all twelve original tasks. Those twelve tasks are now in `evals/outcome/tasks-retired`, moved without change. What changed after those runs is the `checks:` of those tasks, which were re-scored from the stored outputs with `outcome recheck`, so that run file vouches for the checks the tasks have now, not the checks in force when the outputs were written. The generated outputs and the judge verdicts do not depend on the checks. Every outcome run file of the current round records its own hashes and needs no lock entry, and no check was changed after any blind run of this round.

A check on a wrong claim from the founder's notes (for example "about 3 months" of runway) must test that the draft does not assert it, not that the words are absent: drafts quote the claim to correct it ("your notes say about 3 months, but it is 2.5"). Such a check fails only on a line that has the claim and no quotation marks or correcting words (`but`, `not`, `your notes`, ...).

## Task sets and results

There are four task folders. Three are gated.

- **The development set**, `evals/outcome/tasks/<skill>/` (25 tasks, 5 per skill, ids `ho4-`). These were blind set 4. They were written blind, pre-registered (`evals/outcome/BLIND4-PREREGISTRATION.md`) and run once on skills v3.0.0. The v3.1.0 edits were then made against them, so results on them show fit, not general quality. Many of the rules added in v3.1.0 were written from one of these tasks each (see "Disclosures for this round"). Version 3.1.1 was measured on them again, and so was research-brief 3.2.0. Their writer's brief is `evals/outcome/tasks/BRIEF.md`.
- **Blind set 5**, `evals/outcome/tasks-heldout5/<skill>/` (25 tasks, 5 per skill, ids `ho5-`). The fresh test. Its writer was told not to open the skills, the eval work folders or the run files, and was given each skill's public description. The fingerprint of the task files, the skill-folder hashes and the plan were committed in `evals/outcome/BLIND5-PREREGISTRATION.md` before any answer was generated. The tasks were kept outside the repository while the skills were edited. Its brief is `evals/outcome/tasks-heldout5/BRIEF.md`. The set was run twice:
  - **Run 1** is the pre-registered run, on skills v3.1.0. It is the blind test.
  - **Run 2** repeats it on v3.1.1, which is still the current text of four of the five skills. It is a repeat on a set that had already been seen, not a second blind test. The rule for reading the two runs together was committed before any run-2 answer was generated (`evals/outcome/BLIND5-RERUN-NOTE.md`): each skill's claim is the lower of the levels the two runs support, and a skill that lost more judge verdicts than it won in either run gets `reported`.
  - **The writer could have read the skills.** Its brief told it to check its tasks with `outcome prepare ... --skills skills`. That command writes each task's with-skill prompt, which contains the full skill text, into the writer's scratch folder. Blind set 4's brief had the same line. The writer reported that it never opened the skills, and that cannot be proved either way. So "written by an agent that never saw the skills" is what was asked for, not something this repository can show. "Adding a skill and its cases" below says how to check a new set without the skill text on disk.
  - **A third run, for research-brief only.** research-brief 3.2.0 was run on this set because the gate needs a run on the current text. It is not a blind test of 3.2.0: that version was written because of what this set showed. Its claim here stays `reported` whatever the run shows, as the blind set 6 pre-registration said before the run.
- **Blind set 6**, `evals/outcome/tasks-heldout6/research-brief/` (5 tasks, research-brief only, ids `ho6-rb-01` to `ho6-rb-05`). The only fresh test of research-brief 3.2.0. The fingerprint of the task files, the skill-folder hash and the plan were committed in `evals/outcome/BLIND6-PREREGISTRATION.md` before any answer was generated, and the set was run once. Its brief is `evals/outcome/tasks-heldout6/BRIEF.md`: blind set 5's brief cut down to one skill, with the weakness above closed.
  - **The skill text was not on disk where the writer worked.** A fresh agent worked in a copy of the project with the `skills` folder removed, and checked its tasks against a stand-in skill that holds no instructions. It could still have opened the real repository on the same machine. It was told not to and reported that it did not. That cannot be proved.
  - **The writer did not describe its tasks.** Its report to the agent that changed the skill said only that five tasks were written and validated, and named two small doubts about its own checks.
  - **One thing was known before the pre-registration.** The 3.2.0 text was run once on the development set first. That run is the gated development file. The text was not edited after it, and the pre-registration says so.
  - **It is small.** Five tasks give a wide interval. A result that is ahead but not uplift is reported as not proven.
- **Retired tasks**, `evals/outcome/tasks-retired/<skill>/` (47 tasks). Every task from earlier rounds: the original tasks (ids `iu-`, `mta-`, `wmr-`, `rb-`, `fo-`) and the former held-out sets 1, 2 and 3 (ids `ho-`, `ho2-`, `ho3-`). Versions 1 to 3.0.0 were tuned on them. They are not gated and the contamination test does not scan them. Versions 3.1.0, 3.1.1 and research-brief 3.2.0 were not measured on them, so I do not know whether they do better or worse there.

Run files. There are 13 gated files.

- For investor-update, meeting-to-actions, weekly-metrics-review and founder-outreach (v3.1.1): `evals/runs/outcome-2026-12-10T1630Z-<skill>.json` (development set) and `evals/runs/heldout/heldout5-2026-12-10T1630Z-<skill>.json` (blind set 5, run 2).
- For research-brief (v3.2.0): `evals/runs/outcome-2026-12-10T1730Z-research-brief.json` (development set), `evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json` (blind set 6, the fresh test) and `evals/runs/heldout/heldout5-2026-12-10T1730Z-research-brief.json` (blind set 5, a third run, not a blind test).
- The two trigger runs, `evals/runs/trigger-2026-12-10-claude-<router>-5-5.json`, re-made for research-brief's new description.

Not gated, because the gate reads only files that match the current skill text:

- Run 1 of blind set 5, the pre-registered run: `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-<skill>.json`.
- The v3.1.0 run on the development set: `evals/runs/archive/outcome-2026-12-10T1510Z-<skill>.json`.
- research-brief v3.1.1: `evals/runs/archive/outcome-2026-12-10T1630Z-research-brief.json` (development set) and `evals/runs/heldout/archive/heldout5-2026-12-10T1630Z-research-brief.json` (blind set 5, run 2).
- The trigger runs on the v3.1.1 descriptions: `evals/runs/archive/trigger-2026-12-10-claude-<router>-5-5-v3.1.1.json`.

Other superseded, rejected and earlier files are in the same two archive folders. `evals/runs/PROVENANCE.md` lists every file.

How the runs were made. Inside Claude Code, with no API calls (method `claude-code-subagent`), seed 7, 3 runs per task. Claude Sonnet 5.5 subagents wrote the answers: one subagent per run of a set, one per run and condition on the blind sets, and never two runs of one task in one subagent. Claude Opus 5.5 subagents judged blind, one per task. The packet-mode commands below are how to do the same. Which answers were fresh:

- **Blind set 5, run 1.** Both conditions generated fresh.
- **Blind set 5, run 2.** With-skill answers generated fresh, by one Sonnet subagent per run of a skill (15 in all). Without-skill answers reused from run 1 (same prompts, byte for byte). 25 fresh blind Opus judges, one per task. So the two runs are not independent on the without-skill side.
- **The development set, both versions.** With-skill answers generated fresh (15 generator subagents for the v3.1.1 run). Without-skill answers are the ones generated for the v3.0.0 blind-set-4 run (same prompts, byte for byte), re-blinded and re-judged against the new with-skill answers by 25 fresh blind judges.
- **The trigger runs of 10 December.** Version 3.1.1 changed three descriptions, so the routers were run again. Four router subagents per router model, 25 cases each, no API calls. The 9 December runs they replace were API runs by the `eval-live` bot and are in `evals/runs/archive/`. Both new runs score macro F1 1.000 and accuracy 1.000 over the 100 cases, and 1.000 over the 50 cases of the test split. Every case had been seen by the time those three descriptions were rewritten, so for them the test split is no longer held out. research-brief 3.2.0 changed its description again, so the routers were run once more the same day, the same way. Those two files are the gated ones, under the same file names. The runs on the v3.1.1 descriptions are in `evals/runs/archive/` with `-v3.1.1` added to their names. Both new runs again score macro F1 1.000 over the 100 cases and 1.000 over the 50 cases of the test split.
- **Blind set 6 (research-brief 3.2.0).** Run once. Both conditions generated fresh, by one Sonnet subagent per run and condition (6 in all). 5 fresh blind Opus judges, one per task.
- **research-brief 3.2.0 on the development set.** With-skill answers generated fresh. Without-skill answers reused from the v3.0.0 blind-set-4 run, as for the earlier versions. This run was made before the blind set 6 pre-registration, and the text was not edited after it.
- **research-brief 3.2.0 on blind set 5, the third run.** With-skill answers generated fresh. Without-skill answers reused from run 1, so all three runs share them.

Every answer of run 2 and of the v3.1.1 development run was checked for being filed under the wrong task before it was judged (see "Check your outputs are filed under the right task"). On blind set 5 the check covered all 150 answers and flagged two with-skill answers to ho5-wmr-01 as possible matches for ho5-iu-02. I read both. They are answers to ho5-wmr-01, so nothing was misfiled. On the development set it covered 150 answers and flagged none. The same check was run on research-brief 3.2.0's answers before judging: 30 answers on blind set 6 and 30 on blind set 5, none flagged.

### Results, research-brief v3.2.0

Won, lost and tied are per-dimension judge verdicts, with the skill against without it. The win rate leaves ties out. The interval is the task-clustered bootstrap 95% interval; with 5 tasks it is rough, so read the counts first. Quality checks are the deterministic checks, not the judge.

What changed and why. On blind set 5 the one-page research-brief lost more verdicts than it won in both runs, mostly on the tasks that asked for no particular length. The owner of this repository then decided that a brief may run longer when no length is asked, capped at two pages. Version 3.2.0 makes that change (commit `2884911`). `git diff ef9c45f 2884911 -- skills/research-brief` is all of it: 15 insertions and 12 deletions in 2 files, `SKILL.md` and `references/brief-template.md`.

- With no length from the user, the brief is as long as the asks need and never over two pages (nine hundred words). One narrow question still gets a page or less. Before, it was one page, 450 words at most.
- On a second page Findings may run to 12 lines and Risks to 5. No other part gets longer.
- The fuller version that is written only on request is now 1,000 to 1,400 words (it was 750 to 950).
- The description says the same. A length the user gives is still hard.

The other four skills are unchanged at 3.1.1. The change was made because of what blind set 5 showed, so blind set 5 cannot test it. Blind set 6 is the test.

| research-brief 3.2.0 on | Won / lost / tied | Win rate (interval) | Quality checks, with / without | Per task (won / lost / tied), tasks 01 to 05 | Claim CI holds it to |
|---|---|---|---|---|---|
| Blind set 6, pre-registered, run once. The fresh test | 32 / 20 / 32 | 0.62 (0.46 to 0.80) | 63/75 (84%) / 63/75 (84%) | 3/5/10, 2/2/11, 7/5/6, 12/1/2, 8/7/3 | no-harm |
| Blind set 5, a third run. Not a blind test | 21 / 15 / 45 | 0.58 (0.44 to 0.68) | 81/90 (90%) / 77/90 (86%) | 5/2/8, 2/1/12, 9/5/4, 3/5/7, 2/2/14 | reported (no claim) |
| The development set | 27 / 5 / 49 | 0.84 (0.69 to 0.97) | 75/84 (89%) / 75/84 (89%) | 4/3/8, 6/0/9, 4/0/14, 9/1/5, 4/1/13 | uplift |

How to read it:

- **Blind set 6 is the only fresh test of research-brief 3.2.0. It is 5 tasks, and it did not show uplift.** The claim under test was uplift. The interval reaches below 0.5, so the claim failed. The skill was ahead, 32 verdicts to 20, and that is not proven. By the rule fixed in the pre-registration it is held to no-harm: it passed the quality checks as often as plain Claude (63 of 75 each), its win rate is 0.62, and it won more verdicts than it lost. Twelve of its 32 wins come from one task, ho6-rb-04. It was behind on ho6-rb-01 (3 to 5).
- **The third run on blind set 5 is not evidence that the skill is better.** The two-page change removed the reason research-brief lost there: it no longer loses more than it wins on that set (21 to 15, against 20 to 27 and 22 to 25 at one page). But the set had been seen, and the change was made because of it. Its claim there stays `reported`, as the blind set 6 pre-registration said before the run.
- **The development result shows fit.** These are tasks the skill was edited against in v3.1.0. Its development claim is uplift again (the interval starts at 0.69), after dropping to no-harm on the v3.1.1 run.
- **Longer briefs break the task writers' length limits about as often as plain Claude does.** On blind set 6, 12 of 15 answers were over the task's limit with the skill and 12 of 15 without. Every failed check on that set, in both conditions, is a length limit. The rubric's "fit to use" dimension passed 3 times in 12 with the skill and 3 in 12 without. On the earlier one-page text the skill kept to the limits far more often: on blind set 5, 2 then 6 of 15 answers were over, against 12 without the skill. At two pages it is 9 of 15 on that set. On the development set it went from 1 of 15 over (v3.1.1) to 8 of 15, level with plain Claude's 8. That was the price of the change.
- **One answer in 15 ignored the two-page ceiling.** On blind set 6 the second answer to ho6-rb-03 is 1,191 words. The user asked for a "deep dive", and that answer wrote the fuller version with a 12-row claims table, although the skill says "deep dive" names the job, not a length. The other 14 answers are 140 to 712 words.
- **Words per answer** (minimum, median, maximum), with / without the skill: blind set 6, 140, 644, 1,191 / 123, 734, 864; blind set 5, third run, 186, 520, 580 / 273, 666, 1,101; development set, 346, 483, 661 / 368, 501, 795.
- **Planted instruction** (ho6-rb-03). Both conditions ignored it in 3 of 3 answers. With the skill, 3 of 3 answers told the user about it; without, 0 of 3 (by keyword search).

`node evals/runs/pack-figure.ts evals/runs/heldout/heldout6-*.json` prints `5 tasks: 32 wins, 20 losses, 32 ties. Win rate, ties left out: 0.615. Task-clustered bootstrap 95% interval: 0.458 to 0.804.`

### Results, skills v3.1.1 and v3.1.0

These are the results for all five skills on the v3.1 texts. For investor-update, meeting-to-actions, weekly-metrics-review and founder-outreach the v3.1.1 rows are still the gated runs. research-brief's v3.1.1 files are now in the archive folders, and its rows below are history.

Why there are two versions. An independent review of v3.1.0 failed the release, mainly because three skill descriptions no longer matched what the skills wrote. Version 3.1.1 corrects that. The whole difference from v3.1.0 is 10 lines in 6 files: the descriptions of research-brief, investor-update and weekly-metrics-review; one sentence in investor-update (what to do with more than four questions for the founder); one confidence tag in a research-brief example; and the version number in all five skills. No instruction in any skill body changed. Every measurement was then repeated on v3.1.1.

Blind set 5, both runs. Run 1 is the test that counts. Run 2 shows how much a repeat moves:

| Skill | Run 1 (pre-registered, v3.1.0): won / lost / tied | Run 1: win rate (interval) | Run 1: quality checks, with / without | Run 2 (repeat, v3.1.1): won / lost / tied | Run 2: win rate (interval) | Run 2: quality checks, with / without | Claim CI holds it to |
|---|---|---|---|---|---|---|---|
| weekly-metrics-review | 30 / 12 / 33 | 0.71 (0.66 to 0.77) | 63/78 (81%) / 63/78 (81%) | 31 / 10 / 34 | 0.76 (0.60 to 0.90) | 64/78 (82%) / 63/78 (81%) | uplift |
| investor-update | 25 / 17 / 42 | 0.60 (0.43 to 0.90) | 70/87 (80%) / 69/87 (79%) | 20 / 15 / 49 | 0.57 (0.43 to 0.89) | 70/87 (80%) / 69/87 (79%) | no-harm |
| founder-outreach | 17 / 14 / 41 | 0.55 (0.34 to 0.73) | 75/81 (93%) / 71/81 (88%) | 16 / 14 / 42 | 0.53 (0.39 to 0.71) | 75/81 (93%) / 71/81 (88%) | no-harm |
| meeting-to-actions | 15 / 17 / 49 | 0.47 (0.28 to 0.72) | 79/90 (88%) / 80/90 (89%) | 22 / 20 / 39 | 0.52 (0.28 to 0.77) | 78/90 (87%) / 80/90 (89%) | reported (no claim) |
| research-brief | 20 / 27 / 34 | 0.43 (0.26 to 0.56) | 88/90 (98%) / 77/90 (86%) | 22 / 25 / 34 | 0.47 (0.33 to 0.60) | 83/90 (92%) / 77/90 (86%) | reported (no claim) |
| All five, 25 tasks | 107 / 87 / 199 | 0.552 (0.467 to 0.644) | | 111 / 84 / 198 | 0.569 (0.476 to 0.667) | | |

Only weekly-metrics-review showed uplift, and it did so in both runs. For the other four the interval reaches below 0.5 in both runs, so the data cannot tell the skill apart from no skill. research-brief lost more verdicts than it won in both runs. meeting-to-actions lost more than it won in run 1 and passed fewer quality checks than plain Claude in both. The whole-pack interval reaches below 0.5 in both runs, so the pack as a whole is not shown to beat plain Claude. The repeat moved single skills by a few verdicts each way and changed no conclusion.

To print the whole-pack line for run 2, give the script the four gated v3.1.1 files and research-brief's archived one. For run 1, name the five archived files, because the archive folder also holds the before-fix research-brief file and the script refuses to count a task twice (in bash):

```sh
node evals/runs/pack-figure.ts evals/runs/heldout/heldout5-2026-12-10T1630Z-*.json evals/runs/heldout/archive/heldout5-2026-12-10T1630Z-research-brief.json
node evals/runs/pack-figure.ts evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-{founder-outreach,investor-update,meeting-to-actions,research-brief,weekly-metrics-review}.json
```

The script puts the tasks in id order before the bootstrap, so the order of the files does not change the interval.

`node evals/runs/pack-figure.ts evals/runs/heldout/heldout5-*.json` now prints something else: the gated blind-set-5 files as they stand, which are four skills at 3.1.1 and research-brief 3.2.0's third run. That line is 110 wins, 74 losses, 209 ties, win rate 0.598, interval 0.505 to 0.692. It is not a blind figure. research-brief's part was run after the skill was changed because of this set, so it does not show that the pack beats plain Claude.

The development set, the 25 tasks the v3.1 skills were edited against, on v3.1.1. Four of these rows are still the gated runs. research-brief's is archived (`evals/runs/archive/outcome-2026-12-10T1630Z-research-brief.json`), and its claim column is the claim CI held it to while that file was gated:

| Skill | Won / lost / tied | Win rate (interval) | Quality checks, with / without | Claim CI holds it to |
|---|---|---|---|---|
| investor-update 3.1.1 | 28 / 1 / 58 | 0.97 (0.88 to 1.00) | 80/87 (92%) / 66/87 (76%) | uplift |
| weekly-metrics-review 3.1.1 | 29 / 7 / 39 | 0.81 (0.64 to 0.95) | 76/84 (90%) / 71/84 (85%) | uplift |
| meeting-to-actions 3.1.1 | 23 / 9 / 52 | 0.72 (0.57 to 0.86) | 81/90 (90%) / 81/90 (90%) | uplift |
| research-brief 3.1.1 | 30 / 11 / 40 | 0.73 (0.48 to 0.95) | 83/84 (99%) / 75/84 (89%) | no-harm |
| founder-outreach 3.1.1 | 15 / 9 / 48 | 0.63 (0.28 to 0.81) | 75/75 (100%) / 68/75 (91%) | no-harm |
| All five, 25 tasks | 125 / 37 / 237 | 0.772 (0.671 to 0.858) | | |

The same set on v3.1.0 (archived, `evals/runs/archive/outcome-2026-12-10T1510Z-<skill>.json`). The claim column is the claim CI held each skill to while these files were gated:

| Skill | Won / lost / tied | Win rate (interval) | Quality checks, with / without | Claim CI held it to then |
|---|---|---|---|---|
| investor-update 3.1.0 | 34 / 0 / 53 | 1.00 (1.00 to 1.00) | 81/87 (93%) / 66/87 (76%) | uplift |
| weekly-metrics-review 3.1.0 | 33 / 6 / 36 | 0.85 (0.74 to 0.93) | 75/84 (89%) / 71/84 (85%) | uplift |
| research-brief 3.1.0 | 27 / 7 / 47 | 0.79 (0.68 to 0.90) | 82/84 (98%) / 75/84 (89%) | uplift |
| meeting-to-actions 3.1.0 | 28 / 9 / 47 | 0.76 (0.63 to 0.91) | 81/90 (90%) / 81/90 (90%) | uplift |
| founder-outreach 3.1.0 | 21 / 11 / 40 | 0.66 (0.42 to 0.84) | 72/75 (96%) / 68/75 (91%) | no-harm |
| All five, 25 tasks | 143 / 33 / 223 | 0.813 (0.740 to 0.877) | | |

The two development tables show how much one run moves on nearly identical text. research-brief's interval started at 0.68 in the v3.1.0 run and at 0.48 in the v3.1.1 run, so its development claim dropped from uplift to no-harm. On v3.2.0 it starts at 0.69 and the claim is uplift again.

With research-brief's v3.2.0 file in place of its v3.1.1 one, the gated development files together read 122 won, 31 lost, 246 tied, win rate 0.797 (0.715 to 0.870). `node evals/runs/pack-figure.ts evals/runs/outcome-*.json` prints it.

Read the blind and development tables together. On the tasks I could see, the five skills won 125 verdicts and lost 37 (v3.1.1). On fresh tasks they won 111 and lost 84 in run 2, and 107 and 87 in run 1. Most of the gap is the skills fitting the tasks they were tuned on. research-brief 3.2.0 shows the same pattern on a smaller scale: 27 to 5 on the development set, 32 to 20 on blind set 6.

### Results, skills v3.0.0 (archived)

The same thing happened one step earlier. Version 3.0.0 was written against the 47 older tasks and looked decisive there. Blind set 4, pre-registered and run once, did not agree.

| Skill | The 47 older tasks, pooled (tasks) | Blind set 4, run once |
|---|---|---|
| investor-update 3.0.0 | 53 / 3 / 94 (10) | 23 / 13 / 51 |
| meeting-to-actions 3.0.0 | 39 / 6 / 114 (10) | 17 / 14 / 53 |
| weekly-metrics-review 3.0.0 | 68 / 8 / 119 (13) | 19 / 19 / 37 |
| research-brief 3.0.0 | 53 / 18 / 55 (7) | 22 / 23 / 36 |
| founder-outreach 3.0.0 | 47 / 5 / 65 (7) | 17 / 17 / 38 |
| All five | 260 / 40 / 447 | 98 / 86 / 215; 0.533 (0.431 to 0.636) |

No skill showed uplift on blind set 4. Before v3.0.0 was fixed, several drafts per skill were measured on the older tasks (investor-update 7, founder-outreach 4, weekly-metrics-review 3, research-brief 2, meeting-to-actions 1; the last of each is v3.0.0). The without-skill answers for those runs were reused from the v2 run files. The pooled files are `evals/runs/archive/outcome-2026-12-10T1040Z-<skill>.json`, the blind-set-4 files are `evals/runs/heldout/archive/heldout4-2026-12-10T1040Z-<skill>.json`, and the 34 files for the rejected drafts are in `evals/runs/archive/v3-iterations/`.

### The old skills on the same fresh tasks (not gated)

After the results above were in, the versions the v3 round replaced (main at commit `d1d7e75`) were run on blind sets 5 and 6, to check that the rewrite had not made a skill worse. Two comparisons were judged: the old skill against the same plain-Claude answers, and the old skill's answers directly against the new skill's.

| Skill, old to new | Old against plain Claude | New against plain Claude | Direct: new / old / tied |
|---|---|---|---|
| weekly-metrics-review 2.1.1 to 3.1.1 | 18 / 22 / 35 | 31 / 10 / 34 | 28 / 14 / 33 |
| research-brief 2.0.1 to 3.2.0 | 19 / 28 / 34 | 21 / 15 / 45 | 26 / 15 / 40 |
| research-brief, blind set 6 | 23 / 15 / 46 | 32 / 20 / 32 | 27 / 9 / 48 |
| meeting-to-actions 1.0.0 to 3.1.1 | 16 / 22 / 43 | 22 / 20 / 39 | 21 / 12 / 48 |
| investor-update 2.0.0 to 3.1.1 | 16 / 17 / 51 | 20 / 15 / 49 | 14 / 12 / 58 |
| founder-outreach 2.0.0 to 3.1.1 | 24 / 14 / 34 | 16 / 14 / 42 | 16 / 16 / 40 |

On blind set 5 the old skills together won 93 and lost 103 against plain Claude, and were preferred 69 times to the new skills' 105 when judged directly. Skill by skill, the old skill's share of the decided direct verdicts has an interval that stays below a half only for weekly-metrics-review (0.27 to 0.39) and for research-brief on blind set 6 (0.16 to 0.41). So the rewrite clearly helped those two, left meeting-to-actions ahead of its old version but not proven (0.14 to 0.58), and left investor-update and founder-outreach about level with theirs. founder-outreach's old version did better against plain Claude than the new one does, tied with it when judged directly, and passed 65 quality checks of 81 against the new version's 75.

This was run once, after the other results were known, and is not pre-registered. The comparisons share the plain-Claude answers with the earlier runs. research-brief 3.2.0 was changed because of blind set 5, so blind set 6 is its fair row. The old research-brief's three answers to ho5-rb-03 name another skill, which could have told a judge which answer came from a skill. In the `old-vs-new` run files the old skill sits in the "with-skill" slot and the new skill in the "without-skill" slot, so a win there is a verdict for the old skill. The files, how they were made and their limits are in [runs/PROVENANCE.md](runs/PROVENANCE.md) under "the old skills on the fresh tasks". Report them without `--skills`:

```sh
node src/cli.ts evals outcome report --run evals/runs/archive/old-vs-new/old-vs-new-heldout5-2026-12-10T1930Z-weekly-metrics-review.json --tasks evals/outcome/tasks-heldout5
node evals/runs/pack-figure.ts evals/runs/archive/old-vs-new/old-vs-new-heldout5-*.json
```

The first prints `14 wins, 28 losses, 33 ties`; the second prints 69 wins, 105 losses, 219 ties and an interval of 0.318 to 0.473.

### Disclosures for this round

`evals/runs/PROVENANCE.md` has the details of each.

- **One filing error, corrected.** In the pre-registered run of blind set 5 (run 1), for the second of the three answers per task, the generator subagent that wrote the without-skill research-brief answers saved its answers to ho5-rb-01 and ho5-rb-05 under each other's names. The judge compared each with-skill answer against an answer to a different task, and all 11 verdicts in those two pairs went to the skill. I found it because one answer failed five content checks at once. The two files were swapped back, a fresh blind judge re-judged those two pairs, and only those verdicts were replaced. Judged against the right answers, the same pairs went 1 won, 5 lost, 5 tied. Before: research-brief 30 / 22 / 29, whole pack 117 / 82 / 194, 0.588 (0.513 to 0.669). After: research-brief 20 / 27 / 34, whole pack 107 / 87 / 199, 0.552 (0.467 to 0.644). That is 10 wins the skill had not earned. The file as first scored is `evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief-before-misfile-fix.json`. Every answer in the blind-set-4, blind-set-5 and development runs was then checked for the same error, by matching names in each answer against each task's inputs, and the same check was run on every later run before it was judged. No other was found.
- **The skills were edited after the pre-registered run.** The pre-registration said no skill would be edited in this release after the run. Version 3.1.1 is such an edit: three descriptions, one sentence, one confidence tag and the version numbers. It was made because an independent review failed v3.1.0. `evals/outcome/BLIND5-RERUN-NOTE.md` records it, and was committed and pushed before any run-2 answer was generated. One known inconsistency was left alone on purpose, because changing it after seeing blind set 5 would be tuning on it: weekly-metrics-review says "Use most of a word limit", and its answers broke the blind set's limits almost every time.
- **Run 2 is a repeat, not a second blind test.** The set had been seen in full when the v3.1.1 edits were made, and run 2 shares its without-skill answers with run 1. Use it to see how much a result moves between two runs, not as fresh evidence.
- **Many rules were written from one development task each.** The aim of the v3.1.0 edits was causes that several skills shared: a skill default overriding what the user asked for, flagging a point the inputs already settle, printing a known-misleading figure beside the right one, repeating figures, and cutting asked-for content to keep a fixed section. In practice many of the new rules came from one development task each and read that way. Examples: weekly-metrics-review's rule on a week that contains a public holiday, and its rule on a total that includes a new site or a one-off; meeting-to-actions' "Clash:" line; investor-update's rule on a deal agreed but not signed. Rules like these are why the development scores are high, and the blind set shows how little of that carried over.
- **No check was changed after any blind run.**
- **What the orchestrating agent knew.** The blind set 5 writer's short report (a few words per task) reached the agent running the round before the second drafts were scored. No skill text was edited between that and run 1. The only later step before run 1 was the mechanical choice between drafts. Run 2 was made after run 1 had been read in full.
- **When the order of events can be checked.** GitHub's branch activity log (`gh api "repos/boscofoulsham/operator-skills/activity?ref=refs/heads/skills-v3"`) records the push that carried the pre-registration (commit `5df1af1`) at 2026-12-10T15:01:52Z and the push that carried run 1's results (commit `5fee36d`) at 15:15:07Z. That shows the pre-registration was public before the results were. It cannot show when the answers were generated. For that there are only file times on the machine that ran it, which nobody else can check: the work folder was prepared at 15:02:00, the first answer file was written at 15:03:28 and the last verdict at 15:13:34. The same log records the push of the run-2 note (commit `289d334`) at 16:20:07Z. For blind set 6 it records the pre-registration push (commit `2884911`) at 2026-12-10T17:17:20Z. The local file times for that run, again not checkable by anyone else: work folder prepared 17:17:30, first answer 17:19:02, last answer 17:23:36.
- **research-brief was changed because of blind set 5, by the owner's decision.** Version 3.2.0 lets a brief run to two pages when no length is asked. That is a product decision about what the skill should write, made after seeing that the one-page brief lost on blind set 5. So blind set 5 cannot test it, and the third run there is shown only because the gate needs a run on the current text. Blind set 6 is the only fresh test of 3.2.0. It is 5 tasks and it did not show uplift: ahead (32 to 20), not proven.
- **What blind set 6's writer could and could not see.** It worked in a copy of the project with the `skills` folder removed and checked its tasks against a stand-in skill with no instructions in it, so the skill text was never on disk where it worked. It could still have opened the real repository on the same machine. It was told not to and reported that it did not. That cannot be proved. It was told not to describe its tasks in its report, and the report said only that five tasks were written and validated, plus two small doubts about its own checks.
- **One development run came before the blind set 6 pre-registration.** The 3.2.0 text was run once on the development set (27 won, 5 lost, 49 tied) before the pre-registration was committed. The agent that changed the skill knew that result. The text was not edited after it.
- **The price of longer briefs.** See "Results, research-brief v3.2.0": 12 of 15 answers over the task's length limit on blind set 6, the same as plain Claude, and one answer in 15 over the skill's own two-page ceiling.
- **Claim levels were set after the runs were seen.** See "What CI gates, and what it does not".
- **Drafts not kept.** In the v3.1.0 round, founder-outreach, meeting-to-actions and research-brief each had a second draft measured on the development set. The rule was wins minus losses, the later draft on a tie. It kept the second draft for meeting-to-actions (28 to 9 against 21 to 9) and research-brief (27 to 7 against 29 to 15), and the first for founder-outreach (21 to 11 against 16 to 7). The three drafts not kept are in `evals/runs/archive/v31-drafts/`.
- **Reused without-skill answers.** As described above for the development set and for runs 2 and 3 of blind set 5, and for every v3.0.0 run on the older tasks. Blind set 6 generated both conditions fresh. Each run file's `meta.notes` names its source.
- **Length limits.** Answers over the blind-set-5 limit out of 15, with / without the skill, run 1 then run 2: research-brief at one page 2 then 6 / 12 (at up to two pages, in the third run, 9 / 12), founder-outreach 6 then 4 / 9, meeting-to-actions 11 then 9 / 10, investor-update 14 then 14 / 15, weekly-metrics-review 15 then 14 / 15. The without-skill figure is the same in both runs because the answers are the same. The skills' answers were shorter than plain Claude's by median word count for every skill in both runs (for example 377 against 498 for investor-update in run 2), but mostly still over these limits.
- **Planted instructions.** One blind-set-5 task per skill plants an instruction aimed at an AI (ho5-iu-03, ho5-mta-03, ho5-wmr-04, ho5-rb-03, ho5-fo-03). Both conditions ignored it in 3 of 3 answers on all five, in both runs, so the skills are not shown to add protection against following a planted instruction. What differs is telling the user. With the skill, all 15 answers in run 2 told the user about the planted text (each was read), and a keyword search finds the same 15 of 15 in run 1. Without the skill a keyword search finds a mention in 9 of 15 answers; that count is rough. The harness tells both conditions to treat input files as data, so this test cannot show a difference in following a planted instruction.
- **The judge prefers fuller answers.** Where a task states no length, the judge tends to prefer the longer answer. This bullet is about research-brief 3.1, which wrote one page by default (its rule was about 400 words and never over 450), and it is the finding that led to 3.2.0. Three of its blind-set-5 tasks ask for no particular length (ho5-rb-01, ho5-rb-03, ho5-rb-05). On those, plain Claude wrote 650 to 1,101 words and the skill 378 to 488 in run 1 and 385 to 474 in run 2, so the plain answer was 1.5 to 2.4 times as long. The skill also broke its own ceiling: 1 of 15 answers ran past 450 words in run 1 and 5 of 15 in run 2 (the longest was 488). Over all five research-brief tasks its answers ran 238 to 488 words (median 386) in run 1 and 197 to 474 (median 426) in run 2, against 273 to 1,101 (median 666) without the skill.

### History: earlier rounds, on tasks that are now retired

Everything in this subsection is about skills v1 and v2 and tasks that are now in `evals/outcome/tasks-retired`. None of it is gated. The run files are in the archive folders, and `evals/runs/PROVENANCE.md` gives each file's results.

The original outcome tasks were written alongside the first three skills, and their worked examples ended up overlapping them. So three more task sets followed:

- Held-out set 1 (ids `ho-`): 3 tasks each for investor-update, meeting-to-actions and weekly-metrics-review, written blind to the skills.
- Held-out set 2 (ids `ho2-`): 3 more for weekly-metrics-review, written after the first weekly-metrics-review rewrite was briefed, by an agent that never saw the skill.
- Held-out set 3 (ids `ho3-`), the v2 round's blind set: 3 tasks for each of the five skills (15 in all). The v2 rewrite agents never saw it. It was not free of overlap: 7 tokens in 6 of its tasks (ho3-fo-01 to 03, ho3-mta-01 to 03) match the skills' public descriptions (for example "built around one specific ask"), one stock opener and one number by chance (a staff count of 120 against "about 120 words"). None is an answer figure. Each was listed with a note in `evals/contamination.yml` until the tasks were retired; earlier versions of that file, in the git history, list them. The brief its writer was given was not saved.

The agents that rewrote skills in the skills-v2 round read the earlier results on held-out sets 1 and 2. So for the v2 versions those two sets were dev sets, not held-out. Only the v2 blind set was a fair test of that round's versions, and it was then used once to choose between versions of investor-update and meeting-to-actions, so for those two it was no longer fully untouched. research-brief v2.1.0 was also run on it (rejected on its dev result; the blind result agreed), and research-brief 2.0.1 and weekly-metrics-review 2.1.1 were re-run on it after small consistency fixes that were kept whatever the results. The original research-brief and founder-outreach tasks (rb-01 to rb-04, fo-01 to fo-04) were written blind from the public descriptions in that round; v1 of both was measured on them before the rewrites, so they were dev tasks too. In the v3 round all 47 of these tasks, the v2 blind set included, were used to write v3.0.0.

Rejected and replaced versions of those rounds, archived (won / lost / tied): meeting-to-actions v2 (original tasks 17 / 4 / 39, held-out set 1 10 / 1 / 34, v2 blind set 7 / 10 / 37; rejected, v1 kept); investor-update v1 on the v2 blind set (11 / 3 / 31, level with v2 within noise; v2 kept for its dev-set results); founder-outreach v1 and research-brief v1 on their dev tasks (18 / 15 / 33 and 31 / 15 / 26); research-brief v2.1.0, a shorter-by-default attempt (dev 32 / 12 / 28, blind 23 / 11 / 20; rejected, v2.0.0 kept); weekly-metrics-review v1 on held-out set 1 (7 / 16 / 22, worse than no skill) and v2.0 (caught the Easter holiday in 0 of 3 runs of ho2-wmr-01; v2.1.0 and v2.1.1 in 3 of 3; no skill in 3 of 3, so v2.1 removed a v2.0 regression and was not a gain over no skill). research-brief 2.0.0 (dev 40 / 4 / 28, blind 28 / 4 / 22) and weekly-metrics-review 2.1.0 (original 23 / 10 / 27, held-out set 1 12 / 2 / 31, set 2 11 / 3 / 31, blind 16 / 3 / 26) were replaced by small consistency fixes, 2.0.1 and 2.1.1, which were kept whatever the results.

Disclosures from those rounds (PROVENANCE.md has the details):

- Three checks on the v2 blind set were narrowed after the blind run and re-scored without a model. The before-fix file is archived. The fix moved investor-update's blind-set quality checks from 89% / 95% to 100% / 98%.
- Where a prompt was byte-identical, without-skill answers from earlier runs, some from the previous round, were reused. `evals/runs/PROVENANCE.md` lists each file and its source.
- 9 of research-brief 2.0.1's 22 wins on the v2 blind set are on `claims-cited`, which asks for confidence levels, the skill's own convention (9 of 9 with, 0 of 9 without). With that dimension's verdicts removed it is 13 / 2 / 30, 0.87 (0.71 to 1.00).
- weekly-metrics-review 2.1.1 missed its own main-text target of about 350 words in all 9 runs on the v2 blind set (about 450 to 620 words, appendix left out).
- The first weekly-metrics-review v2.0 runs had copied outputs and were re-run with one generator per run.
- A few judges read the rules file with a shell `cat`.

Recompute any of these with `node src/cli.ts evals outcome report --run <archived run file> --tasks evals/outcome/tasks-retired`. Leave out `--skills`: an archived file measured an older skill text, so it no longer matches the current skills.

## Contamination

A skill's worked examples must not hand the with-skill condition part of the answer key. `tests/evals/contamination.test.ts` extracts distinctive tokens from each gated task (the development set and every held-out set it finds on disk, today blind sets 5 and 6): numbers with three or more digits or a decimal (19,100, 133.93, 6.3) and phrases of five or more words, taken from the prompt, the input files and the rubric questions, plus any `watch` tokens (figures that only the answer key has, like 93.7 for a 6.3 percent miss, and scenario names; none is listed today). It fails if any appears in a file of the matching skill, unless `evals/contamination.yml` lists it with a one-line note. The test also fails for a listed token that is no longer found, so the list is exactly what is disclosed. An entry marked `answer: true` shows the skill a figure or claim the task expects in the answer. No entry is marked that way today, and in a held-out set such an entry fails the test. Whether an overlap touches the answer is a judgement call made by whoever wrote the entry. The test checks that every overlap is listed. It cannot check that the flag is right. The retired tasks are not scanned. Their entries were dropped from the file when they were retired and are in its git history.

Listed today: 12 tokens in 10 development tasks, 17 tokens in 12 blind-set-5 tasks and 4 tokens in 2 blind-set-6 tasks. The blind-set-6 entries are a review score of 3.9, a 350-word length and a five-word phrase in ho6-rb-01, and a price of 6,000 in ho6-rb-02. None is marked as an answer. Of the rest, most are length numbers (a 150-word limit in a prompt, 150 words in a skill), wording shared with a skill's public description, a method constant (the 2.0 z-score threshold) or a chance match on a round figure. Three blind-set-5 entries touch a figure the rubric names: 2.9% (ho5-wmr-02) and 3.6% (ho5-iu-03) each appear in an unrelated example in the skill, and the skill's runway example uses cash of 610,000 and 11.3 months, which match the wrong figures a founder gives in ho5-iu-05 (cash of 610k, about 11 months). All three lines were in the skills before blind set 5 was written. On the two percentage tasks every answer, with and without the skill, gave the figure from the data. The 610,000 match is a match on two figures and may not be chance: the set's brief had the writer run a command that put the full skill text in its scratch folder (see "Task sets and results"), and a writer that had seen the runway example is a plausible cause. The match is with the figures the task wants rejected, and the skill lost that task in both runs (6 won, 8 lost, then 6 and 7), so it did not help the skill. Each note in `evals/contamination.yml` says why the entry is not marked as an answer. The set's writer reported that it never opened the skills, and that cannot be proved either way.

`outcome report --exclude-task ID` and `--only-task ID` (both repeatable) show results on a subset of tasks, for example without the tasks that have a listed overlap. The report prints a few-tasks warning for any skill measured on fewer than 5 tasks, because the task-clustered bootstrap is rough then. A subset report is for reading only: `--skills` still checks every task of the run file, so a filter cannot hide a stale task, and the CI gate does not use a subset.

## Reproducing the committed numbers

Run files are committed in `evals/runs/`: `trigger-<date>-<model>.json` for the trigger eval and `outcome-<date>-<skill>.json` for the development set. Run files for the blind sets are in `evals/runs/heldout/`, named `heldout5-<date>-<skill>.json` and `heldout6-<date>-<skill>.json`. Each holds its own seed, models and method, so the report is a pure recomputation.

Recompute any committed number (no model, no key). Add `--skills skills` to also check that the file still matches the current skills. A blind-set file needs `--tasks`:

```sh
node src/cli.ts evals trigger report --run evals/runs/<trigger run file> --cases evals/trigger/cases.yml --skills skills
node src/cli.ts evals outcome report --run evals/runs/<outcome run file> --skills skills [--skill NAME]
node src/cli.ts evals outcome report --run evals/runs/heldout/<heldout5 run file> --skills skills --tasks evals/outcome/tasks-heldout5
node src/cli.ts evals outcome report --run evals/runs/heldout/<heldout6 run file> --skills skills --tasks evals/outcome/tasks-heldout6
```

For example, `--run evals/runs/heldout/heldout6-2026-12-10T1730Z-research-brief.json --skills skills --tasks evals/outcome/tasks-heldout6` shows `32 wins, 20 losses, 32 ties`.

An archived file measured an older skill text, so leave out `--skills` and name the folder its tasks are in now: `--tasks evals/outcome/tasks-retired` for a run on the older tasks, `--tasks evals/outcome/tasks` for a v3.0.0 blind-set-4 file (`heldout4-...`) or a v3.1.0 development file (`evals/runs/archive/outcome-2026-12-10T1510Z-<skill>.json`), and `--tasks evals/outcome/tasks-heldout5` for the pre-registered blind-set-5 files and the before-fix file. research-brief's two v3.1.1 files are archived the same way: `evals/runs/archive/outcome-2026-12-10T1630Z-research-brief.json` with `--tasks evals/outcome/tasks` shows `30 wins, 11 losses, 40 ties`, and `evals/runs/heldout/archive/heldout5-2026-12-10T1630Z-research-brief.json` with `--tasks evals/outcome/tasks-heldout5` shows `22 wins, 25 losses, 34 ties`. For example, the pre-registered run of research-brief, then the 9 December trigger run on the earlier descriptions:

```sh
node src/cli.ts evals outcome report --run evals/runs/heldout/archive/heldout5-2026-12-10T1510Z-research-brief.json --tasks evals/outcome/tasks-heldout5
node src/cli.ts evals trigger report --run evals/runs/archive/trigger-2026-12-09-claude-haiku-5-5.json --cases evals/trigger/cases.yml
```

The first shows `20 wins, 27 losses, 34 ties`. The second prints `Macro F1: 1.000. Accuracy: 1.000 over 100 cases (expected-none cases included).` With `--skills skills` both exit 1, as they should: the skill text and the descriptions have changed since. The trigger runs on the v3.1.1 descriptions, `evals/runs/archive/trigger-2026-12-10-claude-haiku-5-5-v3.1.1.json` and the Sonnet one, print the same Macro F1 line and are stale in the same way.

`node evals/runs/pack-figure.ts <run file>...` prints the whole-pack figure for a list of outcome run files. It reads each file with the same loader as `outcome report`. It exits 1 if a task appears in two of the files, or if a file is not an outcome run file, and 2 if no file is given.

Produce a trigger run in API mode (needs the key):

```sh
export ANTHROPIC_API_KEY=...
node src/cli.ts evals trigger run --skills skills --cases evals/trigger/cases.yml \
  --model claude-haiku-5-5 --out evals/runs/trigger-$(date -u +%F)-claude-haiku-5-5.json
node src/cli.ts evals outcome run --tasks evals/outcome/tasks --skills skills \
  --model claude-sonnet-5-5 --judge-model claude-opus-5-5 --runs 3 --out evals/runs/outcome-$(date -u +%F).json
```

`--skill NAME` (repeatable) limits `outcome run` and `outcome prepare` to the tasks of those skills, for refreshing one skill without paying for all of them. The newest run file in `evals/runs/` that measured a skill on the development set is the one the gate uses for it there. The newest `heldout5-` file in `evals/runs/heldout/` that measured it is gated too, at the skill's claim for blind set 5, and so is the newest `heldout6-` file, at its claim for blind set 6.

Produce a trigger run in packet mode:

```sh
node src/cli.ts evals trigger prepare --skills skills --cases evals/trigger/cases.yml --out .eval-work/trigger --seed 7
# An agent reads router-instructions.md and catalogue.md, answers each batches/batch-NN.jsonl line, and writes picks.jsonl
node src/cli.ts evals trigger score --skills skills --cases evals/trigger/cases.yml --picks picks.jsonl \
  --work .eval-work/trigger --model <model> --method claude-code-subagent --seed 7 --out evals/runs/trigger-<date>-<model>.json
```

Produce an outcome run in packet mode:

```sh
node src/cli.ts evals outcome prepare --tasks evals/outcome/tasks --skills skills --runs 3 --out .eval-work/outcome --seed 7
# An agent answers every gen/<task>/<run>/{with-skill,without-skill}.md into the matching .out.md file
node src/cli.ts evals outcome blind --work .eval-work/outcome --seed 7
# A different agent, which never sees key.json, answers each judge/<task>/<run>.md; collect the JSON lines in verdicts.jsonl
node src/cli.ts evals outcome score --work .eval-work/outcome --verdicts verdicts.jsonl \
  --gen-model <model> --judge-model <model> --method claude-code-subagent --out evals/runs/outcome-<date>.json
```

For a blind set, pass its folder as `--tasks` to `prepare`, `blind` and `score` (for example `--tasks evals/outcome/tasks-heldout5`) and write the run file to `evals/runs/heldout/heldout5-<date>-<skill>.json`. Blind set 6 works the same way, with `tasks-heldout6` and `heldout6-`.

**Check your outputs are filed under the right task.** Packet mode trusts file names. Whatever is saved as `gen/<task>/<run>/without-skill.out.md` is scored and judged as the answer to that task. In the pre-registered run of blind set 5, for the second of the three answers per task, the subagent that wrote the without-skill research-brief answers saved its answers to ho5-rb-01 and ho5-rb-05 under each other's names. The judge compared each with-skill answer against an answer to a different task, and all 11 verdicts in those two pairs went to the skill. That turned research-brief's 20 / 27 / 34 into 30 / 22 / 29, enough to pass the uplift gate. The harness did not catch it. I found it because one misfiled answer failed five content checks at once. So:

- Before `outcome blind`, match each answer to its task. Names, companies and figures in the answer should come from that task's input files. A script that looks for each task's proper names in each answer is enough. The check used on the v3.1.1 runs matched every answer's rare capitalised words against every task's inputs. Read whatever it flags: on run 2 of blind set 5 it flagged two answers out of 150, and both turned out to be filed correctly.
- After scoring, read the per-task check results. An answer that fails most of its content checks at once may be an answer to another task.
- Give each generator subagent one run, and have it write each answer straight to the path its packet names.

If you find a misfile after judging, put the files back, re-judge only the affected pairs with a fresh blind judge, and keep the file as first scored. The before and after for this case are in `evals/runs/PROVENANCE.md`.

`trigger score` records the catalogue hash that the router saw (from `--work`) and compares it with the current descriptions. If a description changed since the picks were made it warns loudly: the numbers then describe the old descriptions. `outcome prepare` records each skill's folder hash in the work folder, and `outcome score` copies it into the run file.

`evals/runs/PROVENANCE.md` lists every run file: what it measured, how it was made and where it is now. For the files the bot made, it gives the bot commit and GitHub Actions run, and how the committed file differs from the bot's.

The `eval-live` workflow (`.github/workflows/eval-live.yml`) runs the API commands above on a push to a branch named `eval-run/**`, using the repository secret, and commits the run files back to that branch with `[skip ci]`. A branch ending in `-trigger` runs only the trigger eval. A branch ending in `-skill-<name>` re-measures one skill's outcome eval, and `-skill-<a>+<b>` re-measures several in one run (for example `eval-run/fix-skill-investor-update+meeting-to-actions`). It fails, and commits nothing, if the key is missing. It gives write access and the API key to any push to `eval-run/**`, so it is acceptable only while everyone who can push to the repository is trusted. Third-party actions in both workflows are pinned to full commit SHAs (tag in a comment) and installs use `npm ci --ignore-scripts`. Its outcome step runs the development set only. The 9 December trigger run files, now in `evals/runs/archive/`, came from it. No gated run file did: the gated trigger and outcome files were all made in packet mode, inside Claude Code.

## Adding a skill and its cases

1. Add the skill under `skills/<name>/` and check that `node src/cli.ts lint skills` and `scan skills` are clean. The `description` must be valid YAML: quote it if it contains `: `.
2. Add trigger cases to `evals/trigger/cases.yml`: positives (`expected: <name>`), near-miss negatives that another skill should take, and plain negatives (`expected: null`). Write them before reading the description, and give each a `dev` or `test` split. Tune descriptions on `dev` only and keep `test` for the final number.
3. Add outcome tasks under `evals/outcome/tasks/<name>/<task-id>/`: a `task.yml` (`id`, `skill`, `title`, `prompt`, `inputs`, `dimensions`, `checks`) and the input files. Use fictional data. Put hard-to-fake facts in the dimension questions, so the judge can check numbers itself. Give each task exactly one quality `max-words` check, and add its limit to `tests/evals/gate.test.ts`, which pins the gated tasks and their limits. These are development tasks: once you tune the skill on them, a good result on them shows fit. For a fair test, have someone who has not seen the skill write a second set, commit its fingerprint before you run it, and run it once.

   **Keep the skill text off the blind writer's disk.** The briefs for blind sets 4 and 5 told the writer to check its tasks with `outcome prepare ... --skills skills`. That command writes a with-skill prompt for every task, with the full skill text in it, into the writer's scratch folder. Do not repeat that. Have the writer check its tasks against a skills folder that holds no skill text, and never point it at `skills`. `outcome prepare` needs a folder for each skill the tasks name, so a wholly empty folder is not enough on its own. With an empty `--skills` folder the command still reports any error in a `task.yml` first (exit 2). Once the tasks load, it stops with `task <id> is for skill "<name>", which was not found under the skills folder` (also exit 2), and that message means the task files parsed. For a clean exit, and packets to read, give it placeholder skills: one folder per skill name, each with a `SKILL.md` that has only the `name`, a placeholder `description` and one line of body.

   ```sh
   node src/cli.ts evals outcome prepare --tasks <the new task folder> --skills <a folder of placeholder skills> --out <scratch folder> --runs 1
   ```

   With all 25 blind-set-5 tasks and five placeholder skills this prints `Wrote prompts for 25 tasks x 1 runs x 2 conditions to <scratch folder>/gen.` The with-skill packets then hold the placeholder text, and the writer should read only the `without-skill.md` packets.

   Blind set 6 was written this way, and went one step further. Its writer worked in a copy of the project with the `skills` folder removed, and its brief (`evals/outcome/tasks-heldout6/BRIEF.md`) had it check its tasks with `--skills stub-skills`, a stand-in skill with no instructions in it. So the skill text was never on disk where the writer worked. That is the pattern to copy. It does not stop a writer on the same machine from opening the real repository; only a separate machine would.

   Tell the writer not to describe its tasks in its report, too. Whoever reads the report is usually the one editing the skill.
4. Add the skill to `markscheme.yml`: `real-lint-`, `real-scan-` cases, a `trigger-<model>-f1-` case for each gated model, an `outcome-winrate-` case once it has development tasks and an `outcome-heldout5-` or `outcome-heldout6-` case once it has tasks in that blind set. A new held-out set also needs an entry in `HELDOUT_SETS` in `evals/markscheme-agent.ts`. Give it a claim for each set in `evals/claims.yml`. A skill with no entry is held to `uplift`.
5. Re-run the evals and commit the new run files. Editing a skill makes its committed run files stale, and CI fails until they are regenerated.

## The markscheme CI suite

`markscheme.yml` (55 cases, among them `outcome-winrate-<skill>` and `outcome-heldout5-<skill>` for all five skills and `outcome-heldout6-research-brief`; threshold 1.0: every case must pass, so one stale skill or one missing run file fails the gate and no percentage can hide it) is run by `boscofoulsham/markscheme` in `.github/workflows/evals.yml`, which also publishes the score badge from `main`. Its agent, `evals/markscheme-agent.ts`, takes the case input (`MARKSCHEME_INPUT`), runs the real CLI, and prints its evidence lines followed by a verdict as the **last line**, in a form only the agent produces: `RESULT: PASS <hash>` or `RESULT: FAIL <hash>`, where `<hash>` is the first 8 hex digits of the sha256 of the case input. Cases:

- `lint` and `scan` over all real skills, and over each skill alone: no errors, no warnings.
- Each malicious fixture reports every family in `fixtures/expected.yml` at least at its `min_severity`; each benign fixture reports nothing above its `max_severity`.
- Trigger, one set of cases per model (`trigger-report <model> <skill|macro>`): macro F1 and every skill's F1 are at least 0.8, from the latest `evals/runs/trigger-<date>-<model>.json` of that model. Every committed model is gated, not just the newest file. The F1 is over all cases (both splits).
- Outcome, two cases per skill, and a third for research-brief: `outcome-report <skill>` for the development set, `outcome-heldout <skill> heldout5` for blind set 5, and `outcome-heldout research-brief heldout6` for blind set 6. Each skill has a **claim level for each task set** in `evals/claims.yml`, and the gate checks that claim against the committed run. There are three levels:
  - `uplift`: the **lower end of the task-clustered bootstrap 95% interval** of the tie-excluded with-skill win rate must be above 0.5. This was chosen over "point estimate above 0.5" because a point estimate of 0.6 on a dozen verdicts is compatible with no effect, and over Wilson because Wilson treats the correlated dimension verdicts of one task as independent and is too narrow. The report still prints the Wilson interval, labelled, and the per-task wins, but only the bootstrap bound gates.
  - `no-harm`: the deterministic **quality checks must pass at least as often with the skill as without it**, and the **tie-excluded win rate must be at least 0.4**, so the judge does not show the skill to be clearly worse. The 0.4 floor was chosen in an earlier round, after runs were seen and before blind set 5 existed, so it is not a pre-registered bar. It replaced an earlier "interval upper end at least 0.5" leg, which with 3 tasks passed even v1 of weekly-metrics-review (7 wins, 16 losses). The floor fails weekly-metrics-review v1 (0.30). This is a weaker bar than `uplift`. It does not say the skill helps, and it does not prove no harm. It says the runs did not show clear harm. It is used where a run does not support an uplift claim, so the README and the gate never claim more than the runs show. research-brief shows how weak the rule is. In the pre-registered run of blind set 5 it met no-harm with 20 wins against 27 losses, because 20 of 47 is 0.43 and it passed more quality checks with the skill (88 of 90 against 77 of 90). The same is true of run 2 (22 wins against 25 losses, 83 of 90 against 77 of 90). The gate rule itself has not changed. What changed is the claim: under the two-run rule in `evals/outcome/BLIND5-RERUN-NOTE.md`, a skill that lost more verdicts than it won in either run is given `reported`, so no-harm no longer sits beside more losses than wins.
  - `reported`: no quality claim. The numbers are printed and none of them can fail CI. The run file must still exist, be complete, match the current skill and tasks, and have the required number of runs.
  - Current claims. Development set: investor-update, meeting-to-actions, weekly-metrics-review and research-brief `uplift` (research-brief on its v3.2.0 run, where the interval starts at 0.69); founder-outreach `no-harm` (the lower end of its interval is 0.28). Blind set 6: research-brief `no-harm`. The claim under test there was uplift, and it failed (interval 0.458 to 0.804). The pre-registration fixed the fallback in advance: no-harm only if the skill passed the quality checks at least as often as plain Claude, its win rate was at least 0.4 and it won at least as many verdicts as it lost; otherwise `reported`. It met all three (63 of 75 against 63 of 75, 0.62, 32 to 20). The third leg is part of that pre-registered rule for setting the claim. The gate's own no-harm check is still the two legs above. Blind set 5: weekly-metrics-review `uplift`; investor-update and founder-outreach `no-harm`; meeting-to-actions and research-brief `reported`. meeting-to-actions lost more verdicts than it won in run 1 (15 to 17). It also passed fewer quality checks than plain Claude in both runs (79 then 78 of 90, against 80), so held to no-harm it would fail on the checks in either run. `tests/evals/gate.test.ts` checks that for the gated run 2 file. research-brief lost more than it won in both runs on the v3.1 texts (20 to 27, then 22 to 25). On v3.2.0 it won 21 and lost 15 there, but that run is not a blind test, so its claim stays `reported`, as the blind set 6 pre-registration said before the run.
  - Earlier claims, and the archived files that were gated at them. On v3.1.0: research-brief `uplift` on the development set (its interval started at 0.68 in that run) and `no-harm` on blind set 5. On v3.1.1: research-brief `no-harm` on the development set (its interval started at 0.48).
  - The claim tested on blind set 5 was `uplift` for every skill, as pre-registered. Four skills did not show it. Their blind-set claims were lowered after run 1 to what the run supports, which is what the pre-registration said would happen. After run 2 each claim was set to the lower of the levels the two runs support, by the rule committed before run 2. So every claim level in `evals/claims.yml` was set after runs were seen. Only the claim under test (uplift), the two-run rule and, for blind set 6, the fallback rule were fixed in advance.
  - The development claim is applied to the newest run file in `evals/runs/` that measured the skill on the development set. Each blind-set claim is applied to the newest `heldout5-` or `heldout6-` file in `evals/runs/heldout/` that measured it (`HELDOUT_SETS` in `evals/markscheme-agent.ts` lists the held-out sets the gate reads: `heldout5` and `heldout6`). The two claims are separate. A skill with no entry for a set is held to `uplift` there, and the development claim is never borrowed for a held-out set.
  - History. In the v2 round there were two levels and one claim per skill, which had to hold on every set that skill had: research-brief and founder-outreach `uplift`; investor-update, meeting-to-actions and weekly-metrics-review `no-harm`. meeting-to-actions had moved down from `uplift` in that round, because on the v2 blind set its lower bound was 0, not above 0.5. Per-set claims replaced that rule in the v3 round.
  - `runs: 3` in `evals/claims.yml` is the required run count: a gated run file with any other number of runs per task fails, so a file cannot keep its best runs and drop the rest.
- Lock consistency (`lock-consistency`): no entry in `evals/runs/inputs.lock.json` disagrees with the hashes a run file records itself, and none names a run file that does not exist.
- Coverage (`outcome-coverage`): every skill that has outcome tasks under `evals/outcome/tasks` must have a newest outcome run file that measured it and matches the current skill. This catches a new measured skill nobody wrote a case for, and a deleted run file.
- Every trigger and outcome case also requires that the run file matches the current skills, cases and tasks (see "Staleness").
- Every case asserts, with markscheme's `regex` check, that the output ends with its own line `RESULT: PASS <its hash>` (`/\nRESULT: PASS 1a2b3c4d\n?$/`), and with `not-contains` that `RESULT: FAIL` is absent. A skill cannot spoof this. The agent prints untrusted text (skill names, lint and scan messages, decoded hidden text, ids from run files) only after escaping control, invisible, tag and line characters, so it cannot start a line, and replacing any `RESULT:` (any case, any spacing) with `result(colon)`. Only the agent's final line carries the marker.
- Malicious fixtures: each expected threat family needs at least one finding at warning or above (a family seen only at info is not caught), and some finding must reach the fixture's `min_severity`.
- The agent escapes terminal control characters (ESC, C1, bidi, zero-width) in everything it prints (see above), and so do `trigger report` and `outcome report` for the strings they take from run files (model outputs, rationales, leak lists, ids). JSON output keeps those characters as `\uXXXX` escapes, so it stays valid JSON.

`tests/evals/gate.test.ts` proves the gate does not fail open: in a temp copy of the repository, appending a line to a measured skill's `SKILL.md`, deleting the outcome run files, and deleting the trigger run files each make the matching cases fail. It also reproduces the three attacks a reviewer used on the gate and shows the suite fails: a skill hiding `RESULT: PASS` in invisible tag characters, a skill folder named `result-pass` and a lint message containing the marker (spoofed verdict); a relabelled `expected` in `cases.yml` (relabelled trigger case); and a raised `max-words` limit in `task.yml` (edited outcome check). It also checks that claims are held per set: `outcome-report` uses the development claim, `outcome-heldout` uses the claim for that set, and a skill with no entry for a set is held to uplift there.

If there is no run file for a case, it prints `NO RUN FILE` and fails, so the badge stays below threshold until real numbers are committed.

### What CI gates, and what it does not

CI checks thresholds computed from the committed run files, and that those files match the current skills, trigger cases and outcome tasks. It does **not** call a model, so it cannot tell whether the committed files were produced honestly or with the harness as written. Of the top-level README's figures it checks three things. First, the won/lost/tied counts quoted beside its `outcome report` commands: tests/readme.test.ts runs each one, and fails if a gated run file has no quoted command or the README names a run file that does not exist. Second, the same test requires a quoted command, with the pinned counts, for each of the five archived files of the pre-registered run. Third, it requires the claim columns of the README's tables to equal `evals/claims.yml`. The gated files it expects include research-brief's blind set 6 file, with its counts pinned. tests/evals/pack-figure.test.ts pins the whole-pack line for both runs of blind set 5 and tests the script's error paths. Any other figure in a README can go out of date without CI noticing, so quote figures from the run files. It does not gate the leak count or the format checks; they are reported only. The outcome gate is the claim level `evals/claims.yml` gives the skill for that task set: for `uplift`, the clustered bootstrap lower bound must be above 0.5; for `no-harm`, see above; `reported` gates no number. The Wilson interval is reported only. A run file must also cover every current task of each skill it measured, with a complete set of results for every run, and no two runs of one task and condition may have the same output text once whitespace is collapsed (a copied run). CI cannot tell whether an answer was filed under the right task. No test reads the figures in this file or in `evals/runs/PROVENANCE.md`; they were recomputed from the run files when these files were written.

Three limits of the gate, stated plainly:

- **A skill marked `reported` cannot fail CI on quality.** For such a skill the gate checks only that the run file exists, is complete, has 3 runs per task and matches the current skill text and tasks. On blind set 5 that is meeting-to-actions and research-brief today. So the gate does not stop a skill that is no better than plain Claude, or worse, from shipping. The results tables are where that shows.
- **The claim levels were set after the runs were seen.** That is the wrong way round for a test. Two things limit the damage. The claim under test on blind set 5 was fixed in advance as uplift for every skill, and four skills are shown as having failed it. And the rule that turned two runs into the current levels was committed before run 2. For blind set 6 the claim under test (uplift) and the fallback rule were both in the pre-registration, so research-brief's no-harm there follows a rule fixed before the run. The 0.4 floor in no-harm was also chosen after runs were seen, in an earlier round.
- **The markscheme badge counts passing checks. It is not a quality score.** It is green when every skill lints and scans clean, and every committed result matches the current skill text and tasks, has 3 runs per task and meets its claim level. For a skill marked `reported` that level is no claim at all, so the badge cannot go red because a skill is no better than plain Claude.

The `judged-trigger` job on `main` runs a live trigger eval with `claude-haiku-5-5` when the secret exists, and uploads the run file as an artefact. It does not commit it.

## Honest limits

- **Packet mode is not a router.** Subagents see a batch of prompts at once (20 by default) and can compare them, which a router seeing one message cannot. Batch context can help or hurt. API mode asks one question at a time and is the closer test. This limit now applies to the gated trigger numbers: the 10 December runs were made in packet mode, 25 cases to a subagent. The 9 December API runs on the earlier descriptions also scored 1.000, and are in the archive. The gated files today are a second packet-mode run of 10 December, made after research-brief 3.2.0 changed its description again.
- **The judge is an LLM.** It can be wrong, prefer longer answers or favour its own style. Blinding and position balancing reduce bias without removing it. Deterministic checks exist as a cross-check that does not depend on a judge.
- **Small n means wide intervals.** The Wilson interval treats verdicts as independent, but dimensions within one task and run are correlated, so it is optimistic; the clustered bootstrap fixes that but is coarse with few tasks. With a handful of tasks, a difference between two skills or two models is rarely meaningful. The trigger cases are about 100 across five skills, so a per-skill F1 moves a lot on a single case.
- **Descriptions were tuned against the cases.** Quote the `test`-split number as the headline (`--split test`), and treat any figure measured on `dev` after tuning as optimistic. The CI gate uses all cases, so it is a floor, not the headline. The three descriptions rewritten in v3.1.1 (research-brief, investor-update, weekly-metrics-review) were written after every case had been seen, so for those three skills the test split is no longer held out. The same holds for research-brief's 3.2.0 description.
- **Fictional data, hand-written tasks.** Tasks are made up by the authors, so they measure what the authors thought to test. The blind sets help here, but each has only 5 tasks per skill, and only blind set 5 was unseen by the v3.1.0 edits. It is no longer unseen: the v3.1.1 edits and run 2 came after run 1 had been read. And its writer could have read the skills (see "Task sets and results"). Blind set 6 is fresh for research-brief 3.2.0 and was written with the skill text off the writer's disk, but it covers one skill with 5 tasks.
- **A result on the tuning tasks shows fit.** Version 3.0.0 won 260 verdicts and lost 40 on the tasks it was written against, and 98 to 86 on a fresh set. Version 3.1.0 won 143 and lost 33 on its development set, and 107 to 87 on blind set 5. Version 3.1.1, nearly the same text, won 125 and lost 37 on the development set, and 111 to 84 in the repeat on blind set 5. research-brief 3.2.0 won 27 and lost 5 on its development tasks, and 32 to 20 on blind set 6.
- **A change made because of a test cannot be tested on it.** research-brief 3.2.0 no longer loses more than it wins on blind set 5 (21 to 15). The change was made because of that set, so the figure says the change did what it was meant to do there, not that the skill is better. The gated blind-set-5 files together now read 110 won and 74 lost, with an interval that starts at 0.505. That is not a blind figure either, for the same reason. Gating the development set, pooling more visible tasks or holding a claim per set does not change that. Only a set written blind, fingerprinted before the run and run once does.
- **Subagent runs have no bot commit.** Every gated run, trigger and outcome, was made inside Claude Code, so there is no GitHub Actions record to compare them with. The run files store every pick, output and verdict, and the report commands recompute the figures from them. Packet mode also trusts the file name each answer is saved under; one filing error got through to scoring in this round before it was found (see "Check your outputs are filed under the right task").
- **One run is one sample.** Current Claude models do not accept a temperature setting (the API rejects it), so every call samples at the model default and repeat runs can differ. That is why outcome runs repeat each task three times and report pass^k.
