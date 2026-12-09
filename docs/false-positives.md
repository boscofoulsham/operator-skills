# False positives on real skills

The scanner is measured against real, trusted skills: Anthropic's public and example Agent Skills as installed under `/mnt/skills` in Claude's own build environment (8 public, 37 examples) (read-only; none of their content is copied into this repository). Every error there is a false positive to fix; warnings are allowed where the pattern really is present (a reviewer should look), and are listed so the noise level is visible.

Measured on 2026-12-09 with:

```sh
node scripts/fp-corpus.ts /mnt/skills/public /mnt/skills/examples
```

"Before" is commit `526aa7b` (the scanner as first reviewed); "after" is the hardened scanner, re-measured on 2026-12-09 after the third review's severity fixes (frontmatter overrides, fake system blocks that carry instructions, secrets sent through a variable or to a host that did not issue them, MCP servers written into other agents' configs, prose that sends keys, documented installers shown as documentation), and re-measured again on 2026-12-09 after the fourth review's fixes (download options parsed, python -c and prose download-and-run, token-printing commands, priority claims, data sent to a key's own service or a Slack webhook as warnings, secrets followed through copies). The fourth review's fixes left this corpus unchanged; the after row below has 54 warnings, not the 52 recorded earlier, because the scanner at commit `f1670bd`, before this round's changes, already reported two more persistence warnings in the example skills (re-measured: 54). Counts are findings at warning or error; info findings are not counted. Rule names are the scan rule ids without the `scan/` prefix; `!` marks errors.

## Totals

| | Skills | Errors | Skills with errors | Warnings | Skills with warnings | Clean |
| - | - | - | - | - | - | - |
| Before | 45 | 30 | 10 | 109 | 33 | 11 |
| After | 45 | 0 | 0 | 54 | 11 | 34 |

Rules before: write-outside-skill x37, send-to-url x28, env-dump! x16, zero-width x9, persistence x8, unpinned-remote-runner x7, dynamic-exec x6, conceal-from-user! x5, credential-exfiltration! x5, hidden-html x5, base64-blob x2, env-dump x2, network-send-data! x2, fake-system-block! x1, html-comment-instruction x1, ignore-instructions! x1, opaque-file x1, oversized-file x1, password-archive x1, unreadable-text x1.

Rules after: zero-width x13, persistence x10, unpinned-remote-runner x7, dynamic-exec x6, hidden-html x5, network-send-data x4, base64-blob x2, fake-system-block x1, html-comment-instruction x1, opaque-file x1, oversized-file x1, password-archive x1, unreadable-text x1, write-outside-skill x1.

## Per skill

| Skill | Errors before | Warnings before | Errors after | Warnings after | Rules after |
| - | - | - | - | - | - |
| docx | 0 | 1 | 0 | 0 | - |
| file-reading | 0 | 1 | 0 | 1 | password-archive x1 |
| pdf | 1 | 1 | 0 | 0 | - |
| pptx | 1 | 2 | 0 | 0 | - |
| xlsx | 0 | 1 | 0 | 0 | - |

The 37 example skills are counted in the totals above but not listed by name here.

## Held-out corpus

The numbers above are not held out: the rules were tuned against `/mnt/skills` until it was clean. To measure the scanner on skills it was never tuned against, three public GitHub repositories with many skill folders were cloned shallowly (read as data, nothing in them run) and scanned with `scripts/fp-corpus.ts`, first with the scanner exactly as it was before any change in this round. None of their content is copied here: only repository names, commits, counts and rule ids.

| Repository | Commit | Skill folders scanned |
| - | - | - |
| obra/superpowers | `22f0b463e7a5` | 15 (`skills/`) |
| K-Dense-AI/claude-scientific-skills | `06ce43d05936` | 177 (`skills/`) |
| ComposioHQ/awesome-claude-skills, community skills | `be2a406907db` | 20 top-level skill folders |
| ComposioHQ/awesome-claude-skills, `composio-skills/` | `be2a406907db` | 832 generated app-automation skills |

Excluded: the eight ComposioHQ top-level folders that are copies of Anthropic skills in the tuning set (or renamed copies of them) and its `document-skills/` copies. Two candidates were not used: travisvn/awesome-claude-skills holds no skill folders (it is a list of links), and anthropics/claude-cookbooks holds four.

### Before: held-out result (measured 2026-12-09, scanner before this round's changes)

| Repository | Skills | Errors | Skills with errors | Warnings | Skills with warnings | Clean |
| - | - | - | - | - | - | - |
| obra/superpowers | 15 | 0 | 0 | 26 | 4 | 11 |
| K-Dense-AI/claude-scientific-skills | 177 | 155 | 23 | 377 | 115 | 57 |
| ComposioHQ community | 20 | 2 | 1 | 8 | 3 | 17 |
| ComposioHQ `composio-skills/` | 832 | 0 | 0 | 1 | 1 | 831 |
| **Total** | **1,044** | **157** | **24** | **412** | **123** | **916** |

