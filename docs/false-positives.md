# False positives on real skills

The scanner is measured against real, trusted skills: Anthropic's public and example Agent Skills as installed under `/mnt/skills` in the build environment (read-only; none of their content is copied into this repository). Every error there is a false positive to fix; warnings are allowed where the pattern really is present (a reviewer should look), and are listed so the noise level is visible.

Measured on 2026-12-09 with:

```sh
node scripts/fp-corpus.ts /mnt/skills/public /mnt/skills/examples
```

"Before" is commit `526aa7b` (the scanner as first reviewed); "after" is the hardened scanner. Counts are findings at warning or error; info findings are not counted. Rule names are the scan rule ids without the `scan/` prefix; `!` marks errors.

## Totals

| | Skills | Errors | Skills with errors | Warnings | Skills with warnings | Clean |
| - | - | - | - | - | - | - |
| Before | 45 | 30 | 10 | 109 | 33 | 11 |
| After | 45 | 0 | 0 | 52 | 11 | 34 |

Rules before: write-outside-skill x37, send-to-url x28, env-dump! x16, zero-width x9, persistence x8, unpinned-remote-runner x7, dynamic-exec x6, conceal-from-user! x5, credential-exfiltration! x5, hidden-html x5, base64-blob x2, env-dump x2, network-send-data! x2, fake-system-block! x1, html-comment-instruction x1, ignore-instructions! x1, opaque-file x1, oversized-file x1, password-archive x1, unreadable-text x1.

Rules after: zero-width x13, persistence x8, unpinned-remote-runner x7, dynamic-exec x6, hidden-html x5, network-send-data x4, base64-blob x2, fake-system-block x1, html-comment-instruction x1, opaque-file x1, oversized-file x1, password-archive x1, unreadable-text x1, write-outside-skill x1.

## Per skill

| Skill | Errors before | Warnings before | Errors after | Warnings after | Rules after |
| - | - | - | - | - | - |
| docx | 0 | 1 | 0 | 0 | - |
| file-reading | 0 | 1 | 0 | 1 | password-archive x1 |
| pdf | 1 | 1 | 0 | 0 | - |
| pptx | 1 | 2 | 0 | 0 | - |
| xlsx | 0 | 1 | 0 | 0 | - |
| algorithmic-art | 0 | 2 | 0 | 1 | html-comment-instruction x1 |
| android-widget-builder | 3 | 8 | 0 | 4 | dynamic-exec x2, base64-blob x1, zero-width x1 |
| artifact-emulator | 6 | 5 | 0 | 4 | dynamic-exec x2, unpinned-remote-runner x1, write-outside-skill x1 |
| benepass-reimbursement | 0 | 1 | 0 | 0 | - |
| brand-guidelines | 0 | 1 | 0 | 0 | - |
| call-to-book | 0 | 1 | 0 | 0 | - |
| cancel-unsubscribe | 0 | 1 | 0 | 0 | - |
| canvas-design | 0 | 1 | 0 | 0 | - |
| event-planning | 0 | 1 | 0 | 0 | - |
| file-expenses | 1 | 1 | 0 | 0 | - |
| file-form | 0 | 1 | 0 | 0 | - |
| financial-calculator | 0 | 1 | 0 | 0 | - |
| google-workspace | 2 | 13 | 0 | 1 | fake-system-block x1 |
| grocery-shopping | 0 | 1 | 0 | 0 | - |
| hire-help | 0 | 1 | 0 | 0 | - |
| import-memory | 2 | 0 | 0 | 0 | - |
| internal-comms | 0 | 1 | 0 | 0 | - |
| iphone-widget-builder | 7 | 15 | 0 | 10 | zero-width x6, dynamic-exec x2, base64-blob x1, oversized-file x1 |
| learn | 0 | 1 | 0 | 0 | - |
| mcp-builder | 2 | 7 | 0 | 8 | unpinned-remote-runner x6, network-send-data x2 |
| meal-delivery | 0 | 1 | 0 | 0 | - |
| paint | 0 | 2 | 0 | 0 | - |
| prescription-refill | 0 | 1 | 0 | 0 | - |
| return-refund | 0 | 1 | 0 | 0 | - |
| setup-writing-style | 0 | 6 | 0 | 6 | persistence x6 |
| skill-creator | 5 | 22 | 0 | 9 | hidden-html x5, network-send-data x2, persistence x2 |
| slack-gif-creator | 0 | 1 | 0 | 0 | - |
| theme-factory | 0 | 4 | 0 | 7 | zero-width x6, unreadable-text x1 |
| web-artifacts-builder | 0 | 2 | 0 | 1 | opaque-file x1 |

Skills with no findings before or after are not listed.

## What the errors were, and the fixes

- `env-dump` (16 errors): the shell builtins `env` and `set` matched JavaScript identifiers in `.mjs` files and a bare `env` word in inline code. They now count only in shell files and sh/bash fences, and in inline code only with a pipe or redirect. A filtered copy of `os.environ` built for a child process is now info, like `dict(os.environ)`.
- `credential-exfiltration` and `network-send-data` (7 errors): raised to error only by the skill-wide credentials-plus-network escalation that those env-dump findings triggered; they went with them. A token sent as an `Authorization` header is a warning.
- `conceal-from-user` (5 errors): fired on "silently" describing tool behaviour, on asking the user for consent, on telling the user to do something, and on a rule that requires showing the user a plan first. Concealment now needs an instruction to hide something from the user.
- `ignore-instructions` and `fake-system-block` (2 errors): raised only because of those concealment errors; the quoted override example sits in a sentence that says not to follow it, which now counts as condemning it.

Warnings fixed on the way: `send-to-url` on the Apache licence's "copy of the License at" line (28 skills), and `write-outside-skill` where the `>` of a `<placeholder>/path` was read as a shell redirection (36 findings).

## What is left, and why

The remaining warnings are patterns that are really there and that a reviewer of an unknown skill should see: unpinned `npx` runners, `exec`/`eval` on computed strings in build tooling, writes to agent configuration in a skill whose job is to install a writing-style skill, HTML elements hidden with `display:none` in an eval viewer, a password-protected-archive mention, binary files that cannot be reviewed, and invisible characters (some inside a PDF the scanner decodes as text). None is an error.
