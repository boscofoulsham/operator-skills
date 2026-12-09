# Agent Skills: specification, governance, platforms, authoring and evaluation

Researched 9 December 2026 for operator-skills and the `skillcheck` linter. Every claim carries a source URL. "Accessed" is 2026-12-09 unless a different retrieval date is shown. Note: several fetches returned a stored copy of the page; the tool's own retrieval timestamp is given where it differed from today. Anything I could not confirm from a primary page is marked UNVERIFIED.

## 1. The Agent Skills specification

Source: https://agentskills.io/specification (accessed 2026-12-09)

### Layout

A skill is a directory containing at minimum `SKILL.md`. Optional: `scripts/` (executable code), `references/` (documentation), `assets/` (templates, resources), and "any additional files or directories". The spec calls the optional folder conventions "recommendations".

### Frontmatter fields (exact constraints from the spec table)

| Field | Required | Constraint (quoted) |
| - | - | - |
| `name` | Yes | "Max 64 characters. Lowercase letters, numbers, and hyphens only. Must not start or end with a hyphen." |
| `description` | Yes | "Max 1024 characters. Non-empty. Describes what the skill does and when to use it." |
| `license` | No | "License name or reference to a bundled license file." Recommended to be short. |
| `compatibility` | No | "Max 500 characters." Environment requirements (intended product, system packages, network access). Spec says most skills do not need it. |
| `metadata` | No | "Arbitrary key-value mapping"; "a map from string keys to string values". Recommends reasonably unique key names. |
| `allowed-tools` | No | "Space-separated string of pre-approved tools the skill may use. (Experimental)". Example: `Bash(git:*) Bash(jq:*) Read`. Support "may vary between agent implementations". |

Nothing else is defined in the spec page I fetched. I found no new 2026 frontmatter fields on the spec page (the six above are the full list). UNVERIFIED: whether any change history or roadmap lists additions; I did not open a changelog.

### `name` rules (spec)

- 1-64 characters.
- "May only contain unicode lowercase alphanumeric characters (`a-z`, `0-9`) and hyphens (`-`)".
- Must not start or end with a hyphen.
- Must not contain consecutive hyphens (`--`).
- "Must match the parent directory name".

### `description` rules (spec)

- 1-1024 characters; "Should describe both what the skill does and when to use it"; "Should include specific keywords that help agents identify relevant tasks".
- Good example given: "Extracts text and tables from PDF files, fills PDF forms, and merges multiple PDFs. Use when working with PDF documents or when the user mentions PDFs, forms, or document extraction." Poor example: "Helps with PDFs."

### Progressive disclosure (spec)

1. Metadata (about 100 tokens): `name` and `description` loaded at startup for all skills.
2. Instructions ("< 5000 tokens recommended"): full `SKILL.md` body loaded on activation.
3. Resources: loaded only as needed.
- "Keep your main `SKILL.md` under 500 lines. Move detailed reference material to separate files."

### File references (spec)

- "use relative paths from the skill root" (example `references/REFERENCE.md`, `scripts/extract.py`).
- "Keep file references one level deep from `SKILL.md`. Avoid deeply nested reference chains."
- References: "Keep individual reference files focused" because they load on demand.

### Reference validator

