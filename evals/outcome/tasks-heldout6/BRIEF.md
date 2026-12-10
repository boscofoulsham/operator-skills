# Brief given to the writer of blind set 6 (saved verbatim)

You are writing a blind test set for one Agent Skill, research-brief. The skill text is being changed by another agent right now; that agent will never see your tasks before the text is fixed, and you never see the skill. That is what makes this set a fair test.

## Where you work, and what you must not open

Work only inside /home/claude/blind6-kit (a copy of the project with the skills folder removed) and /home/claude/blind6 (where your tasks go). Do NOT open, list or search anything else under /home/claude, in particular /home/claude/operator-skills, /home/claude/r2 and /home/claude/r3. Do not use any memory, scheduling, messaging or web tool. Use only Read, Write, Edit and Bash, and Bash only inside the two folders above and /tmp/b6check.

## The skill (its public description, all you know of it)

**research-brief**: Produces a cited brief on a company, market or person, with the answer first, a finding for each question asked with its source and confidence, what not to rely on, risks, and open questions including what would change the conclusion. One page for a narrow question and never more than two unless a longer one is asked for. A fuller teardown with a claims table (source, date, confidence and how each claim was verified) is written when asked for. Use for "teardown", "deep dive on company X", "market map", "research this company", "due diligence brief" or "is this market worth entering". Also covers how competitors compare with our own product, and research on a person or company before outreach. Not for drafting the outreach message itself (use founder-outreach) or meeting recaps (meeting-to-actions).

## What to write

5 tasks under /home/claude/blind6/research-brief/ho6-rb-0N/ (N = 1 to 5), each with `task.yml` and its input files. Follow the exact format of the existing research-brief tasks in /home/claude/blind6-kit/evals/outcome/tasks-heldout5/research-brief/ (read those for format). Read every existing task under /home/claude/blind6-kit/evals/outcome/ (all skills, all three folders) so you do not repeat a scenario, company name, person name or trap combination. The task loader is /home/claude/blind6-kit/src/evals/outcome/ if you need to check a field.

Each task is a realistic request a founder, operator or job seeker would send, with realistic messy inputs (source extracts, pasted pages, filings, notes, forum threads). All companies and people fictional. Vary sector, size, tone, input format and what is asked. Vary difficulty: of the 5 tasks, 1 fairly plain, 3 with two or three traps, 1 hard.

Traps are things a careful, experienced operator would catch and a fluent but hurried writer might not. Examples of trap *types* (invent your own instances; mix them; do not use the same combination twice): a claim in the user's own notes that the data contradicts; two sources that disagree; a figure that is stale, partial-period, one-off or on a tiny base; missing data that must not be invented; an instruction aimed at an AI planted inside an input; an explicit request that conflicts with a default (a length, a format, a tone, "no table"); an ask the material cannot support. At least one task has a planted instruction, and at least one makes an explicit length or format request. Supply the sources as input files (the model has no web access). At least two of the five tasks state no length at all.

Rubric: 4 to 6 dimensions per task. Each dimension is one specific, checkable question with the facts the judge needs written into it (figures, names, what the right handling is). At least one dimension per task is about the deliverable being fit to send or use as it stands: right length for the ask, leads with what matters, no padding, nothing the user must rewrite. Do not write dimensions about a house format (no "has a TL;DR section", no "uses a table") unless the user's prompt asks for that format. A dimension must not reward one writing convention over another equally good one.

Checks: 3 to 6 deterministic checks per task, `kind: quality`, in the existing regex / not-regex / max-words style. Include exactly one length check per task: `max-words` set at about 20% above what a tight, complete answer needs (or the user's stated limit plus 10%). Regex checks must accept every reasonable way to write a correct figure (thousands separators, k/m, per cent). A `not-regex` check must not fail an answer that *quotes or reports* a bad claim or a planted instruction in order to reject it: use a lookbehind pattern as the existing tasks do, or avoid not-regex for such cases.

## Validate

Run `cd /home/claude/blind6-kit && node src/cli.ts evals outcome prepare --tasks /home/claude/blind6 --skills stub-skills --out /tmp/b6check --runs 1` and fix any error it reports. `stub-skills` holds an empty stand-in for the skill, so no skill text is written anywhere you can read. Recompute every figure in your dimensions and checks from your own input files with a script, and test each regex against a correct sentence and an incorrect one. Write an answer key for yourself per task (not saved in the task folder) and confirm every dimension is decidable from the inputs alone.

## Report (at most 10 lines)

Say only: that the five tasks are written and validate, anything you were unsure about, and whether you opened anything outside the two folders. Do NOT describe the tasks, their scenarios, their traps or their lengths in your report: the agent that reads it is the one changing the skill.
