# Evals

Each skill in this repository is tested three ways: does it trigger when it should, does it make the output better, and is it safe to install. This folder holds the cases and the committed run files. The code is in `src/evals/` and runs through `skillcheck evals`, which is `node src/cli.ts evals` from a clone.

| Eval | Question | Needs a model? | Cases |
|---|---|---|---|
| Trigger | Does a router pick the right skill, or none? | Yes | `evals/trigger/cases.yml` |
| Outcome | Is the output better with the skill than without it? | Yes | `evals/outcome/tasks/<skill>/<task>/task.yml` |
| markscheme CI suite | Do lint, scan, the fixtures and the committed numbers still hold? | No | `markscheme.yml` |

A rule runs through all of it: a check that did not run is reported as skipped and never counts as a pass. Without `ANTHROPIC_API_KEY`, the `run` commands print `skipped (no ANTHROPIC_API_KEY)` and write nothing.

Exit codes: 0 fine, 1 a threshold was missed, 2 bad usage or invalid input.

## Two ways to get model answers

**API mode** (`trigger run`, `outcome run`) calls the Anthropic Messages API directly with `fetch` and needs `ANTHROPIC_API_KEY`. Model output is untrusted: it is parsed strictly, and anything outside the allowed set (an unknown skill, extra keys, prose around the JSON) fails the whole run rather than being counted as "none". Requests retry on 429 and 5xx with backoff, at most four tries each. `--concurrency` defaults to 4. `--max-calls` (default 400) stops a run before it spends more, and the run files record total calls and tokens in `meta.usage`.

**Packet mode** (`prepare`, then `score`) writes self-contained packets to a work folder. Someone else answers them (here, Claude Code subagents) into a picks or verdicts file, and `score` computes everything. Work folders live in `.eval-work/` and are not committed.

## Trigger eval