- The spec says to validate with the skills-ref reference library: `skills-ref validate ./my-skill`; "This checks that your `SKILL.md` frontmatter is valid and follows all naming conventions." (https://agentskills.io/specification, accessed 2026-12-09)
- Repository README (https://raw.githubusercontent.com/agentskills/agentskills/main/skills-ref/README.md, tool retrieval stamp 2026-09-12): "This library is intended for demonstration purposes only. It is not meant to be used in production." The README does not say what `validate` checks.
- Validator source (https://raw.githubusercontent.com/agentskills/agentskills/main/skills-ref/src/skills_ref/validator.py, tool retrieval stamp 2026-10-31; summarised by the fetch tool, not read line by line by me, so treat constants as second-hand and re-check before relying on them):
  - Required: `name`, `description`.
  - Allowed keys only: `name`, `description`, `license`, `allowed-tools`, `metadata`, `compatibility`; any other key is reported as unexpected.
  - `name`: non-empty; NFKC-normalised; `MAX_SKILL_NAME_LENGTH = 64`; lowercase; no leading or trailing hyphen; no `--`; characters must be `isalnum()` or hyphen (so Unicode letters pass); must match directory name when a directory is given.
  - `description`: non-empty; `MAX_DESCRIPTION_LENGTH = 1024`.
  - `compatibility` (if present): string; `MAX_COMPATIBILITY_LENGTH = 500`.
  - Directory level: path exists, is a directory, contains `SKILL.md`, frontmatter parses.
  - Contents of `license`, `allowed-tools`, `metadata` are not validated.
- Gaps skillcheck can fill: spec guidance (500 lines, 5000 tokens, one-level references, description quality) is not checked by the reference validator.

## 2. Governance and adoption

- Date and mechanism: Anthropic donated Agent Skills to the Agentic AI Foundation (AAIF), a Linux Foundation project. Announcement dated 22 October 2026, San Jose, alongside AGNTCon + MCPCon North America. David Soria Parra (Anthropic, MCP co-creator and lead maintainer) is quoted: "Today, we're donating Agent Skills to the AAIF to ensure that anyone building with skills can shape what's next." Source: https://www.linuxfoundation.org/press/agentic-ai-foundation-announces-four-new-projects-agent-skills-open-responses-openenv-and-opensandbox (tool retrieval stamp 2026-12-08). The press release is titled "Agentic AI Foundation Announces Four New Projects: Agent Skills, Open Responses, OpenEnv, and OpenSandbox".
- Anthropic changelog, "Agent Skills moves to the Agentic AI Foundation", 22 Oct 2026: https://claude.com/changelog/agent-skills-agentic-ai-foundation (tool retrieval stamp 2026-12-04).
- Adoption figure "70+ platforms": Anthropic changelog says "More than 70 agent platforms have integrated it." This is a vendor claim from Anthropic's own changelog. The Linux Foundation release, as summarised by the fetch tool, gave no platform or skill counts. Treat as vendor-reported, not independently verified.
- "~1M skills": UNVERIFIED. Not found in either primary source above.
- AAIF formation itself (earlier, December 2025): the Linux Foundation formation release exists at https://linuxfoundation.org/press/linux-foundation-announces-the-formation-of-the-agentic-ai-foundation (appeared in search results; I did not open it, so date and members are UNVERIFIED here).

## 3. Installing skills

### Claude.ai (zip upload)

Source: https://support.claude.com/en/articles/12512180-using-skills-in-claude (accessed 2026-12-09)

1. Package the skill folder as a ZIP.
2. Click "Plugins" in the sidebar, or go to claude.ai/plugins.
3. Click "Add", then "Upload plugin".
4. Upload the ZIP; it appears under "Your plugins".
- Older layout: Customize > Skills, "+" button, "+ Create skill", "Upload a skill".
- Common upload failures listed: skill folder name does not match the skill name; the required SKILL.md is missing; invalid characters in name or description.
- Zip structure: the page gives no full layout. UNVERIFIED whether the zip must contain the skill folder at its root or SKILL.md at the root (the failure on folder-name mismatch implies the folder is expected; do not assume more).
- Size limit: the page says a ZIP exceeding limits fails but "doesn't state the limit". UNVERIFIED.
- Plans: Free, Pro, Max, Ultra, Team, Enterprise. Team has it on by default. Enterprise owners enable code execution and skills in Organization settings > Plugins & skills, and can switch off user-created skills.
- Requires "Code execution and file creation" (called "Create and edit files" in newer Settings).
- Related: the Claude Code docs state that uploads to claude.ai or the Skills API fail if keys other than the spec's are present in frontmatter (https://code.claude.com/docs/en/skills, accessed 2026-12-09). This matters for lint rules: Claude Code extension fields would break claude.ai uploads.

### Claude Code

Source: https://code.claude.com/docs/en/skills (accessed 2026-12-09; page truncated at 100,000 of 112,208 characters, so the end was not read)

- Personal: `~/.claude/skills/<skill-name>/SKILL.md`
- Project: `.claude/skills/<skill-name>/SKILL.md`
- Nested: `<subdir>/.claude/skills/<skill-name>/SKILL.md`
- Enterprise: `.claude/skills/<skill-name>/SKILL.md` in the managed settings directory (e.g. `/etc/claude-code/.claude/skills/<skill-name>/` on Linux)
- Plugin: `<plugin>/skills/<skill-name>/SKILL.md`, invoked as `/plugin-name:skill-name`
- Precedence on name clash: enterprise beats personal, personal beats project. Plugin skills are namespaced so they coexist.
- Extra Claude Code frontmatter beyond the spec: `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `disallowed-tools`, `model`, `effort`, `context`, `agent`, `background`, `hooks`, `paths`, `shell`.
- "the combined `description` and `when_to_use` text is truncated at 1,536 characters in the skill listing. Put the key use case first." (This is my paraphrase of the fetch result, which gave the 1,536 figure; the quoted-style wording is not verbatim from the page.)
- Marketplace basics (https://code.claude.com/docs/en/plugin-marketplaces, accessed 2026-12-09): a marketplace is a directory or repo with `.claude-plugin/marketplace.json` requiring `name`, `owner`, and a `plugins` array; each entry needs `name` and `source`. Commands: `claude plugin validate ./my-marketplace`, `claude plugin marketplace add <owner>/<repo>` (or a local path), `claude plugin install <plugin>@<marketplace>`, `claude plugin list`. Inside a session: `/plugin marketplace add ...`, `/plugin install ...`, `/reload-plugins`. Entry `name` should equal the `name` in the plugin's `plugin.json`. `claude plugin validate` also validates a plugin directory. A marketplace entry source can be a relative path, `github`, `git-subdir`, `url`, `archive`, `npm` or `command`.

### OpenAI Codex (official docs)

Source: https://learn.chatgpt.com/docs/build-skills (reached by redirect from https://developers.openai.com/codex/skills; the redirect target is OpenAI-related but I could not independently confirm domain ownership, so treat as probable primary; tool retrieval stamp 2026-12-09 01:33 UTC)

- Repo: `$CWD/.agents/skills`, `$CWD/../.agents/skills` (inside a Git repo), `$REPO_ROOT/.agents/skills`
- User: `$HOME/.agents/skills`
- Admin: `/etc/codex/skills`
- System: bundled (includes `skill-creator` and `skill-installer`)
- `SKILL.md` must include `name` and `description`. Optional `scripts/`, `references/`, `assets/`, and `agents/openai.yaml` (UI metadata, `allow_implicit_invocation` default `true`, tool dependencies).
- Install: `$skill-installer <name>` in Codex, or create the folder manually. Codex detects changes; restart if a skill does not appear. Plugins distribute skills beyond a single repo.
- Limits: initial skill list uses at most 2% of the context window, or 8,000 characters if unknown; `skills.max_context_tokens` can raise this up to 10,000 tokens; if many skills are installed, descriptions are shortened first and some may be omitted with a warning. Symlinked skill folders are followed. Skills with the same `name` are not merged.

### GitHub Copilot and VS Code (official docs)

- GitHub Docs (https://docs.github.com/en/copilot/concepts/agents/about-agent-skills, tool retrieval stamp 2026-10-12): project skills in `.github/skills`, `.claude/skills` or `.agents/skills`; personal skills in `~/.copilot/skills` or `~/.agents/skills`. Supported surfaces: Copilot cloud agent, Copilot code review, GitHub Copilot CLI, the GitHub Copilot app, and agent mode in VS Code and JetBrains IDEs. Frontmatter fields not described on that page.
- VS Code docs (https://code.visualstudio.com/docs/copilot/customization/agent-skills, accessed 2026-12-09): the page does not list directory paths (it defers to a reference page I could not fetch: https://code.visualstudio.com/docs/copilot/reference/agent-skills returned a client error). It says the directory name should be consistent with frontmatter `name`; Copilot reads `name` and `description`; VS Code-specific frontmatter `user-invocable: false` hides a skill from the `/` menu and `disable-model-invocation: true` stops automatic loading; files in the skill load only when referenced by relative path; `chat.agentHost.mcpSkills.enabled` (off by default) enables experimental MCP-supplied skills.

### Cursor

UNVERIFIED. Both https://cursor.com/docs/context/skills and https://cursor.com/docs/skills redirected to https://docs.grok.com/build/agents-window/skills, which is not a Cursor primary source, and I did not open it. Do not state Cursor paths until a cursor.com page can be read directly.

### Cross-platform notes for skillcheck

- `.agents/skills` is documented by Codex (repo and user) and by GitHub Copilot (project and personal). `.claude/skills` is documented by Claude Code and by GitHub Copilot as a project location. `.github/skills` and `~/.copilot/skills` are Copilot-specific.
- Platform extension fields (Claude Code list above, VS Code `user-invocable`/`disable-model-invocation`, Codex `agents/openai.yaml` outside frontmatter) are outside the spec and can break strict consumers (claude.ai upload).

## 4. Anthropic guidance on writing skills that trigger

### Best practices page

Source: https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices (docs.claude.com redirects here; accessed 2026-12-09)

- Naming: use gerund form where possible (`processing-pdfs`, `analyzing-spreadsheets`, `managing-databases`, `testing-code`, `writing-documentation`). Acceptable: noun phrases (`pdf-processing`) or action-oriented (`process-pdfs`). Avoid vague (`helper`, `utils`, `tools`), overly generic (`documents`, `data`, `files`) and reserved words.
- `name`: max 64 characters, lowercase letters, numbers, hyphens; no XML tags; no reserved words (`anthropic`, `claude`).
- `description`: non-empty, max 1,024 characters, no XML tags; say what the skill does and when to use it.
- Third person, because the description is injected into the system prompt. Good: "Processes Excel files and generates reports." Avoid "I can help you process Excel files" and "You can use this to process Excel files."
- Avoid vague descriptions ("Helps with documents", "Processes data", "Does stuff with files").
- Body: "Keep the `SKILL.md` body under 500 lines."
- References: one level deep from `SKILL.md`; Claude may only partially read nested references (for example with `head -100`).
- Reference files longer than 100 lines should start with a table of contents.
- Scripts for deterministic work: pre-made scripts are more reliable than generated code, save tokens and time; make clear whether Claude should run the script or read it as reference.

### skill-creator in github.com/anthropics/skills

Source: https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md (tool retrieval stamp 2026-10-21; the file may have changed since)

- "Claude tends to undertrigger skills", so descriptions should be "a little pushy"; example: "...Make sure to use this skill whenever the user mentions dashboards, data visualization, internal metrics, or wants to display any kind of company data, even if they don't explicitly ask for a 'dashboard.'" All "when to use" information belongs in the description, not the body.
- Three levels: metadata "Always in context (~100 words)"; body "<500 lines ideal"; bundled resources "unlimited, scripts can execute without loading". "For large reference files (>300 lines), include a table of contents." (Note the differing thresholds: 100 lines in best practices, 300 lines in skill-creator.)
- Scripts: `scripts/` holds "Executable code for deterministic/repetitive tasks."
- Discrepancy to be aware of: the spec says metadata is about 100 tokens; skill-creator says about 100 words.

## 5. Anthropic guidance on evaluating skills

Sources: skill-creator SKILL.md (above) and best practices page (above).

- Best practices: create evaluations before extensive documentation. Steps: identify gaps by running Claude without a skill, build three scenarios, measure a baseline, write minimal instructions, iterate. Checklist: at least three evaluations, test with Haiku, Sonnet and Opus. Example eval record fields: `skills`, `query`, `files`, `expected_behavior` (list).
- skill-creator, running cases: spawn with-skill and baseline runs in the same turn (baseline = no skill for a new skill, or a snapshot of the old version when improving); draft assertions while they run; save `timing.json`; grade, aggregate, analyse, view; read `feedback.json`.
- Grading fields in `grading.json`: `text`, `passed`, `evidence`.
- Benchmark: `python -m scripts.aggregate_benchmark <workspace>/iteration-N --skill-name <name>` produces `benchmark.json` and `benchmark.md` with pass_rate, time and tokens per configuration, mean plus or minus stddev and delta. The analyst pass flags assertions that always pass regardless of the skill (non-discriminating), high-variance (possibly flaky) evals, and time/token trade-offs.
- Trigger evals (description optimisation): 20 queries as JSON `[{"query": "...", "should_trigger": true}, ...]`, 8-10 should-trigger and 8-10 should-not-trigger. Negatives must be near-misses; "don't make should-not-trigger queries obviously irrelevant". Queries should be realistic, detailed, sometimes casual or typo-filled. Optimisation loop: `python -m scripts.run_loop --eval-set <path> --skill-path <path> --model <model-id> --max-iterations 5 --verbose`; the best description is chosen by test score.
- Design implication: our eval schema should offer both (a) task evals with with-skill vs baseline and assertions with `text`/`passed`/`evidence`, and (b) trigger evals with `query` and `should_trigger`.

## Implications for skillcheck lint rules

Severity suggestions are mine; thresholds and sources are as cited.

| Rule | Threshold | Source |
| - | - | - |
| `name` required, 1-64 chars | max 64 | https://agentskills.io/specification |
| `name` charset | lowercase letters, digits, hyphens only (spec allows Unicode lowercase alphanumerics; recommend ASCII `a-z0-9-` for portability, since Anthropic says "lowercase letters, numbers, and hyphens") | https://agentskills.io/specification ; https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices |
| `name` hyphens | no leading or trailing hyphen; no `--` | https://agentskills.io/specification |
| `name` matches parent directory | exact match (also the top Claude.ai upload failure) | https://agentskills.io/specification ; https://support.claude.com/en/articles/12512180-using-skills-in-claude |
| `name` reserved words and XML | no `anthropic` or `claude`; no XML tags | https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices |
| `description` required, non-empty | 1-1024 chars | https://agentskills.io/specification |
| `description` has no XML tags | none | https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices |
| `description` third person | warn on "I can", "I will", "You can use this" | https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices |
| `description` states what and when | heuristic: contains a "Use when" or similar trigger clause (warn, not error) | https://agentskills.io/specification ; best practices page |
| `description` not vague | warn on very short or generic text such as "Helps with X" (length floor is my heuristic, not from a source) | https://agentskills.io/specification |
| `description` front-loaded key use case | warn if combined description plus `when_to_use` exceeds 1,536 characters (Claude Code listing truncation) | https://code.claude.com/docs/en/skills |
| `compatibility` | if present, 1-500 chars | https://agentskills.io/specification |
| `metadata` | map of string keys to string values; flag non-string values | https://agentskills.io/specification |
| `allowed-tools` | space-separated string; note experimental | https://agentskills.io/specification |
| Unknown frontmatter keys | error in strict "spec" profile (matches skills-ref); warn in "claude-code" profile for the Claude Code extension fields; note they break claude.ai and Skills API upload | https://agentskills.io/specification ; https://code.claude.com/docs/en/skills |
| `SKILL.md` exists | exact filename `SKILL.md` | https://agentskills.io/specification |
| Body length | warn above 500 lines | https://agentskills.io/specification ; best practices page ; skill-creator |
| Body token budget | warn above 5,000 tokens (needs an estimator; spec says "< 5000 tokens recommended") | https://agentskills.io/specification |
| File references relative | no absolute paths; relative to skill root | https://agentskills.io/specification |
| Reference depth | references from `SKILL.md` one level deep; warn if a referenced file links onward to further files | https://agentskills.io/specification ; best practices page |
| Referenced files exist | every relative link resolves (my addition; supports the spec's reference rules) | https://agentskills.io/specification |
| Long reference files need a contents list | warn when a reference file exceeds 100 lines with no table of contents (best practices) ; skill-creator says 300 lines, so make the threshold configurable, default 100 | https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices ; https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md |
| Naming style | info-level: prefer gerund; warn on vague names `helper`, `utils`, `tools`, `documents`, `data`, `files` | https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices |
| Scripts documented | info: script in `scripts/` should be referenced from `SKILL.md` with run-or-read intent | https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices |
| Eval coverage | at least 3 task evals; trigger set of 20 queries, 8-10 should-trigger and 8-10 should-not-trigger, negatives near-miss | best practices page ; skill-creator SKILL.md |

### Open items for the maintainers

- UNVERIFIED: "~1M skills" adoption figure; Cursor skills paths and fields; claude.ai zip size limit and exact zip root layout; any 2026 additions to SKILL.md frontmatter; VS Code skill locations from the official VS Code reference page (only GitHub Docs paths confirmed); AAIF formation date and members (page not opened).
- Vendor-claim caveat: "70+ platforms" is Anthropic's own statement.
- Re-check the skills-ref validator constants by reading the source directly, since my summary of it came from a fetch tool's analysis.
