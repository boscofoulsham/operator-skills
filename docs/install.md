# Installing operator-skills

This repository holds five Agent Skills: `founder-outreach`, `investor-update`, `meeting-to-actions`, `research-brief` and `weekly-metrics-review`. Each is a folder with a `SKILL.md` file, which is the layout the Agent Skills specification describes (https://agentskills.io/specification).

You need Node 22.18 or later to build the zips. Copying folders by hand needs nothing but a shell.

Platform details change. Each claim below names the page it came from. Where I could not confirm something from a primary page, it says "not verified".

## 1. Claude.ai (zip upload)

Build the zips from a clone of this repository:

```sh
npm run dist
```

This writes to `dist/`:

- `<skill>.zip` for each skill. Each zip holds one folder, `<skill>/`, with `SKILL.md` inside it.
- `operator-skills-all.zip`, with every skill folder at its root.
- `SHA256SUMS`, which you can check with `cd dist && sha256sum -c SHA256SUMS`.

The build is reproducible: the same skill files give byte-identical zips, because the zip timestamps are fixed. Dotfiles, `__pycache__` and `.DS_Store` are left out, and the build stops with an error if it finds a symlink.

Upload one skill at a time, following the steps on Anthropic's support page (https://support.claude.com/en/articles/12512180-using-skills-in-claude):

1. Click "Plugins" in the sidebar, or go to claude.ai/plugins.
2. Click "Add", then "Upload plugin".
3. Choose the zip, for example `dist/investor-update.zip`. It then appears under "Your plugins".

The same page describes an older layout: Customize > Skills, the "+" button, "+ Create skill", then "Upload a skill".

Requirements from the same page:

- "Code execution and file creation" must be on. Newer Settings call it "Create and edit files".
- Skills are available on Free, Pro, Max, Ultra, Team and Enterprise plans. Team has them on by default. On Enterprise, an owner enables code execution and skills under Organization settings > Plugins & skills, and can switch off user-created skills.

Common upload failures listed on that page: the skill folder name does not match the skill name, `SKILL.md` is missing, or the name or description contains invalid characters. The Claude Code documentation adds that an upload to claude.ai fails if the frontmatter has keys outside the specification (https://code.claude.com/docs/en/skills). The skills here use only specification fields.

Not verified:

- The exact zip layout Claude.ai expects. The support page does not give one. I used a single `<skill>/` folder containing `SKILL.md`, because the folder-name failure above suggests the folder is expected. If an upload is refused, try a zip with `SKILL.md` at the root.
- Whether `operator-skills-all.zip` uploads as a set. Use the per-skill zips.
- The size limit for a zip. The page says oversized zips fail but does not state the limit. These zips are all under 31 KB.
- I have not uploaded these zips to Claude.ai myself.

## 2. Claude Code

Claude Code reads skills from these places (https://code.claude.com/docs/en/skills):

- Personal, all your projects: `~/.claude/skills/<skill-name>/SKILL.md`
- One project: `.claude/skills/<skill-name>/SKILL.md`

If the same name exists at several levels, enterprise beats personal and personal beats project (same page).

Personal install, one skill:

```sh
mkdir -p ~/.claude/skills
cp -R skills/investor-update ~/.claude/skills/
```

All five:

```sh
mkdir -p ~/.claude/skills
cp -R skills/* ~/.claude/skills/
```

Project install, run from the root of the project you want them in:

```sh
mkdir -p .claude/skills
cp -R /path/to/operator-skills/skills/investor-update .claude/skills/
```

Or use the install script, which copies the same folders but will not overwrite one that already exists:

```sh
scripts/install.sh --dry-run                      # show what would be copied
scripts/install.sh                                # all skills into ~/.claude/skills
scripts/install.sh investor-update research-brief # only these two
scripts/install.sh --target .claude/skills        # project install
scripts/install.sh --force                        # replace existing copies
```

The script makes no network requests. It stops before copying anything if a skill folder already exists in the target (unless you pass `--force`) or if a skill contains a symlink.

## 3. Other platforms

OpenAI Codex. Codex reads `$CWD/.agents/skills` (and the same folder in parent directories inside a Git repository, up to the repository root) and, for your user, `$HOME/.agents/skills` (https://learn.chatgpt.com/docs/build-skills, reached by redirect from https://developers.openai.com/codex/skills; I could not confirm who owns that domain, so treat it as probably but not certainly primary). You can also create the folder by hand, and Codex detects changes. Restart it if a skill does not appear (same page).

```sh
mkdir -p ~/.agents/skills
cp -R skills/* ~/.agents/skills/
# or, for one repository:
mkdir -p .agents/skills && cp -R /path/to/operator-skills/skills/* .agents/skills/
```

GitHub Copilot. GitHub documents project skills in `.github/skills`, `.claude/skills` or `.agents/skills`, and personal skills in `~/.copilot/skills` or `~/.agents/skills`. The supported surfaces include the Copilot cloud agent, Copilot code review, the Copilot CLI, and agent mode in VS Code and JetBrains IDEs (https://docs.github.com/en/copilot/concepts/agents/about-agent-skills).

```sh
mkdir -p .github/skills
cp -R /path/to/operator-skills/skills/* .github/skills/
# personal:
mkdir -p ~/.copilot/skills && cp -R skills/* ~/.copilot/skills/
```

`scripts/install.sh --target <dir>` works for any of these directories.

Not verified: Cursor and other platforms. I could not read a primary Cursor page, so I give no paths for it. VS Code's own documentation page for skill locations also could not be read; only the GitHub paths above are confirmed.

## 4. Check that it worked

Start a new session after copying or uploading, then ask something that should trigger a skill without naming it:

> Draft our monthly investor update from these notes: revenue was 42k, up from 38k, we hired one engineer, and runway is 14 months.

The reply should follow the `investor-update` skill. Most agents show when a skill is loaded. In Claude Code you can also type `/` to see the installed skills by name.

If nothing happens:

- Check the folder is `<skills-dir>/<skill-name>/SKILL.md`, one level down, and that the folder name equals the `name` in the frontmatter.
- Restart the agent. Codex says to restart if a skill does not appear (https://learn.chatgpt.com/docs/build-skills).
- On Claude.ai, check that code execution and file creation is on.

A prompt that should not trigger any of these skills, for a negative check: "What is a good name for a bakery?"

## 5. Security note

A skill is instructions plus, sometimes, scripts that your agent will run with your permissions. Read a third-party skill before installing it, and scan it first. From a clone of this repository:

```sh
node src/cli.ts scan path/to/skill-or-skills-folder
```

The scan looks for hidden text, instruction overrides, data exfiltration, encoded payloads, download-and-run patterns, credential access, overbroad tool grants, unsafe file writes and persistence. It is a filter for known patterns and does not prove a skill is safe. Read the `SKILL.md` and anything in `scripts/` yourself as well.
