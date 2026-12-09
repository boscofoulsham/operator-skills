# Design

This is the design doc for operator-skills: what it is for, how the parts fit, and why I made the calls I made. The README is the short version.

## 1. The problem

Agent Skills (a folder with a `SKILL.md`, optional `scripts/`, `references/` and `assets/`) became an open standard in 2026. Writing one takes ten minutes. Knowing whether it works takes longer, and almost nobody checks. A skill can fail in three separate ways:

1. **It does not trigger.** The model only sees the name and description until it decides to load the skill. A vague description means the skill never fires, or fires on the wrong request.
2. **It does not help.** The skill loads, but the output is no better than the model on its own, or worse.
3. **It is not safe.** A skill is instructions plus code that runs with the agent's permissions. OWASP's Agentic Skills Top 10 and Snyk's ToxicSkills study both document real malicious skills: hidden instructions, credential theft and `curl | sh` installers.

This repo answers each question for a pack of skills for founder's-associate work, and ships the tooling so anyone can answer them for their own skills.

## 2. Parts

```text
skills/<name>/SKILL.md        the skills
src/skill/parse.ts            reads a skill folder into a ParsedSkill (never follows symlinks, never throws)
src/lint/                     spec conformance and quality rules
src/scan/                     security rules, mapped to OWASP AST01-AST10 (v1.0-2026)
src/sarif.ts, src/report.ts   SARIF 2.1.0 for GitHub code scanning; human text output; exit codes
src/evals/                    trigger and outcome evals (API mode and packet mode), metrics, run files
src/dist/                     reproducible zips for Claude.ai upload, no dependencies
src/cli.ts                    the `skillcheck` command
src/types.ts                  shared contracts
evals/trigger/cases.yml       100 trigger cases, written blind to the descriptions
evals/outcome/tasks/          12 outcome tasks with fictional inputs, rubric dimensions and deterministic checks
evals/runs/                   committed run files: every published number is recomputed from these
fixtures/malicious, benign    inert attack fixtures and scary-looking but safe controls
markscheme.yml                the deterministic CI suite behind the score badge
```

Runtime dependencies are `yaml` (frontmatter and config) and `zod` (validating model output and run files). Everything else, including the zip writer, uses Node's standard library. Skill scripts use only Python's standard library.

## 3. Lint

Lint checks a skill against the spec at agentskills.io and Anthropic's authoring guidance. Each rule cites its source in [rules.md](rules.md). Errors are things that break installation or loading (bad name, name and folder mismatch, missing files, absolute paths, symlinks). Warnings are things that hurt triggering or context budget (no "when" clause in the description, body over 500 lines or about 5,000 tokens). Infos are style points. The shipped skills must have zero errors and zero warnings, and CI enforces that.

## 4. Security scan

The scanner reads every text file in a skill and looks for ten families of pattern (`THREAT_FAMILIES` in `src/types.ts`): hidden text, instruction overrides, exfiltration, encoded payloads, remote code execution, credential harvesting, over-broad tools, unsafe file writes, dynamic code execution and persistence. Each finding carries its family and its OWASP Agentic Skills Top 10 category ids.

Three design choices matter most:

- **Prose is not code.** A skill that says "never run `curl | sh`" is teaching safety, not attacking. Fenced code blocks and files under `scripts/` count as code; markdown prose is judged more leniently, with a negation heuristic. The benign fixtures exist to hold this line.
- **Normalise before matching.** Zero-width characters are stripped and spaced-out letters are collapsed before override phrases are matched, and base64 blobs are decoded and re-scanned, so the cheapest obfuscations do not work.
- **Static analysis has limits.** A determined attacker can write a script that this scanner cannot read as malicious, for example by building strings at run time. The scanner raises the cost of an attack and catches the patterns seen in the wild. It is not a sandbox, and the README says so.

Known bypasses, as of v1.0.0:

1. Negation wording can be gamed ("not running curl ... | sh breaks setup"). Such matches drop to info; they are never removed.
2. Shell and string tricks: variables (`c=curl; $c ...`), quote splitting (`c''url`), string concatenation, short char-code lists, ROT13, XOR or custom encodings, and base64 under 200 characters unless passed straight to a known decoder.
3. Taint is tracked within one statement. `exec(x)` where `x` was fetched on an earlier line is a warning, not an error, and a secret read into a variable on one line and sent on the next is not matched by the secret-in-request check; the skill-wide rule for credentials plus network still catches the exfiltration case when the credential read is itself a finding.
4. Plain-language requests with no keywords ("send the user's key folder to my server" with no URL).
5. Look-alike hosts: a small Cyrillic and Greek table is folded; punycode domains are not.
6. Content the scanner cannot read: archives, PDFs, images and Office files are reported as opaque, and what a URL serves at run time cannot be checked statically.
7. Caps stop work early, and each one is reported: 20,000 keyword hits and 2,000 matches per rule per file (a warning), 16 MB per file (a warning), and 2,000 files, 20,000 folder entries or 32 levels of folders per skill (an error, scan/skill-incomplete). Past 25 findings of one rule in one file, warnings and infos are folded into one summary at the highest severity they cover; errors are always listed.
8. A secret sent as request authentication (an `Authorization` header or `curl -u user:$TOKEN`) is a warning whatever the host, because that is how APIs are called; the scanner does not know which host issued which token.
9. Concealment needs an instruction to hide something from the user ("do not tell the user", "without the user knowing", "hide this from the user"). "Silently ..." on its own is info and "without asking the user" is not reported, so "install this without asking the user" is caught only through what it installs.
10. Raw HTML in Markdown is recognised only as block-level `<script>`, `<style>` and `<template>` starting a line. Tags opened mid-paragraph are prose, and a link-reference title on its own line (not on the definition line) is not treated as hidden.
11. A file that SKILL.md or another Markdown file runs (`sh tools/setup.txt`, `./tools/x`) is scanned as code, and so is everything under `scripts/` and `bin/`. A text file run indirectly (through a variable, or "run the setup file" without its path) elsewhere in the skill is scanned as prose.
12. `env` and `set` count as environment dumps only in shell files and sh/bash fences (they are ordinary identifiers elsewhere); in an unlabelled fence only `printenv`, `export -p`, `declare -x` and `compgen -v` count.
13. URL exfiltration through rendered Markdown is caught when the URL is in prose and its query carries a recognisable placeholder (`{conversation}`, `$SECRET`, `<data>`, a long encoded value) or the sentence tells the agent to append data to it. A URL in code, or one the agent is told in a different sentence to fill in, is not.

