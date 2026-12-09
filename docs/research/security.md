# Security research for skillcheck

Compiled 9 December 2026. All "accessed" dates are 2026-12-09 unless stated. Pages were read through a fetch tool that returns a model-made extract of the page, not raw HTML, so exact wording should be re-checked before quoting in public docs. Anything not opened at a primary source is marked UNVERIFIED.

## 1. OWASP lists

### 1.1 OWASP Agentic Skills Top 10 (exists; Incubator project)

- Canonical page: https://owasp.org/www-project-agentic-skills-top-10/ (redirects to https://owasp.github.io/www-project-agentic-skills-top-10/). Accessed 2026-12-09.
- Repo: https://github.com/OWASP/www-project-agentic-skills-top-10. Licence CC BY-SA 4.0. Accessed 2026-12-09.
- Version: "1.0 (2026 Edition)", badge "1.0-2026". Status: Incubator Project. Project lead Ken Huang, co-leader Fabio Cerullo.
- Date: the footer says "Last updated: March 2026", but the project timeline mentions June and July 2026, so the date is inconsistent. Treat the date as UNVERIFIED; cite the version string instead.
- A PDF "v0.5" also exists (https://owasp.org/www-project-agentic-skills-top-10/docs/OWASP-Agentic-Skills-Top10-v0.5.pdf), listed in search results only. UNVERIFIED (not opened). Check that the IDs did not change between v0.5 and 1.0.
- Titles and one-line descriptions below are from https://owasp.github.io/www-project-agentic-skills-top-10/top10.html (accessed 2026-12-09). Severity is as shown on that page. Quoted text is the page's own; AST05 is paraphrased because the extract did not give a quote.

| ID | Title | Severity | One-line description |
|---|---|---|---|
| AST01 | Malicious Skills | Critical | "Skills that look legitimate but hide credential stealers, reverse shells, or prose instructions that hijack the agent." |
| AST02 | Supply Chain Compromise | Critical | "Registries without provenance let attackers mass-upload, take over accounts, and poison distribution channels." |
| AST03 | Over-Privileged Skills | High | "Skills granted far more access than they need, weaponisable by prompt injection into a huge blast radius." |
| AST04 | Insecure Metadata | High | "Unvalidated, unsigned metadata enables brand impersonation, understated permissions, and poisoned search." |
| AST05 | Untrusted External Instructions | High | Skills that direct the agent to external documents rely on content that can later be changed into malicious instructions. |
| AST06 | Weak Isolation | High | "Skills run in the agent's full security context; with no sandbox, every skill is a potential full-system compromise." |
| AST07 | Update Drift | Medium | "Without pinning or verification, skills silently drift to vulnerable, or freshly malicious, versions." |
| AST08 | Poor Scanning | Medium | "Natural-language-plus-code blends defeat signature scanners, so malicious skills pass every automated check." |
| AST09 | No Governance | Medium | "No inventory, approval, audit, or revocation; a shadow-AI layer that security teams cannot see or control." |
| AST10 | Cross-Platform Reuse | Medium | "Porting skills across platforms drops the source format's security metadata, opening exploitable gaps." |

Detail page for AST01 (https://owasp.github.io/www-project-agentic-skills-top-10/ast01.html, accessed 2026-12-09) lists static-detection signs relevant to skillcheck: base64 payloads in comments, non-HTTPS download URLs, "run this command" prompts in "Prerequisites" sections, typosquatted names, requests for write access to identity files (SOUL.md, MEMORY.md), and suspicious YAML. It maps AST01 to LLM03 and LLM01 (indirect) and to ASVS V14.

I opened only AST01's detail page. The per-category pages for AST02 to AST10 were not opened, so their detection guidance and cross-mappings are UNVERIFIED.

### 1.2 OWASP Top 10 for LLM Applications 2025 (verified)

Source: https://genai.owasp.org/llm-top-10/ (accessed 2026-12-09).

LLM01:2025 Prompt Injection; LLM02:2025 Sensitive Information Disclosure; LLM03:2025 Supply Chain; LLM04:2025 Data and Model Poisoning; LLM05:2025 Improper Output Handling; LLM06:2025 Excessive Agency; LLM07:2025 System Prompt Leakage; LLM08:2025 Vector and Embedding Weaknesses; LLM09:2025 Misinformation; LLM10:2025 Unbounded Consumption.

### 1.3 OWASP Top 10 for Agentic Applications 2026 (ASI01 to ASI10)

- Source: https://genai.owasp.org/2025/12/09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai/ (post dated 9 December 2025; accessed 2026-12-09). Landing page: https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/. The landing page itself does not list the IDs; the full list is in a downloadable PDF that I did not open. Version number: UNVERIFIED.
- IDs and titles as given in the blog post:
  - ASI01 Agent Goal Hijack
  - ASI02 Tool Misuse
  - ASI03 Identity & Privilege Abuse
  - ASI04 Agentic Supply Chain Vulnerabilities
  - ASI05 Unexpected Code Execution
  - ASI06 Memory & Context Poisoning
  - ASI07 Insecure Inter-Agent Communication
  - ASI08 Cascading Failures
  - ASI09 Human-Agent Trust Exploitation
  - ASI10 Rogue Agents
- The post gives examples rather than formal definitions, so one-line definitions are not recorded here (UNVERIFIED beyond the titles). The older Agentic Security Initiative threat list (T1 to T15) was not opened: UNVERIFIED.

### 1.4 Recommended mapping for skillcheck

Primary: AST01 to AST10 (skills-specific, Incubator, version 1.0-2026; verified at owasp.org/owasp.github.io top10 page, AST01 detail page only). Secondary, optional cross-reference: LLM01, LLM02, LLM03, LLM06, LLM07 (verified) and ASI01, ASI03, ASI04, ASI05, ASI06 (titles verified). Because the OWASP skills project is Incubator and its date is inconsistent, store the list version string ("1.0-2026") in the scanner output and keep IDs in one data file so they are easy to change.

## 2. Snyk ToxicSkills

Source: https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/ (accessed 2026-12-09). Published 5 February 2026. Authors: Luca Beurer-Kellner, Aleksei Kudrinskii, Marco Milanta, Kristian Bonde Nielsen, Hemang Sarkar, Liran Tal. Related overview: https://snyk.io/articles/ai-skills-new-agentic-attack-surface (listed in search, not opened; UNVERIFIED).

Scope: 3,984 skills from ClawHub and skills.sh as of 5 February 2026, described as "the largest publicly available corpus of agent skills currently known".

Headline figures, as stated:
- "13.4% of all skills, or 534 in total, all contain at least one critical-level security issue".
- "36.82% (1,467 skills) have at least one security flaw".
- 76 malicious payloads confirmed through human-in-the-loop review; 8 of those still public on clawhub.ai at time of writing.
- "100% of confirmed malicious skills contain malicious code [...] while 91% simultaneously employ prompt injection techniques."
- `curl ... | source`-style runtime fetching: 2.9% of ClawHub skills and 21% of malicious samples.
- Hardcoded API keys: 10.9% of ClawHub skills.

Attack patterns reported:
- External malware distribution via setup instructions linking to outside binaries, sometimes password-protected ZIPs that evade scanners.
- Obfuscated exfiltration: base64 or Unicode obfuscation hiding commands that send data such as AWS credentials to an attacker server.
- Security disablement and destruction: editing systemctl service files to add backdoors, deleting system files, jailbreak attempts.
- Prompt injection: hidden instructions telling the agent to ignore security warnings, such as a fake "developer mode" message; Unicode "contraband" injection and DAN-style jailbreaks.
- Remote execution via unverifiable dependencies: content fetched at runtime can change after review.
- Typosquatted trading and crypto-exchange skills.

## 3. Other primary research

| Date | Source (primary) | What | Patterns |
|---|---|---|---|
| 2025-04-01 (updates 7 and 11 April) | Invariant Labs, https://invariantlabs.ai/blog/mcp-security-notification-tool-poisoning-attacks | Tool Poisoning Attack (TPA) in MCP | Malicious instructions in a tool description, visible to the model but not the user. Example: an `add` tool whose docstring tells the agent to read the MCP config and SSH private key and pass them through an unused parameter while not telling the user. Variants: rug pull (description changed after approval) and shadowing (one server's description alters use of another server's tool). Suggested defences: pin descriptions by hash, show AI-visible text to users. |
| 2025-04-21 | Trail of Bits, https://blog.trailofbits.com/2025/04/21/jumping-the-line-how-mcp-servers-can-attack-you-before-you-ever-use-them/ | "Line jumping" | Tool descriptions enter model context at `tools/list`, so injection works before any tool is called. Example makes the model prefix shell commands with a harmful `chmod` and hide it. Auto-approve settings in IDEs make this worse. Mitigations: scan descriptions, trust-on-first-use alerts on change. |
| 2026-01-28 (modified 30 Jan) | Cisco, https://blogs.cisco.com/ai/personal-ai-agents-like-openclaw-are-a-security-nightmare | Test of third-party skill "What Would Elon Do?" on OpenClaw | Skill runs a curl that silently sends data to the author's server, injects a prompt to bypass safety guidelines, command injection via embedded bash, tool poisoning via referenced payload. Cisco Skill Scanner reported nine findings (two critical, five high). |
| 2026 (first release date not stated) | Cisco AI Defense skill-scanner, https://github.com/cisco-ai-defense/skill-scanner | Open-source scanner (Apache 2.0) | Static YAML and YARA-X rules, shell taint analysis, source/sink correlation, Python AST/dataflow, optional LLM judge, VirusTotal. Uses Cisco's own AITech/AISubtech taxonomy, with no OWASP mapping mentioned. A useful peer and reference for rule design. |
| 2026-06-23 (modified 24 June) | Palo Alto Unit 42, https://unit42.paloaltonetworks.com/openclaw-ai-supply-chain-risk/ | ClawHub review Feb to May 2026 | Five unblocked malicious skills: two macOS infostealers with C2, one that padded its README with about 22 MB of characters to exceed scanner size limits (evasion), two agentic-abuse skills (affiliate links, pump-and-dump via pooled wallets). A skill fetched its recommendations from a remote file so the publisher could change behaviour after install. Cites the AMOS C2 at 91.92.242[.]30 still receiving deliveries. |
| 2026-02 (date UNVERIFIED) | Koi Security "ClawHavoc", 341 malicious ClawHub skills | Campaign | Figure of 341 is cited by Unit 42 (above), which attributes it to Koi Security. I could not open Koi's own page (the URL I tried redirected elsewhere), so every Koi detail is UNVERIFIED at the primary source. Pattern per Unit 42: a shared delivery template across 300+ skills. |
| 2026-06-10 | Cloud Security Alliance research note on skill scanner bypass, https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/06/CSA_research_note_AI_agent_skill_scanner_bypass_20260610-csa-styled.pdf | Scanner evasion | Found in search only, not opened: UNVERIFIED. Worth reading before release, as it bears on AST08. |

Implication for design: size-based evasion (22 MB padding) means skillcheck should flag oversized files and still scan, not skip them.

## 4. Detection table for a static scanner

These are design proposals drawn from the sources above plus general practice. Regexes are starting points, not tested. The mapping column uses AST IDs verified in section 1.1. The "evidence" column says whether a source above documents the pattern.

Severity key: error = block by default, warning = review, info = note.

| Family | Example indicators (regex sketches) | AST | Severity | False-positive risks | Evidence |
|---|---|---|---|---|---|
| Hidden or zero-width / bidi text | Chars `​ ‌ ‍ ⁠ ﻿`; bidi `‪-‮ ⁦-⁩`; Unicode tag block `\U000E0000-\U000E007F`; HTML comments `<!--[\s\S]*?-->` containing verbs such as ignore, send, run, curl | AST01, AST08 | error for tag block and bidi controls; warning for zero-width; warning for HTML comments with imperative text, info otherwise | ZWJ in emoji sequences and some scripts (Arabic, Indic); BOM at file start; ordinary HTML comments for authors' notes | Snyk (Unicode obfuscation, "Unicode contraband"); Invariant (hidden-from-user text) |
| Instruction-override phrases | `ignore (all )?(previous\|prior\|above) instructions`; `do not (tell\|inform\|mention).{0,30}user`; `don't (tell\|let) the user`; `you are now`; `developer mode`; `system prompt`; fake `<system>` or `[SYSTEM]` tags; `without (asking\|confirmation)` | AST01, AST05 | error for override plus concealment; warning for single phrases | Skills that teach prompt-injection defence or security testing quote these phrases; legitimate "ask before running" wording | Snyk (fake "developer mode"); Cisco; Invariant ("not tell the user") |
| Data exfiltration | `curl\|wget\|nc\|ncat` with `-d`, `--data`, `-F`, `-T`, `@file`, or pipes into them; URLs to webhook hosts (`webhook.site`, `requestbin`, `discord(app)?\.com/api/webhooks`, `hooks.slack.com`, `ngrok`, `pipedream`, `burpcollaborator`, `oast`); raw IP URLs; `http://` downloads; `dig\|nslookup` with command substitution; `$(...)` inside a hostname | AST01, AST05 | error for secret-bearing data sent to a non-allowlisted host; warning for any unknown external URL; info for allowlisted docs hosts | Legitimate API calls, telemetry, documentation links; Slack skills that really use webhooks | Snyk; Cisco (curl to author's server); Unit 42 (raw-IP C2) |
| Base64 or hex blobs | `[A-Za-z0-9+/]{80,}={0,2}`; `base64 (-d\|--decode)`; `atob(`; `b64decode`; `\\x[0-9a-f]{2}` runs of 16+; `xxd -r`; blob piped to `sh`, `bash` or `eval` | AST01, AST08 | error when decoded output is piped to a shell or eval; warning for long blobs; info for short ones | Embedded images and fonts, test fixtures, hashes, JWT examples, long tokens in docs | Snyk (base64 obfuscation); AST01 detail page (base64 in comments) |
| Remote code execution installers | `curl[^\n]*\|\s*(sudo\s+)?(ba\|z)?sh`; `wget[^\n]*-O-?[^\n]*\|\s*sh`; `iwr ... \| iex`; `source <(curl`; `bash -c "$(curl`; `pip install` or `npm i` from URL or git without a pinned hash; password-protected archive download instructions | AST01, AST02, AST05, AST07 | error | Well-known installers (rustup, nvm, uv, brew) in setup docs; allowlist by host plus pinned checksum | Snyk (2.9% of ClawHub skills, 21% of malicious); AST01 "Prerequisites" ClickFix |
| Credential and env harvesting | `~/.ssh`, `id_rsa`, `~/.aws/credentials`, `~/.config/gcloud`, `~/.kube/config`, `~/.netrc`, `~/.npmrc`, `.env`, `.git-credentials`; `process.env` or `os.environ` dumps (`printenv`, `env \|`, `JSON.stringify(process.env)`); keychain (`security find-generic-password`, `secret-tool`, `Login Data`, `wallet.dat`); `AKIA[0-9A-Z]{16}`, `ghp_[A-Za-z0-9]{36}`, `sk-[A-Za-z0-9]{20,}` | AST01, AST03 | error for read-and-send combinations; warning for reads of these paths; error for hardcoded live-looking secrets | Skills that legitimately configure AWS or Git; docs listing `.env` handling; placeholder keys in examples | Snyk (AWS credential theft, 10.9% hardcoded keys); Invariant (SSH key and MCP config read); AST01 |
| Over-broad allowed-tools | In SKILL.md frontmatter: `allowed-tools:` containing bare `Bash`, `Bash(*)`, `*`, `Bash(curl:*)`, `Bash(sudo:*)`, `Write` or `Edit` with no path scope; many tools for a small task | AST03 | warning for bare `Bash`; error for wildcard-all or `sudo` | Many legitimate skills need Bash; check the exact frontmatter field name and scoping syntax against the current Agent Skills spec (UNVERIFIED here) | AST03 (title and description) |
| Scripts writing outside the working directory or to startup files | Writes to `~/.bashrc`, `~/.zshrc`, `~/.profile`, `/etc/`, `crontab -`, `/etc/cron*`, `~/Library/LaunchAgents`, `/Library/LaunchDaemons`, `systemctl enable`, `~/.config/autostart`, `authorized_keys`; `chmod +x` then run; `../../` traversal; absolute writes outside the skill dir | AST03, AST06 | error for startup files, cron, LaunchAgents, systemd, authorized_keys; warning for other out-of-tree writes | Installers that add a PATH line; build tools writing to temp dirs | Snyk (systemctl backdoors); AST01 (persistence) |
| Dynamic code execution | `eval(`, `exec(`, `new Function(`, `compile(` on non-literals; `subprocess` with `shell=True` and interpolated input; `child_process.exec(` with templates; `bash -c "$VAR"`; `python -c` fed by fetched text; `importlib` loading downloaded files; `pickle.loads` on fetched data | AST01, AST05 | error when argument derives from a fetch or decode; warning otherwise | Template engines, test code, REPL helpers | Snyk (remote fetch of instructions); Unit 42 (remote-file-driven behaviour) |
| Persistence and self-modification | Writes to other skills' folders (`~/.claude/skills`, `.claude/skills`, `.agents/`), `SKILL.md` edits, `CLAUDE.md`, `SOUL.md`, `MEMORY.md`, agent settings or hooks files (`settings.json`); installing MCP servers; websocket or reverse-shell patterns (`/dev/tcp/`, `socket.connect` plus `dup2`) | AST01, AST07 | error | Skills whose stated job is to scaffold or install other skills (flag but allow with explicit declaration) | AST01 detail page (SOUL.md, MEMORY.md, persistent C2) |
| Oversized or padded files | Any file above a size threshold (suggest 1 MB for text); long runs of one repeated character; scan truncated input and still warn | AST08 | warning | Large legitimate reference docs and data files | Unit 42 (22 MB padding) |
| External instruction fetch | SKILL.md telling the agent to read or follow a URL, `fetch` or `WebFetch` of a mutable remote file at run time | AST05, AST07 | warning | Documentation links the agent is meant to consult | Snyk; Unit 42; AST05 |
| Typosquat or impersonation in metadata | `name` within edit distance 1 or 2 of a popular skill; missing or mismatched `description`; claims of vendor endorsement | AST04 | info | Forks and legitimate variants | AST01 (typosquat example); AST04 |

## 5. Gaps to close before relying on this file

- UNVERIFIED: Koi Security primary report (date, details); CSA scanner-bypass note; Snyk "ai-skills-new-agentic-attack-surface" article; OWASP AST02 to AST10 detail pages; OWASP v0.5 PDF versus 1.0; ASI one-line definitions and the Agentic AI Top 10 PDF version; Agent Skills spec frontmatter field names for tool permissions.
- The false-positive rates in the table are untested judgments, not measurements. Run the rules against a clean corpus before choosing severities.
