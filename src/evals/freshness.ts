// The stale-number gate: a committed run file only counts while the skills it measured are unchanged.
// Each function returns problems (empty means fresh). An unknown hash is a problem, never a pass.
import type { TriggerRunFile } from "../types.ts";
import { skillsByName } from "./outcome/ops.ts";
import type { OutcomeRunFile } from "./outcome/types.ts";
import { buildCatalogue, catalogueSha256, loadCatalogueEntries } from "./trigger/cases.ts";
import { skillFolderSha256 } from "./skillhash.ts";

const short = (h: string) => h.slice(0, 12);

/** Compares the run file's catalogue hash with one rebuilt from the current skill names and descriptions (same seed). */
export function triggerFreshness(run: TriggerRunFile, skillsDir: string): string[] {
  const current = catalogueSha256(buildCatalogue(loadCatalogueEntries(skillsDir), run.meta.seed));
  if (current === run.catalogueSha256) return [];
  return [`stale trigger run: its catalogue sha256 is ${short(run.catalogueSha256)} but the current skill descriptions in ${skillsDir} give ${short(current)}. The numbers describe other descriptions: re-run needed.`];
}

/** Compares each measured skill's recorded folder hash with the current folder. A missing hash fails. */
export function outcomeFreshness(file: OutcomeRunFile, skillsDir: string): string[] {
  const measured = [...new Set(file.tasks.map((t) => t.skill))].sort();
  const current = skillsByName(skillsDir);
  const problems: string[] = [];
  for (const name of measured) {
    const recorded = file.skillSha256?.[name];
    const skill = current.get(name);
    if (recorded === undefined) problems.push(`${name}: the run file records no skill sha256 (it predates this check), so it cannot be tied to the current skill: re-run needed.`);
    else if (!skill) problems.push(`${name}: not found under ${skillsDir}: re-run needed.`);
    else {
      const now = skillFolderSha256(skill.dir);
      if (now !== recorded) problems.push(`${name}: stale outcome run: skill folder sha256 was ${short(recorded)} when measured, is ${short(now)} now: re-run needed.`);
    }
  }
  return problems;
}
