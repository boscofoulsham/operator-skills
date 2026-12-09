#!/bin/sh
# Copy operator-skills into a skills directory. No network access, nothing downloaded.
#
#   scripts/install.sh [--target DIR] [--dry-run] [--force] [skill-name ...]
#
# Default target is ~/.claude/skills. With no skill names, every folder under skills/ that holds
# a SKILL.md is installed. An existing skill folder is never overwritten unless --force is given.
set -eu

usage() {
  cat <<'USAGE'
Usage: scripts/install.sh [--target DIR] [--dry-run] [--force] [skill-name ...]

  --target DIR   skills directory to copy into (default: $HOME/.claude/skills)
  --dry-run      print what would be copied and change nothing
  --force        replace a skill folder that already exists in the target
  -h, --help     show this help

Targets: ~/.claude/skills (Claude Code, personal), .claude/skills (Claude Code, project),
~/.agents/skills or .agents/skills (Codex, Copilot), .github/skills (Copilot, project).
USAGE
}

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
src="$here/../skills"
target="${HOME:-}/.claude/skills"
dry=0
force=0
names=""

while [ $# -gt 0 ]; do
  case "$1" in
    --target)
      [ $# -ge 2 ] || { echo "error: --target needs a directory" >&2; exit 2; }
      target=$2; shift 2 ;;
    --target=*) target=${1#--target=}; shift ;;
    --dry-run) dry=1; shift ;;
    --force) force=1; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "error: unknown option: $1" >&2; usage >&2; exit 2 ;;
    *) names="$names $1"; shift ;;
  esac
done

[ -n "$target" ] || { echo "error: no target directory (set --target)" >&2; exit 2; }
[ -d "$src" ] || { echo "error: skills directory not found: $src" >&2; exit 1; }

if [ -z "$names" ]; then
  for d in "$src"/*/; do
    [ -f "${d}SKILL.md" ] && names="$names $(basename "$d")"
  done
fi
[ -n "$names" ] || { echo "error: no skills found in $src" >&2; exit 1; }

# Validate everything before copying anything.
for n in $names; do
  case "$n" in
    */*|.*|"") echo "error: invalid skill name: $n" >&2; exit 2 ;;
  esac
  [ -f "$src/$n/SKILL.md" ] || { echo "error: no such skill: $n" >&2; exit 1; }
  if [ -n "$(find "$src/$n" -type l)" ]; then
    echo "error: $n contains a symlink; refusing to copy" >&2; exit 1
  fi
  if [ -e "$target/$n" ] && [ "$force" -ne 1 ]; then
    echo "error: $target/$n already exists; use --force to replace it" >&2; exit 1
  fi
done

[ "$dry" -eq 1 ] || mkdir -p "$target"

for n in $names; do
  if [ "$dry" -eq 1 ]; then
    if [ -e "$target/$n" ]; then echo "would replace $target/$n"; else echo "would copy $n -> $target/$n"; fi
    continue
  fi
  if [ -e "$target/$n" ]; then rm -rf -- "${target:?}/$n"; fi
  cp -R "$src/$n" "$target/$n"
  # Leave out editor and OS clutter, matching what the zip build excludes.
  find "$target/$n" \( -name '.*' -o -name __pycache__ \) ! -path "$target/$n" -prune -exec rm -rf {} +
  echo "installed $n -> $target/$n"
done
