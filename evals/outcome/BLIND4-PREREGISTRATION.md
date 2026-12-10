# Blind set 4: pre-registration

Committed before any skill was run on blind set 4.

- 25 tasks (5 per skill), written by an agent that was told not to open `skills/`, the eval work folders or `evals/runs/`. Its brief is saved verbatim and will be committed with the tasks as `evals/outcome/tasks-heldout4/BRIEF.md`.
- The tasks are held outside the repository until the test, so the agents rewriting the skills cannot read them.
- SHA-256 over the task files: `12122780a6d4cf2c9baf8ae2d34398355eebe792ac128099a31284ec1df97d3a`
  - Computed as: `cd tasks-heldout4 && find . -type f ! -name BRIEF.md ! -name '*.sha256' | LC_ALL=C sort | xargs sha256sum | sha256sum`
- Plan: each skill's final v3 text is run once on this set (3 runs per task, with and without the skill, blind Opus judges). The claim tested is uplift: the task-clustered bootstrap lower bound of the tie-excluded win rate above 0.5. If a check in a task turns out to be wrong, the fix and the before and after results will both be published.

## Notes added after the run (10 December 2026)

Nothing above this heading has been changed since it was committed in ef72f23.

- **Where the files are now.** After its one run, this set became the development set. Its tasks moved from `evals/outcome/tasks-heldout4` to `evals/outcome/tasks`, and its brief to `evals/outcome/tasks/BRIEF.md`. The fingerprint above still reproduces there: `cd evals/outcome/tasks && find . -type f ! -name BRIEF.md ! -name '*.sha256' | LC_ALL=C sort | xargs sha256sum | sha256sum`. The run files are `evals/runs/heldout/archive/heldout4-2026-12-10T1040Z-<skill>.json`.
- **The result.** No skill showed uplift: 98 wins, 86 losses, 215 ties across the five.
- **A weakness in how this set was written.** The brief told the writer to check its tasks with `outcome prepare ... --skills skills`, which writes each task's with-skill prompt, with the full skill text in it, into the writer's scratch folder. So "told not to open `skills/`" is what the writer was asked. It is not something this repository can prove.

