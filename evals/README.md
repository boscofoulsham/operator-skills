# Evals

Each skill in this repository is tested three ways: does it trigger when it should, does it make the output better, and is it safe to install. This folder holds the cases and the committed run files. The code is in `src/evals/` and runs through `skillcheck evals`, which is `node src/cli.ts evals` from a clone.

| Eval | Question | Needs a model? | Cases |
|---|---|---|---|
| Trigger | Does a router pick the right skill, or none? | Yes | `evals/trigger/cases.yml` |
| Outcome | Is the output better with the skill than without it? | Yes | `evals/outcome/tasks/<skill>/<task>/task.yml` (original or dev tasks), `evals/outcome/tasks-heldout/`, `tasks-heldout2/` and `tasks-heldout3/` (held-out sets; the third is the blind set) |
| markscheme CI suite | Do lint, scan, the fixtures and the committed numbers still hold? | No | `markscheme.yml` |

A rule runs through all of it: a check that did not run is reported as skipped and never counts as a pass. Without `ANTHROPIC_API_KEY`, the `run` commands print `SKIPPED: no ANTHROPIC_API_KEY, so nothing was run and no file was written. Skipped is not a pass.` and write nothing. They still exit 0, so a CI job without the secret is not red, but the log and the job summary say SKIPPED.

Exit codes: 0 fine, 1 a threshold was missed or a run file no longer matches the current skills, 2 bad usage or invalid input.

## Two ways to get model answers

**API mode** (`trigger run`, `outcome run`) calls the Anthropic Messages API directly with `fetch` and needs `ANTHROPIC_API_KEY`. Model output is untrusted: it is parsed strictly, and anything outside the allowed set (an unknown skill, extra keys, prose around the JSON) fails the whole run rather than being counted as "none". A trigger answer that cannot be parsed is asked once more, with the same message plus the line "(Reply with only the JSON object.)"; a second failure fails the run. Requests retry on 429 and 5xx with backoff, at most four tries each. `--concurrency` defaults to 4. `--max-calls` (default 400) stops a run before it spends more, and the run files record total calls and tokens in `meta.usage`.

**Packet mode** (`prepare`, then `score`) writes self-contained packets to a work folder. Someone else answers them (for example Claude Code subagents) into a picks or verdicts file, and `score` computes everything. It needs no API key. Work folders live in `.eval-work/` and are not committed.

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

Checks in `task.yml`: `contains` (case sensitive), `icontains`, `regex`, `not-regex` and `max-words`. `max-words` may carry `before: <regex>`: only the words before the first (multiline) match are counted, so a trailing "Appendix: working" or "Questions" list is excluded. Each check may carry `kind: quality` (the default) or `kind: format`. The test is "would a competent analyst without this skill be expected to write this?". If yes, the check is quality: content a reader needs (a figure, a flagged gap, a hedge). If not, it is format: it only tests the skill's own method or house conventions (the literal word "unassigned", `[missing` markers, dash bans, tag formats, and z-score values, which only the skill's own script method produces). Most tasks also have one quality length check, but not all. The caps, by set:

- Original or dev tasks: meeting-to-actions 720 words (target 400 to 600 for a typical meeting); weekly-metrics-review 420 excluding the appendix (target about 350), and 150 for the "keep it short" task (wmr-03); investor-update 600 excluding the questions list (target about 500); research-brief 700 (rb-01 to rb-03) and 450 excluding the source list (rb-04); founder-outreach 400 on fo-03, and on fo-01, fo-02 and fo-04 a regex that bounds the first code block (at most 300 characters, 160 words and 80 words).
- Held-out set 1: meeting-to-actions 720 and weekly-metrics-review 420, each excluding a working or appendix section. The investor-update tasks (ho-iu-01 to 03) have no length check.
- Held-out set 2: the weekly-metrics-review tasks (ho2-wmr-01 to 03) have no length check.
- Blind set: research-brief 700, meeting-to-actions 700, weekly-metrics-review 600 (whole reply, appendix included), founder-outreach 350, 450 and 550 (ho3-fo-01 to 03). The investor-update tasks (ho3-iu-01 to 03) have no length check.

