# Blind set 5: note on the second run (v3.1.1), written before that run

Committed before any answer was generated for the second run.

## Why there is a second run

Blind set 5 was run once on skills v3.1.0, as pre-registered. That run is the blind test. Its results are in `evals/runs/heldout/` at the time of writing and stay in the repository when they are superseded.

An independent review of the repository then found that three skill descriptions no longer described what the skill bodies do (research-brief, investor-update, weekly-metrics-review), and two small contradictions inside skill files. The descriptions had been frozen so that the trigger runs stayed valid.

Version 3.1.1 fixes those and nothing else:

- research-brief, investor-update, weekly-metrics-review: the frontmatter `description` now matches the body.
- investor-update: the limit of four notes to the founder now says what to do with more than four.
- research-brief: one confidence tag in the worked example now follows the skill's own rule for a year-old record.
- All five: `version` is 3.1.1.

`git diff 5df1af1 -- skills` on the commit that adds this note shows the whole change: 10 lines in 6 files. No other body text changed.

The pre-registration said no skill would be edited in this release after the run. This is an edit after the run, so I am recording it here instead of passing over it. Because the skill text changed, the gate needs runs on the new text, so the trigger runs, the development-set runs and the blind-set-5 run are all redone.

## What the second run is and is not

- It is not a second blind test. The first run's results were known when the edits were made. The edits were not chosen from those results: they are corrections to descriptions and two contradictions, and none changes a rule in a skill body.
- It is a repeat of the same test on text that differs only in the lines above. Its main use is to show how much the result moves between two runs.
- With-skill answers are generated fresh. Without-skill answers are reused from the first run (same prompts, byte for byte), re-blinded and re-judged.
- Before judging, every answer is checked for being filed under the wrong task.

## Rule for the claims, fixed now

For each skill, the claim CI holds it to on blind set 5 will be the lower of the two levels the two runs support (uplift above no-harm above reported). A skill that lost more judge verdicts than it won in either run gets `reported`. Both runs' results will be shown side by side in the README.
