# False positives on real skills

The scanner is measured against real, trusted skills: Anthropic's public and example Agent Skills as installed under `/mnt/skills` in Claude's own build environment (8 public, 37 examples) (read-only; none of their content is copied into this repository). Every error there is a false positive to fix; warnings are allowed where the pattern really is present (a reviewer should look), and are listed so the noise level is visible.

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

The 37 example skills are counted in the totals above but not listed by name here.