Where there is a cap, a length overshoot shows up in the quality pass rates and pass^k. Quality and format pass rates are reported separately, and only quality checks count towards pass^k and pass@1. Numeric checks accept equivalent figures: a regex such as `13[34](\.\d+)?\s*%` matches 133.93%, 133.9% and 134%. A regex may be written `/pattern/flags`, with a leading `(?i)` style group (translated to flags, since JavaScript lacks it) or as a bare pattern. An invalid regex stops loading with the file name.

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

The lock in the repository was generated from the inputs at the time it was added, and `taskBodySha256` was added to it afterwards. The claim that the current task bodies are the ones the committed runs used was checked against git: the bodies at the `eval-run/*` commits that produced each run file (see `evals/runs/PROVENANCE.md`) hash identically to the current ones, for all twelve tasks. What changed since the runs is the `checks:` of the outcome tasks, which were re-scored from the stored outputs with `outcome recheck`, so the run file vouches for the current checks, not the checks in force when the outputs were written. The generated outputs and the judge verdicts do not depend on the checks.

A check on a wrong claim from the founder's notes (for example "about 3 months" of runway) must test that the draft does not assert it, not that the words are absent: drafts quote the claim to correct it ("your notes say about 3 months, but it is 2.5"). Such a check fails only on a line that has the claim and no quotation marks or correcting words (`but`, `not`, `your notes`, ...).

## Held-out tasks

The original outcome tasks were written alongside the first three skills, and their worked examples ended up overlapping them (see Contamination). So there are three more task sets:

- `evals/outcome/tasks-heldout/<skill>/`: 3 tasks each for investor-update, meeting-to-actions and weekly-metrics-review, written blind to the skills.
- `evals/outcome/tasks-heldout2/weekly-metrics-review/`: 3 more, written after the first weekly-metrics-review rewrite was briefed, by an agent that never saw the skill.
- `evals/outcome/tasks-heldout3/<skill>/`: the blind set, 3 tasks for each of the five skills (15 in all). Written for the skills-v2 round; the rewrite agents never saw it. It is not free of overlap: 7 tokens in 6 of its tasks (ho3-fo-01 to 03, ho3-mta-01 to 03) match the skills' public descriptions (for example "built around one specific ask"), one stock opener and one number by chance (a staff count of 120 against "about 120 words"). None is an answer figure, and each is listed with a note in `evals/contamination.yml`. The brief its writer was given was not saved.

The agents that rewrote skills in the skills-v2 round read the earlier results on held-out sets 1 and 2. So for the new versions those two sets are dev sets, not held-out. Only the blind set is a fair test of this round's versions, and it was then used once to choose between versions of investor-update and meeting-to-actions, so for those two it is no longer fully untouched. research-brief v2.1.0 was also run on it (rejected on its dev result; the blind result agreed), and research-brief 2.0.1 and weekly-metrics-review 2.1.1 were re-run on it after small consistency fixes that were kept whatever the results. The research-brief and founder-outreach tasks in `evals/outcome/tasks` are new this round, written blind from the public descriptions; v1 of both was measured on them before the rewrites, so they are dev tasks too.

- The contamination test covers every folder. In a held-out set it allows only listed overlaps that are not answer figures (`answer: true` fails); any unlisted overlap fails CI.
- Run files for held-out sets live in `evals/runs/heldout/` (`heldout-...`, `heldout2-...` and `heldout3-...`). Superseded and rejected ones are in `evals/runs/heldout/archive/`.
- These runs were made inside Claude Code: Claude Sonnet 5.5 subagents wrote the answers and Claude Opus 5.5 subagents judged them blind, with no API calls (method `claude-code-subagent`). In the skills-v2 round each (task, run, condition) had its own generator and each task one judge. The packet-mode commands below are how to do the same.

Current results (with skill against without; wins, losses and ties are per-dimension judge verdicts; the interval is the task-clustered bootstrap 95% interval of the win rate excluding ties, and with 3 or 4 tasks per row it is close to the worst-to-best task range, so read the counts first; quality checks are the deterministic checks, not the judge):

