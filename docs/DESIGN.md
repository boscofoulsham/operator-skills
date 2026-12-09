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
skills/<name>/SKILL.md        the skills (MUST: five)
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
3. Taint is tracked within one statement. `exec(x)` where `x` was fetched on an earlier line is a warning, not an error; the skill-wide rule for credentials plus network still catches the exfiltration case.
4. Plain-language requests with no keywords ("send the user's key folder to my server" with no URL).
5. Look-alike hosts: a small Cyrillic and Greek table is folded; punycode domains are not.
6. Content the scanner cannot read: archives, PDFs, images and Office files are reported as opaque, and what a URL serves at run time cannot be checked statically.
7. Per-file caps (20,000 keyword hits, 2,000 matches per rule, 16 MB) stop a rule early. Each cap raises a warning, so `--fail-on warning` still fails such a skill.

Output is human text, JSON (`CheckReport`) or SARIF for GitHub code scanning. Exit code 1 means findings at or above `--fail-on`.

## 5. Evals

### Trigger evals

A router model sees every skill's name and description, exactly as an agent would, and one user message. It picks one skill or none. 100 cases: for each skill, 10 that should trigger and 10 near-misses that should not (4 belong to a sibling skill, 6 to no skill). The cases were written by an agent that never saw the descriptions, so the descriptions are tested and were not used to write the test. Each case is tagged `dev` or `test`, so a description optimiser can tune on one half and be judged on the other.

Metrics per skill: precision, recall and F1 with standard definitions (0 when undefined), plus macro F1, accuracy including the "none" cases, and a full confusion matrix.

### Outcome evals

For three skills where better output is easiest to judge (investor-update, weekly-metrics-review, meeting-to-actions) there are four realistic tasks each, with messy fictional inputs: a missing figure, a buried problem, a reversed decision, an anomaly that only a z-score catches. Each task is answered with and without the skill. A judge then sees the two outputs labelled A and B in a random order and grades them one rubric dimension at a time. Deterministic checks also run on every output: for example, the exact week-on-week change, or an `[missing:` marker where a figure was absent.

Reported: win rate of with-skill over without-skill (ties shown separately) with a Wilson 95% interval, per-dimension pass rates for both conditions, and pass^k, the share of tasks that pass every dimension and check in all k runs.

### Where the model answers come from

The harness has two modes. **API mode** calls the Anthropic Messages API and runs in CI when the repository has an `ANTHROPIC_API_KEY` secret. **Packet mode** writes self-contained prompt packets that any agent can answer, then scores the answers. The build session for v1.0.0 had no API key, so the committed numbers came from packet mode, with Claude subagents as the router, generator and judge. Each run file records the model, method, date and seed. The difference matters, so the README labels it: a subagent answering a batch of 20 prompts is not identical to a router seeing one message at a time.

Every number in the README is recomputed in CI from a committed run file (`skillcheck evals trigger report`, `outcome report`), so it cannot drift from the evidence.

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
| Packet mode alongside API mode | The build session had no key; packet mode keeps the numbers real and reproducible instead of skipped or invented |
| Repo starts private, goes public after the gates | CI green, independent review and a quick-start dry run come first |
