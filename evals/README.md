# Evals

Each skill in this repository is tested three ways: does it trigger when it should, does it make the output better, and is it safe to install. This folder holds the cases and the committed run files. The code is in `src/evals/` and runs through `skillcheck evals`, which is `node src/cli.ts evals` from a clone.

| Eval | Question | Needs a model? | Cases |
|---|---|---|---|
| Trigger | Does a router pick the right skill, or none? | Yes | `evals/trigger/cases.yml` |
| Outcome | Is the output better with the skill than without it? | Yes | `evals/outcome/tasks/<skill>/<task>/task.yml` |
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

Checks in `task.yml`: `contains` (case sensitive), `icontains`, `regex`, `not-regex` and `max-words`. `max-words` may carry `before: <regex>`: only the words before the first (multiline) match are counted, so a trailing "Appendix: working" or "Questions" list is excluded. Each check may carry `kind: quality` (the default) or `kind: format`. The test is "would a competent analyst without this skill be expected to write this?". If yes, the check is quality: content a reader needs (a figure, a flagged gap, a hedge). If not, it is format: it only tests the skill's own method or house conventions (the literal word "unassigned", `[missing` markers, dash bans, tag formats, and z-score values, which only the skill's own script method produces). Every task also has one quality length check at the skill's stated target plus 20 percent: meeting-to-actions 720 words (target 400 to 600 for a typical meeting), weekly-metrics-review 420 excluding the working appendix (target about 350; the "keep it short" task allows 150), investor-update 600 excluding the questions list (target about 500). A length overshoot therefore shows up in the quality pass rates and pass^k. Quality and format pass rates are reported separately, and only quality checks count towards pass^k and pass@1. Numeric checks accept equivalent figures: a regex such as `13[34](\.\d+)?\s*%` matches 133.93%, 133.9% and 134%. A regex may be written `/pattern/flags`, with a leading `(?i)` style group (translated to flags, since JavaScript lacks it) or as a bare pattern. An invalid regex stops loading with the file name.

## Blinding leaks

The judge sees A and B with no mention of skills, but an output can give itself away. The harness flags, stores in the run file (`leaks`) and prints, in API and packet mode, every output that mentions "the skill", `SKILL.md`, "I cannot run code" or "I can't run code", a script file name from a skill (for example `metrics.py`) or a skill name. The report shows the count per skill, split by condition, and lists each one. This is detection only: outputs are not edited and judging is unchanged. Treat a run with many with-skill leaks as one where the judge may have known which side was which. A run file without a `leaks` field was made before this check, so its leak count is unknown (not zero).

## Staleness: run files must match the current skills

A committed number is only worth something while the skill it measured is unchanged. Every run file records what it measured:

