// Fixtures for eval tests: tiny fictional skills, cases and tasks written to a temp folder.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TriggerCase } from "../../src/types.ts";

export function tmp(): string {
  return mkdtempSync(join(tmpdir(), "evals-test-"));
}

export function writeSkills(root: string): string {
  const skills: Record<string, string> = {
    "alpha-skill": "Drafts alpha reports from raw notes. Use for alpha reports.",
    "beta-skill": "Reviews beta metrics from a CSV. Use for beta reviews.",
  };
  for (const [name, description] of Object.entries(skills)) {
    const dir = join(root, "skills", name);
    mkdirSync(join(dir, "references"), { recursive: true });
    mkdirSync(join(dir, "scripts"), { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\nFollow the template in references/t.md and run scripts/run.py if you can.\n`);
    writeFileSync(join(dir, "references", "t.md"), `Template for ${name}.\n`);
    writeFileSync(join(dir, "scripts", "run.py"), "print('hi')\n");
    writeFileSync(join(dir, "scripts", "unused.py"), "print('unused')\n");
  }
  return join(root, "skills");
}

export const CASES: TriggerCase[] = [
  { id: "a-pos-1", for: "alpha-skill", kind: "positive", split: "dev", prompt: "write the alpha report", expected: "alpha-skill" },
  { id: "a-neg-1", for: "alpha-skill", kind: "negative", split: "test", prompt: "write a poem", expected: null },
  { id: "b-pos-1", for: "beta-skill", kind: "positive", split: "dev", prompt: "review beta numbers", expected: "beta-skill" },
  { id: "b-neg-1", for: "beta-skill", kind: "negative", split: "test", prompt: "write the alpha report please", expected: "alpha-skill" },
];

export function casesYaml(cases: TriggerCase[] = CASES): string {
  const body = cases
    .map((c) => `  - id: ${c.id}\n    for: ${c.for}\n    kind: ${c.kind}\n    split: ${c.split}\n    prompt: ${JSON.stringify(c.prompt)}\n    expected: ${c.expected === null ? "null" : c.expected}`)
    .join("\n");
  return `version: 1\ncases:\n${body}\n`;
}

export function writeTask(root: string, skill: string, id: string, extra: { checks?: string; inputs?: boolean } = {}): void {
  const dir = join(root, "tasks", skill, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "data.csv"), "a,b\n1,2\n");
  writeFileSync(
    join(dir, "task.yml"),
    `id: ${id}\nskill: ${skill}\ntitle: Test task\nprompt: |\n  Do the thing with data.csv.\ninputs: [data.csv]\ndimensions:\n  - id: d1\n    question: "Is it good?"\n  - id: d2\n    question: "Is it short?"\nchecks:\n${extra.checks ?? '  - type: contains\n    value: "OK"\n  - type: max-words\n    value: 5'}\n`,
  );
}