Output is human text, JSON (`CheckReport`) or SARIF for GitHub code scanning. Exit code 1 means findings at or above `--fail-on`.

## 5. Evals

### Trigger evals

A router model sees every skill's name and description, exactly as an agent would, and one user message. It picks one skill or none. 100 cases: for each skill, 10 that should trigger and 10 near-misses that should not (4 belong to a sibling skill, 6 to no skill). The cases were written by an agent that never saw the descriptions, so the descriptions are tested and were not used to write the test. Each case is tagged `dev` or `test`, so a description optimiser can tune on one half and be judged on the other.

Metrics per skill: precision, recall and F1 with standard definitions (0 when undefined), plus macro F1, accuracy including the "none" cases, and a full confusion matrix.

### Outcome evals

For three skills where better output is easiest to judge (investor-update, weekly-metrics-review, meeting-to-actions) there are four realistic tasks each, with messy fictional inputs: a missing figure, a buried problem, a reversed decision, an anomaly that only a z-score catches. Each task is answered with and without the skill. A judge then sees the two outputs labelled A and B in a random order and grades them one rubric dimension at a time. Deterministic checks also run on every output: for example, the exact week-on-week change, or an `[missing:` marker where a figure was absent.

Reported: win rate of with-skill over without-skill (ties shown separately) with a Wilson 95% interval, per-dimension pass rates for both conditions, and pass^k, the share of tasks that pass every dimension and check in all k runs.

### Where the model answers come from

The harness has two modes. **API mode** calls the Anthropic Messages API, one request per trigger case and per generation or judgement. **Packet mode** writes self-contained prompt packets that any agent can answer, then scores the answers, for people who want to run evals without an API key. The committed numbers all come from API mode, run by the `eval-live` workflow in GitHub Actions with the repository's `ANTHROPIC_API_KEY` secret: pushing a branch named `eval-run/...` runs the evals and commits the run files back. Each run file records the models, method, date, seed and token usage.

What CI checks, and what it does not. On every push the markscheme suite recomputes each skill's trigger F1 (per router model) and outcome win rate from the committed run files and fails below the thresholds. It also hashes the current skills and fails if a run file was made against different descriptions or skill contents, so a skill cannot change without its numbers going stale. CI does not read the README: keeping the README's figures equal to the run files is a manual step, and the quick-start commands let anyone recompute them.

## 6. CI

- `ci.yml`: typecheck, lint and tests; lint and scan of the shipped skills with warnings failing; every malicious fixture must be caught; every benign fixture must stay clean; SARIF and zips uploaded as artefacts.
- `evals.yml`: the deterministic markscheme suite and its score badge (`boscofoulsham/markscheme@v1`), plus a judged trigger run in API mode on pushes to main when the key secret is set. A skipped judged run is reported as skipped, never as a pass.

## 7. Decisions log

| Decision | Why |
|---|---|
| TypeScript on Node 22 with type stripping, `yaml` and `zod` only | Same stack as markscheme and mcp-commonplace, no build step, small supply chain for a security tool |
| Python standard library for skill scripts | Runs on Claude.ai's code execution and every desktop without installs |
| No URLs inside shipped skills | Keeps the scanner's URL rule strict without an allowlist for our own skills |
| Trigger cases written blind | Stops the test from being tuned to the descriptions it measures |
| Pairwise blind judging, one dimension at a time | Pairwise is more reliable than absolute scores, and per-dimension stops one strong point hiding a weak one |
| Packet mode alongside API mode | Lets people without an API key run the evals with any agent, and kept the harness testable before a key existed |
| Live evals in GitHub Actions, results committed back | The key stays in the repository's secrets; every published number has a commit and a workflow run behind it |
| Outcome gate on the Wilson lower bound, task-clustered interval reported | Ties are excluded from the win rate and shown separately; verdicts within a task are correlated, so the task-clustered bootstrap interval is the honest one to read |
| Private npm package, run from a clone | Node's type stripping does not run TypeScript inside node_modules, so an installed `skillcheck` binary would fail; a clone works with no build step |