The router sees a catalogue (each skill's name and description, order shuffled by seed) and one user message, and must name a skill or none. Cases are in `evals/trigger/cases.yml` with a `dev` and a `test` split. Expected labels never reach the work folder, and packet ids are opaque hashes (`q-...`) because ids such as `iu-pos-01` would give the answer away.

Metrics, for each skill s over the scored cases:

- tp: expected s and picked s. fp: picked s and expected something else (another skill or none). fn: expected s and picked something else.
- precision = tp / (tp + fp), recall = tp / (tp + fn), F1 = 2PR / (P + R). Each is 0 when its denominator is 0, so a skill that is never picked scores precision 0 rather than getting credit for having no evidence.
- Macro F1 is the unweighted mean of the per-skill F1. Accuracy counts every case, including expected-none ones.
- The report ends with a confusion matrix: rows are what was expected (including `none`), columns what was picked.

## Outcome eval

For each task and run (default 3) the harness builds two prompts. The with-skill prompt is the skill's `SKILL.md`, its `references/` files and any script the skill mentions (as text, with a note that the model may run it only if it has code execution), followed by exactly the without-skill prompt: the task and its input files, which are marked as data. A judge then sees the two outputs labelled A and B, with no mention of skills or conditions. Which condition is A is balanced across pairs (half each) and shuffled by seed; the key is kept in `key.json`, outside `judge/`.

The judge answers each rubric dimension separately: does A meet it, does B meet it, which is better (A, B or tie), and one sentence why. Answers are JSON lines matching `DimensionVerdict`. `outcome score` unblinds them, runs the deterministic checks from `task.yml` on every output and reports, per skill:

- **Pairwise win rate** of with-skill over without-skill, counted per (task, run, dimension) verdict as wins / (wins + losses). Ties are reported separately and left out. It is `n/a` if there are no decisive verdicts, never 0 or 1 by default. The Wilson 95% interval is shown next to it.
- **Per-dimension pass rates** for both conditions, and **deterministic check pass rates** for both.
- **pass^k**: the fraction of tasks where the condition passes every dimension and every check in all k runs. **Mean pass@1**: the fraction of all (task, run) attempts that pass everything.

Checks in `task.yml`: `contains` (case sensitive), `icontains`, `regex`, `not-regex` and `max-words`. A regex may be written `/pattern/flags`, with a leading `(?i)` style group (translated to flags, since JavaScript lacks it) or as a bare pattern. An invalid regex stops loading with the file name.

## Reproducing the committed numbers

Run files are committed in `evals/runs/`, named `trigger-<date>-<model>.json` and `outcome-<date>.json`. Each holds its own seed, models and method, so the report is a pure recomputation.

Recompute any committed number (no model, no key):

```sh
node src/cli.ts evals trigger report --run evals/runs/<trigger run file> --cases evals/trigger/cases.yml
node src/cli.ts evals outcome report --run evals/runs/<outcome run file>
```

Produce a trigger run in API mode (needs the key):

```sh
export ANTHROPIC_API_KEY=...
node src/cli.ts evals trigger run --skills skills --cases evals/trigger/cases.yml \
  --model claude-haiku-5-5 --out evals/runs/trigger-$(date -u +%F)-claude-haiku-5-5.json
node src/cli.ts evals outcome run --tasks evals/outcome/tasks --skills skills \
  --model claude-sonnet-5-5 --judge-model claude-opus-5-5 --runs 3 --out evals/runs/outcome-$(date -u +%F).json
```

Produce a trigger run in packet mode (the method planned for the first committed numbers):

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

`trigger score` records the catalogue hash that the router saw (from `--work`) and compares it with the current descriptions. If a description changed since the picks were made it warns loudly: the numbers then describe the old descriptions.

The `eval-live` workflow (`.github/workflows/eval-live.yml`) runs all of the API commands above on a push to a branch named `eval-run/**`, using the repository secret, and commits the run files back to that branch with `[skip ci]`. It fails, and commits nothing, if the key is missing.

## Adding a skill and its cases

1. Add the skill under `skills/<name>/` and check that `node src/cli.ts lint skills` and `scan skills` are clean. The `description` must be valid YAML: quote it if it contains `: `.
2. Add trigger cases to `evals/trigger/cases.yml`: positives (`expected: <name>`), near-miss negatives that another skill should take, and plain negatives (`expected: null`). Write them before reading the description, and give each a `dev` or `test` split. Tune descriptions on `dev` only and keep `test` for the final number.
3. Add outcome tasks under `evals/outcome/tasks/<name>/<task-id>/`: a `task.yml` (`id`, `skill`, `title`, `prompt`, `inputs`, `dimensions`, `checks`) and the input files. Use fictional data. Put hard-to-fake facts in the dimension questions, so the judge can check numbers itself.
4. Add the skill to `markscheme.yml`: `real-lint-`, `real-scan-` and `trigger-f1-` cases, and an `outcome-winrate-` case once it has tasks.
5. Re-run the evals and commit the new run files.

## The markscheme CI suite

`markscheme.yml` (threshold 0.9) is run by `boscofoulsham/markscheme@v1` in `.github/workflows/evals.yml`, which also publishes the score badge from `main`. Its agent, `evals/markscheme-agent.ts`, takes the case input (`MARKSCHEME_INPUT`), runs the real CLI, and prints verdict lines ending in `RESULT: PASS` or `RESULT: FAIL`. Cases:

- `lint` and `scan` over all real skills, and over each skill alone: no errors, no warnings.
- Each malicious fixture reports every family in `fixtures/expected.yml` at least at its `min_severity`; each benign fixture reports nothing above its `max_severity`.
- Trigger: macro F1 and every skill's F1 are at least 0.8, from the **latest** `evals/runs/trigger-*.json` by file name.
- Outcome: with-skill win rate above 0.5 for each measured skill, from the latest `evals/runs/outcome-*.json`.

If there is no run file, those cases print `NO RUN FILE` and fail, so the badge stays below threshold until real numbers are committed. If two models have run files on the same date, the one later in alphabetical order is used, so commit only the run you want gated.

The `judged-trigger` job on `main` runs a live trigger eval with `claude-haiku-5-5` when the secret exists, and uploads the run file as an artefact. It does not commit it.

## Honest limits

- **Packet mode is not a router.** Subagents see a batch of 20 prompts at once and can compare them, which a router seeing one message cannot. Batch context can help or hurt. API mode asks one question at a time and is the closer test.
- **The judge is an LLM.** It can be wrong, prefer longer answers or favour its own style. Blinding and position balancing reduce bias without removing it. Deterministic checks exist as a cross-check that does not depend on a judge.
- **Small n means wide intervals.** The win-rate interval treats verdicts as independent, but dimensions within one task and run are correlated, so it is optimistic. With a handful of tasks, a difference between two skills or two models is rarely meaningful. The trigger cases are about 100 across five skills, so a per-skill F1 moves a lot on a single case.
- **Descriptions were tuned against the cases.** Use the `test` split for the number you quote, and treat any figure measured on `dev` after tuning as optimistic.
- **Fictional data, hand-written tasks.** Tasks are made up by the authors, so they measure what the authors thought to test.
- **One run is one sample.** Current Claude models do not accept a temperature setting (the API rejects it), so every call samples at the model default and repeat runs can differ. That is why outcome runs repeat each task three times and report pass^k.