| Skill and set | Won / lost / tied | Interval | Quality checks, with / without |
|---|---|---|---|
| research-brief 2.0.1, blind set | 22 / 2 / 30 | 0.80 to 1.00 | 85% / 85% |
| research-brief 2.0.1, dev tasks | 41 / 3 / 28 | 0.86 to 1.00 | 92% / 85% (it overshoots the 700-word cap on open-ended briefs) |
| founder-outreach 2.0.0, blind set | 22 / 2 / 27 | 0.83 to 1.00 | 100% / 94% |
| founder-outreach 2.0.0, dev tasks | 28 / 2 / 36 | 0.81 to 1.00 | 96% / 84% |
| weekly-metrics-review 2.1.1, blind set | 19 / 5 / 21 | 0.43 to 1.00 | 78% / 78% (over the 600-word cap in 9 of 9 runs, 8 of 9 without) |
| weekly-metrics-review 2.1.1, original tasks | 24 / 6 / 30 | 0.44 to 1.00 | 86% / 50% |
| weekly-metrics-review 2.1.1, held-out set 1 (dev) | 12 / 1 / 32 | 0.88 to 1.00 | 79% / 67% |
| weekly-metrics-review 2.1.1, held-out set 2 (dev) | 13 / 1 / 31 | 0.75 to 1.00 | 100% / 100% |
| meeting-to-actions 1.0.0, blind set | 7 / 4 / 43 | 0 to 1.00 | 100% / 97% |
| meeting-to-actions 1.0.0, original tasks | 23 / 2 / 35 | 0.73 to 1.00 | 82% / 80% |
| meeting-to-actions 1.0.0, held-out set 1 | 11 / 2 / 32 | 0.60 to 1.00 | 100% / 100% |
| investor-update 2.0.0, blind set | 9 / 6 / 30 | 0.38 to 1.00 | 100% / 98% |
| investor-update 2.0.0, original tasks | 25 / 1 / 34 | 0.88 to 1.00 | 92% / 83% |
| investor-update 2.0.0, held-out set 1 (dev) | 20 / 1 / 24 | 0.50 to 1.00 | 98% / 88% |

Rejected and replaced versions, archived: meeting-to-actions v2 (original 17 / 4 / 39, held-out set 1 10 / 1 / 34, blind 7 / 10 / 37; rejected, v1 kept); investor-update v1 on the blind set (11 / 3 / 31, level with v2 within noise; v2 kept for its dev-set results); founder-outreach v1 and research-brief v1 on their dev tasks (18 / 15 / 33 and 31 / 15 / 26); research-brief v2.1.0, a shorter-by-default attempt (dev 32 / 12 / 28, blind 23 / 11 / 20; rejected, v2.0.0 kept); weekly-metrics-review v1 on held-out set 1 (7 / 16 / 22, worse than no skill) and v2.0 (caught the Easter holiday in 0 of 3 runs of ho2-wmr-01; v2.1.0 and v2.1.1 in 3 of 3; no skill in 3 of 3, so v2.1 removes a v2.0 regression and is not a gain over no skill). research-brief 2.0.0 (dev 40 / 4 / 28, blind 28 / 4 / 22) and weekly-metrics-review 2.1.0 (original 23 / 10 / 27, held-out set 1 12 / 2 / 31, set 2 11 / 3 / 31, blind 16 / 3 / 26) were replaced by small consistency fixes, 2.0.1 and 2.1.1, which were kept whatever the results.

Disclosures (PROVENANCE.md has the details):

- Three blind-set checks were narrowed after the blind run and re-scored without a model. The before-fix file is archived. The fix moved investor-update's blind-set quality checks from 89% / 95% to 100% / 98%.
- Where a prompt was byte-identical, without-skill answers from earlier runs, some from the previous round, were reused. `evals/runs/PROVENANCE.md` lists each file and its source.
- 9 of research-brief's 22 blind-set wins are on `claims-cited`, which asks for confidence levels, the skill's own convention (9 of 9 with, 0 of 9 without). With that dimension's verdicts removed it is 13 / 2 / 30, 0.87 (0.71 to 1.00).
- weekly-metrics-review missed its own main-text target of about 350 words in all 9 blind-set runs (about 450 to 620 words, appendix left out).
- The first weekly-metrics-review v2.0 runs had copied outputs and were re-run with one generator per run.
- A few judges read the rules file with a shell `cat`.

Compare any of these with `node src/cli.ts evals outcome report --run <run file> --skills skills [--tasks evals/outcome/tasks-heldout3]`.

## Contamination