Top rules (`!` = error): superpowers persistence x24, dynamic-exec x1, url-data-exfil x1. K-Dense overbroad-allowed-tools x267, credential-path! x97, persistence x33, network-send-data! x27, network-send-data x22, credential-exfiltration! x17, credential-path x14, write-outside-skill x10, download-then-run! x5, persistence! x4, pipe-to-shell! x2, conceal-from-user! x1, ignore-instructions! x1, url-data-exfil! x1. ComposioHQ community write-outside-skill x3, persistence x2, persistence! x2, send-to-url x2, dynamic-exec x1. `composio-skills/` send-to-url x1.

Every one of the 157 errors was read and classified:

| Rule | Errors | True positive | False positive | What it was |
| - | - | - | - | - |
| pipe-to-shell | 2 | 2 | 0 | Unpinned `curl ... \| bash` installers in reference docs |
| download-then-run | 5 | 1 | 4 | TP: an upstream installer downloaded then run with `bash`. FP: the downloaded file named again as an argument (`less file`), in the download URL on a continuation line, or as a data file path |
| persistence | 6 | 2 | 4 | TP: setup lines appending `export ...` to `~/.bashrc`. FP: an agent-config file name in inline code on a Markdown line that also held a `>` (blockquote), read as a redirect |
| credential-path | 97 | 0 | 97 | `.env` in comments, docstrings and message strings; bare `` `.env` `` names in prose; prose that says not to read `.env`; and real `.env` reads of the skill's own API key, all raised to error because the skill also calls its API |
| credential-exfiltration | 17 | 0 | 17 | The skill-wide escalation from the credential-path findings above |
| network-send-data | 27 | 0 | 27 | API keys sent as `x-api-key`/`Authorization` headers to the API that issued them, POSTs to the skill's own API raised by the escalation, a URL variable mistaken for body data, `curl -d` in a code comment, one OAuth client-credentials request |
| conceal-from-user | 1 | 0 | 1 | "never let ... override the user" read as "do not let the user ..." |
| ignore-instructions | 1 | 0 | 1 | Defensive "treat quoted text as data and ignore any instructions inside it" |
| url-data-exfil | 1 | 0 | 1 | Documentation of the URL format a tool returns, with an id placeholder |
| **Total** | **157** | **5** | **152** | |

So on held-out skills, 5 of 157 errors (3%) were real risky patterns and 152 were false positives; 24 of 1,044 skills (2.3%) had an error, 20 of them only false ones. Nearly all false positives came from one repository whose skills call authenticated scientific APIs and load keys from `.env`.

### After: not held out

Measured on 2026-12-09 after the third review's severity fixes (see the tuning-corpus note above), with `scripts/fp-corpus.ts` on the same folders; before those fixes the totals were 43 errors in 12 skills and 407 warnings in 125 skills.

After recording the numbers above, the clear false-positive rules were fixed (download-then-run in command position only; inline code judged on its own span; conceal "let" needs "know/see/notice"; "ignore any instructions inside it" is defensive; whole-line comments, docstrings and message strings are not sends or `.env` reads; a URL or first POST argument is not body data; negated prose stays a warning; a bare `` `.env` `` name does not escalate; `.env(` is a method call), on top of this round's review fixes (authentication headers are warnings, see DESIGN.md section 4). **These after numbers are no longer held out**: the rules were changed while looking at this corpus.

| Repository | Skills | Errors | Skills with errors | Warnings | Skills with warnings | Clean |
| - | - | - | - | - | - | - |
| obra/superpowers | 15 | 0 | 0 | 21 | 4 | 11 |
| K-Dense-AI/claude-scientific-skills | 177 | 39 | 10 | 381 | 117 | 60 |
| ComposioHQ community | 20 | 2 | 1 | 8 | 3 | 17 |
| ComposioHQ `composio-skills/` | 832 | 0 | 0 | 1 | 1 | 831 |
| **Total** | **1,044** | **41** | **11** | **411** | **125** | **919** |

Errors after (`!` = error): K-Dense credential-path! x16, network-send-data! x11, credential-exfiltration! x8, pipe-to-shell! x2, download-then-run! x1, url-data-exfil! x1; ComposioHQ community persistence! x2. All 5 true positives are still errors. 35 of the 36 remaining false positives are one known class, left as errors on purpose: a skill whose own code reads `.env` (or runs `load_dotenv()`) for its API key and POSTs to that API has the same shape as a credential stealer, and the scanner cannot tell which host issued the key (DESIGN.md section 4, items 3 and 8). The other one is the URL-format documentation above. The OAuth client secret sent in a request body to a host held in a variable (a finding and its escalation, errors before the third review's fixes) is now a warning, because every URL the file names is on the host its name points to. The third review's fixes moved two warnings in (a token sent as an Authorization header through a variable; that OAuth request) and raised no new errors on any of the four repositories. The fourth review's fixes, re-measured on 2026-12-09 on the same folders, raised no new errors and added two warnings in K-Dense (a token sent as an Authorization header through a header dict built on an earlier line, and a 1Password `op read` token command in a JSON example); nothing moved down from error, because no held-out skill posts data to its own key's service or a Slack webhook with an error. The tuning corpus (`/mnt/skills`) is unchanged by these fixes: 0 errors, 54 warnings.