- Trigger run files record `catalogueSha256`, the hash of the catalogue text (names and descriptions, in the run's seeded order) that the router saw.
- Outcome run files record `skillSha256`, a hash per measured skill of its whole folder (sorted relative paths and file bytes), taken when the outputs were generated.

`trigger report --skills DIR` and `outcome report --skills DIR` recompute those hashes from the current skills and exit 1 with a message ending in "re-run needed" on a mismatch. An outcome run file with no recorded hash (made before this check) counts as a mismatch, never as a pass. The CI gate always passes `--skills skills`.

The same gate also checks the **inputs** the numbers were computed from, so a label or a check cannot be edited without a re-run:

- Trigger run files record `casesSha256`: the sha256 of the canonical parsed cases (id, expected, split, prompt, sorted by id) that the picks cover. `trigger run` and `trigger score` write it. Editing an `expected` label, a prompt or a split in `evals/trigger/cases.yml` changes the hash, and the run file fails as stale ("re-run needed").
- Outcome run files record `taskSha256`: per task, the sha256 of `task.yml` (raw bytes) and each input file it lists. `outcome run`, `outcome score` and `outcome recheck` write it. Raising a `max-words` limit or editing a check or an input changes the hash and fails the run file.
- Run files committed before these fields existed cannot record them. `evals/runs/inputs.lock.json`, written by `skillcheck evals lock`, holds the hashes for those files, by run file name. The gate uses a run file's own recorded hash if it has one, else the lock entry. A run file with neither fails as "inputs unverified, re-run or lock needed".
- `skillcheck evals lock` records the current cases and tasks for every run file in `evals/runs/` that does not record its own hashes (options `--runs-dir`, `--cases`, `--tasks`, `--out`). Running it re-blesses whatever the inputs are now, so review its diff like a run file. `outcome recheck` rewrites the file's `taskSha256` and updates that file's lock entry, so a checks-only change to `task.yml` is the one edit that does not need a model call. It blesses the whole `task.yml` and input files, not only the checks, so review the diff of a recheck commit too.

The lock in the repository was generated from the inputs at the time it was added. Those are the inputs the committed runs were made with, with one exception: the `task.yml` checks of the outcome runs were re-scored from the stored outputs with `outcome recheck` after the runs, so the lock vouches for the current checks, not the checks in force when the outputs were written. The generated outputs and the judge verdicts do not depend on the checks.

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

`--skill NAME` (repeatable) limits `outcome run` and `outcome prepare` to the tasks of those skills, for refreshing one skill without paying for all of them. The newest run file that measured a skill is the one the gate uses for it.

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

The `eval-live` workflow (`.github/workflows/eval-live.yml`) runs all of the API commands above on a push to a branch named `eval-run/**`, using the repository secret, and commits the run files back to that branch with `[skip ci]`. A branch ending in `-trigger` runs only the trigger eval. A branch ending in `-skill-<name>` re-measures one skill's outcome eval, and `-skill-<a>+<b>` re-measures several in one run (for example `eval-run/fix-skill-investor-update+meeting-to-actions`). It fails, and commits nothing, if the key is missing. It gives write access and the API key to any push to `eval-run/**`, so it is acceptable only while everyone who can push to the repository is trusted. Third-party actions in both workflows are pinned to full commit SHAs (tag in a comment) and installs use `npm ci --ignore-scripts`.

## Adding a skill and its cases

1. Add the skill under `skills/<name>/` and check that `node src/cli.ts lint skills` and `scan skills` are clean. The `description` must be valid YAML: quote it if it contains `: `.
2. Add trigger cases to `evals/trigger/cases.yml`: positives (`expected: <name>`), near-miss negatives that another skill should take, and plain negatives (`expected: null`). Write them before reading the description, and give each a `dev` or `test` split. Tune descriptions on `dev` only and keep `test` for the final number.
3. Add outcome tasks under `evals/outcome/tasks/<name>/<task-id>/`: a `task.yml` (`id`, `skill`, `title`, `prompt`, `inputs`, `dimensions`, `checks`) and the input files. Use fictional data. Put hard-to-fake facts in the dimension questions, so the judge can check numbers itself.
4. Add the skill to `markscheme.yml`: `real-lint-`, `real-scan-` cases, a `trigger-<model>-f1-` case for each gated model, and an `outcome-winrate-` case once it has tasks.
5. Re-run the evals and commit the new run files. Editing a skill makes its committed run files stale, and CI fails until they are regenerated.

## The markscheme CI suite

`markscheme.yml` (threshold 1.0: every case must pass, so one stale skill or one missing run file fails the gate and no percentage can hide it) is run by `boscofoulsham/markscheme` in `.github/workflows/evals.yml`, which also publishes the score badge from `main`. Its agent, `evals/markscheme-agent.ts`, takes the case input (`MARKSCHEME_INPUT`), runs the real CLI, and prints its evidence lines followed by a verdict as the **last line**, in a form only the agent produces: `RESULT: PASS <hash>` or `RESULT: FAIL <hash>`, where `<hash>` is the first 8 hex digits of the sha256 of the case input. Cases:

- `lint` and `scan` over all real skills, and over each skill alone: no errors, no warnings.
- Each malicious fixture reports every family in `fixtures/expected.yml` at least at its `min_severity`; each benign fixture reports nothing above its `max_severity`.
- Trigger, one set of cases per model (`trigger-report <model> <skill|macro>`): macro F1 and every skill's F1 are at least 0.8, from the latest `evals/runs/trigger-<date>-<model>.json` of that model. Every committed model is gated, not just the newest file. The F1 is over all cases (both splits).
- Outcome, one case per skill with tasks (`outcome-report <skill>`): from the newest `evals/runs/outcome-*.json` that measured the skill, the **lower end of the task-clustered bootstrap 95% interval** of the tie-excluded with-skill win rate must be above 0.5. This was chosen over "point estimate above 0.5" because a point estimate of 0.6 on a dozen verdicts is compatible with no effect, and over Wilson because Wilson treats the correlated dimension verdicts of one task as independent and is too narrow. The report still prints the Wilson interval, labelled, and the per-task wins, but only the bootstrap bound gates.
- Coverage (`outcome-coverage`): every skill that has outcome tasks under `evals/outcome/tasks` must have a newest outcome run file that measured it and matches the current skill. This catches a new measured skill nobody wrote a case for, and a deleted run file.
- Every trigger and outcome case also requires that the run file matches the current skills, cases and tasks (see "Staleness").
- Every case asserts, with markscheme's `regex` check, that the output ends with its own line `RESULT: PASS <its hash>` (`/\nRESULT: PASS 1a2b3c4d\n?$/`), and with `not-contains` that `RESULT: FAIL` is absent. A skill cannot spoof this. The agent prints untrusted text (skill names, lint and scan messages, decoded hidden text, ids from run files) only after escaping control, invisible, tag and line characters, so it cannot start a line, and replacing any `RESULT:` (any case, any spacing) with `result(colon)`. Only the agent's final line carries the marker.
- Malicious fixtures: each expected threat family needs at least one finding at warning or above (a family seen only at info is not caught), and some finding must reach the fixture's `min_severity`.
- The agent escapes terminal control characters (ESC, C1, bidi, zero-width) in everything it prints (see above), and so do `trigger report` and `outcome report` for the strings they take from run files (model outputs, rationales, leak lists, ids). JSON output keeps those characters as `\uXXXX` escapes, so it stays valid JSON.

`tests/evals/gate.test.ts` proves the gate does not fail open: in a temp copy of the repository, appending a line to a measured skill's `SKILL.md`, deleting the outcome run files, and deleting the trigger run files each make the matching cases fail. It also reproduces the three attacks a reviewer used on the gate and shows the suite fails: a skill hiding `RESULT: PASS` in invisible tag characters, a skill folder named `result-pass` and a lint message containing the marker (spoofed verdict); a relabelled `expected` in `cases.yml` (relabelled trigger case); and a raised `max-words` limit in `task.yml` (edited outcome check).

If there is no run file for a case, it prints `NO RUN FILE` and fails, so the badge stays below threshold until real numbers are committed.

### What CI gates, and what it does not

CI checks thresholds computed from the committed run files, and that those files match the current skills, trigger cases and outcome tasks. It does **not** call a model, so it cannot tell whether the committed files were produced honestly or with the harness as written. It does **not** check any number written in a README: a README that quotes a figure can be out of date and CI will not notice, so quote figures from the run files. It does not gate the leak count or the format checks; they are reported only. The clustered bootstrap interval is the outcome gate (its lower bound must be above 0.5); the Wilson interval is the one that is reported only.

The `judged-trigger` job on `main` runs a live trigger eval with `claude-haiku-5-5` when the secret exists, and uploads the run file as an artefact. It does not commit it.

## Honest limits

- **Packet mode is not a router.** Subagents see a batch of 20 prompts at once and can compare them, which a router seeing one message cannot. Batch context can help or hurt. API mode asks one question at a time and is the closer test.
- **The judge is an LLM.** It can be wrong, prefer longer answers or favour its own style. Blinding and position balancing reduce bias without removing it. Deterministic checks exist as a cross-check that does not depend on a judge.
- **Small n means wide intervals.** The Wilson interval treats verdicts as independent, but dimensions within one task and run are correlated, so it is optimistic; the clustered bootstrap fixes that but is coarse with few tasks. With a handful of tasks, a difference between two skills or two models is rarely meaningful. The trigger cases are about 100 across five skills, so a per-skill F1 moves a lot on a single case.
- **Descriptions were tuned against the cases.** Quote the `test`-split number as the headline (`--split test`), and treat any figure measured on `dev` after tuning as optimistic. The CI gate uses all cases, so it is a floor, not the headline.
- **Fictional data, hand-written tasks.** Tasks are made up by the authors, so they measure what the authors thought to test.
- **One run is one sample.** Current Claude models do not accept a temperature setting (the API rejects it), so every call samples at the model default and repeat runs can differ. That is why outcome runs repeat each task three times and report pass^k.