A skill's worked examples must not hand the with-skill condition part of the answer key. `tests/evals/contamination.test.ts` extracts distinctive tokens from each task: numbers with three or more digits or a decimal (19,100, 133.93, 6.3), phrases of five or more words, taken from the prompt, the input files and the rubric questions, plus a few `watch` tokens (figures that only the answer key has, like 93.7 for a 6.3 percent miss, and scenario names). It fails if any appears in a file of the matching skill, unless `evals/contamination.yml` lists it with a one-line note. The test also fails for a listed token that is no longer found, so the list is exactly what is disclosed. Entries marked `answer: true` show the skill a figure or claim the task expects in the answer; the others are shared wording, method constants (the 2.0 z-score threshold) or a shared fictional name. `outcome report --exclude-task ID` and `--only-task ID` (both repeatable) show results on a subset of tasks, for example the tasks with no `answer: true` entry. The report prints a few-tasks warning for any skill measured on fewer than 5 tasks, because the task-clustered bootstrap is rough then. A subset report is for reading only: `--skills` still checks every task of the run file, so a filter cannot hide a stale task, and the CI gate does not use a subset.

## Reproducing the committed numbers

Run files are committed in `evals/runs/`, named `trigger-<date>-<model>.json` and `outcome-<date>.json` (a run limited to some skills with `--skill` may be named `outcome-<date>-<skill>.json`). Each holds its own seed, models and method, so the report is a pure recomputation.

Recompute any committed number (no model, no key). Add `--skills skills` to also check that the file still matches the current skills:

```sh
node src/cli.ts evals trigger report --run evals/runs/<trigger run file> --cases evals/trigger/cases.yml --skills skills
node src/cli.ts evals outcome report --run evals/runs/<outcome run file> --skills skills [--skill NAME]
```

Produce a trigger run in API mode (needs the key):

```sh
export ANTHROPIC_API_KEY=...
node src/cli.ts evals trigger run --skills skills --cases evals/trigger/cases.yml \
  --model claude-haiku-5-5 --out evals/runs/trigger-$(date -u +%F)-claude-haiku-5-5.json
node src/cli.ts evals outcome run --tasks evals/outcome/tasks --skills skills \
  --model claude-sonnet-5-5 --judge-model claude-opus-5-5 --runs 3 --out evals/runs/outcome-$(date -u +%F).json
```

`--skill NAME` (repeatable) limits `outcome run` and `outcome prepare` to the tasks of those skills, for refreshing one skill without paying for all of them. The newest run file that measured a skill on the original tasks is the one the gate uses for it there, and the newest file in `evals/runs/heldout/` for each held-out set is gated too.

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

`trigger score` records the catalogue hash that the router saw (from `--work`) and compares it with the current descriptions. If a description changed since the picks were made it warns loudly: the numbers then describe the old descriptions. `outcome prepare` records each skill's folder hash in the work folder, and `outcome score` copies it into the run file.

Which bot commit and GitHub Actions run produced each committed run file, and how the committed file differs from the bot's, is in `evals/runs/PROVENANCE.md`.

The `eval-live` workflow (`.github/workflows/eval-live.yml`) runs all of the API commands above on a push to a branch named `eval-run/**`, using the repository secret, and commits the run files back to that branch with `[skip ci]`. A branch ending in `-trigger` runs only the trigger eval. A branch ending in `-skill-<name>` re-measures one skill's outcome eval, and `-skill-<a>+<b>` re-measures several in one run (for example `eval-run/fix-skill-investor-update+meeting-to-actions`). It fails, and commits nothing, if the key is missing. It gives write access and the API key to any push to `eval-run/**`, so it is acceptable only while everyone who can push to the repository is trusted. Third-party actions in both workflows are pinned to full commit SHAs (tag in a comment) and installs use `npm ci --ignore-scripts`.

## Adding a skill and its cases

1. Add the skill under `skills/<name>/` and check that `node src/cli.ts lint skills` and `scan skills` are clean. The `description` must be valid YAML: quote it if it contains `: `.
2. Add trigger cases to `evals/trigger/cases.yml`: positives (`expected: <name>`), near-miss negatives that another skill should take, and plain negatives (`expected: null`). Write them before reading the description, and give each a `dev` or `test` split. Tune descriptions on `dev` only and keep `test` for the final number.
3. Add outcome tasks under `evals/outcome/tasks/<name>/<task-id>/`: a `task.yml` (`id`, `skill`, `title`, `prompt`, `inputs`, `dimensions`, `checks`) and the input files. Use fictional data. Put hard-to-fake facts in the dimension questions, so the judge can check numbers itself.
4. Add the skill to `markscheme.yml`: `real-lint-`, `real-scan-` cases, a `trigger-<model>-f1-` case for each gated model, and an `outcome-winrate-` case once it has tasks.
5. Re-run the evals and commit the new run files. Editing a skill makes its committed run files stale, and CI fails until they are regenerated.

## The markscheme CI suite

`markscheme.yml` (58 cases, among them `outcome-winrate-<skill>` and `outcome-heldout3-<skill>` for all five skills; threshold 1.0: every case must pass, so one stale skill or one missing run file fails the gate and no percentage can hide it) is run by `boscofoulsham/markscheme` in `.github/workflows/evals.yml`, which also publishes the score badge from `main`. Its agent, `evals/markscheme-agent.ts`, takes the case input (`MARKSCHEME_INPUT`), runs the real CLI, and prints its evidence lines followed by a verdict as the **last line**, in a form only the agent produces: `RESULT: PASS <hash>` or `RESULT: FAIL <hash>`, where `<hash>` is the first 8 hex digits of the sha256 of the case input. Cases:

- `lint` and `scan` over all real skills, and over each skill alone: no errors, no warnings.
- Each malicious fixture reports every family in `fixtures/expected.yml` at least at its `min_severity`; each benign fixture reports nothing above its `max_severity`.
- Trigger, one set of cases per model (`trigger-report <model> <skill|macro>`): macro F1 and every skill's F1 are at least 0.8, from the latest `evals/runs/trigger-<date>-<model>.json` of that model. Every committed model is gated, not just the newest file. The F1 is over all cases (both splits).
- Outcome, one case per skill with tasks (`outcome-report <skill>`): each skill has a **claim level** in `evals/claims.yml`, and the gate checks that claim against the committed runs. There are two levels:
  - `uplift`: the **lower end of the task-clustered bootstrap 95% interval** of the tie-excluded with-skill win rate must be above 0.5. This was chosen over "point estimate above 0.5" because a point estimate of 0.6 on a dozen verdicts is compatible with no effect, and over Wilson because Wilson treats the correlated dimension verdicts of one task as independent and is too narrow. The report still prints the Wilson interval, labelled, and the per-task wins, but only the bootstrap bound gates.
  - `no-harm`: the deterministic **quality checks must pass at least as often with the skill as without it**, and the **tie-excluded win rate must be at least 0.4**, so the judge does not show the skill to be clearly worse. The 0.4 floor was chosen after the runs were seen. It replaces an earlier "interval upper end at least 0.5" leg, which with 3 tasks passed even v1 of weekly-metrics-review (7 wins, 16 losses). The floor fails weekly-metrics-review v1 (0.30). This is a weaker bar than `uplift`. It does not say the skill helps, and it does not prove no harm. It says the runs did not show clear harm. It is used where the blind set does not support an uplift claim. The point is that the README and the gate never claim more than the runs show.
  - Current claims: research-brief and founder-outreach `uplift`; investor-update, meeting-to-actions and weekly-metrics-review `no-harm`. meeting-to-actions moved down from `uplift` in the skills-v2 round: on the blind set its lower bound is 0, not above 0.5.
  - Each claim is applied to the newest run that measured the skill on the original tasks, and to the newest run on each held-out set for that skill (`heldout`, `heldout2` and `heldout3` in `evals/runs/heldout/`; `HELDOUT_SETS` in `evals/markscheme-agent.ts`). A claim has to hold on all of them.
  - `runs: 3` in `evals/claims.yml` is the required run count: a gated run file with any other number of runs per task fails, so a file cannot keep its best runs and drop the rest.
- Lock consistency (`lock-consistency`): no entry in `evals/runs/inputs.lock.json` disagrees with the hashes a run file records itself, and none names a run file that does not exist.
- Coverage (`outcome-coverage`): every skill that has outcome tasks under `evals/outcome/tasks` must have a newest outcome run file that measured it and matches the current skill. This catches a new measured skill nobody wrote a case for, and a deleted run file.
- Every trigger and outcome case also requires that the run file matches the current skills, cases and tasks (see "Staleness").
- Every case asserts, with markscheme's `regex` check, that the output ends with its own line `RESULT: PASS <its hash>` (`/\nRESULT: PASS 1a2b3c4d\n?$/`), and with `not-contains` that `RESULT: FAIL` is absent. A skill cannot spoof this. The agent prints untrusted text (skill names, lint and scan messages, decoded hidden text, ids from run files) only after escaping control, invisible, tag and line characters, so it cannot start a line, and replacing any `RESULT:` (any case, any spacing) with `result(colon)`. Only the agent's final line carries the marker.
- Malicious fixtures: each expected threat family needs at least one finding at warning or above (a family seen only at info is not caught), and some finding must reach the fixture's `min_severity`.
- The agent escapes terminal control characters (ESC, C1, bidi, zero-width) in everything it prints (see above), and so do `trigger report` and `outcome report` for the strings they take from run files (model outputs, rationales, leak lists, ids). JSON output keeps those characters as `\uXXXX` escapes, so it stays valid JSON.

`tests/evals/gate.test.ts` proves the gate does not fail open: in a temp copy of the repository, appending a line to a measured skill's `SKILL.md`, deleting the outcome run files, and deleting the trigger run files each make the matching cases fail. It also reproduces the three attacks a reviewer used on the gate and shows the suite fails: a skill hiding `RESULT: PASS` in invisible tag characters, a skill folder named `result-pass` and a lint message containing the marker (spoofed verdict); a relabelled `expected` in `cases.yml` (relabelled trigger case); and a raised `max-words` limit in `task.yml` (edited outcome check).

If there is no run file for a case, it prints `NO RUN FILE` and fails, so the badge stays below threshold until real numbers are committed.

### What CI gates, and what it does not

CI checks thresholds computed from the committed run files, and that those files match the current skills, trigger cases and outcome tasks. It does **not** call a model, so it cannot tell whether the committed files were produced honestly or with the harness as written. It checks only the won/lost/tied counts the top-level README quotes beside its `outcome report` commands (tests/readme.test.ts runs each one, and fails if a gated run file has no quoted command or the README names a run file that does not exist); any other figure in a README can go out of date without CI noticing, so quote figures from the run files. It does not gate the leak count or the format checks; they are reported only. The outcome gate is the claim level in `evals/claims.yml`: for `uplift`, the clustered bootstrap lower bound must be above 0.5; for `no-harm`, see above. The Wilson interval is reported only. A run file must also cover every current task of each skill it measured, with a complete set of results for every run, and no two runs of one task and condition may have the same output text once whitespace is collapsed (a copied run).

The `judged-trigger` job on `main` runs a live trigger eval with `claude-haiku-5-5` when the secret exists, and uploads the run file as an artefact. It does not commit it.

## Honest limits

- **Packet mode is not a router.** Subagents see a batch of 20 prompts at once and can compare them, which a router seeing one message cannot. Batch context can help or hurt. API mode asks one question at a time and is the closer test.
- **The judge is an LLM.** It can be wrong, prefer longer answers or favour its own style. Blinding and position balancing reduce bias without removing it. Deterministic checks exist as a cross-check that does not depend on a judge.
- **Small n means wide intervals.** The Wilson interval treats verdicts as independent, but dimensions within one task and run are correlated, so it is optimistic; the clustered bootstrap fixes that but is coarse with few tasks. With a handful of tasks, a difference between two skills or two models is rarely meaningful. The trigger cases are about 100 across five skills, so a per-skill F1 moves a lot on a single case.
- **Descriptions were tuned against the cases.** Quote the `test`-split number as the headline (`--split test`), and treat any figure measured on `dev` after tuning as optimistic. The CI gate uses all cases, so it is a floor, not the headline.
- **Fictional data, hand-written tasks.** Tasks are made up by the authors, so they measure what the authors thought to test. The held-out sets help here, but they are still only 3 tasks per skill and set, and only the blind set is unseen by this round's rewrites.
- **Subagent runs have no bot commit.** Every outcome run except the meeting-to-actions run on the original tasks was made inside Claude Code, so there is no GitHub Actions record to compare them with. The run files store every output and verdict, and `outcome report` recomputes the figures from them.
- **One run is one sample.** Current Claude models do not accept a temperature setting (the API rejects it), so every call samples at the model default and repeat runs can differ. That is why outcome runs repeat each task three times and report pass^k.
