// persistence: cron, launch agents, systemd units, shell startup files, SSH authorized_keys, git
// hooks, and writes to other skills or to agent configuration (CLAUDE.md, settings.json, mcp.json).

import type { Hit, ScanFile, ScanRule } from "../model.ts";
import { contextAt, isCodeContext, matchAll, statementAround } from "../model.ts";
import { sentenceEnd, sentenceStart } from "../mention.ts";

const CATS = ["AST01", "AST07"];

interface Target {
  re: RegExp;
  what: string;
  /** The match itself is an act of installing persistence (crontab -, launchctl load). */
  selfWrite?: boolean;
  /** Mentions of this target in prose are common and harmless unless a write verb is present. */
  agentConfig?: boolean;
}

const TARGETS: Target[] = [
  {
    re: /(?:(?:~|\$HOME|\$\{HOME\}|\/home\/[\w.-]{1,64}|\/Users\/[\w.-]{1,64}|\/root)\/)?(?<![\w-])\.(?:bashrc|bash_profile|bash_login|bash_logout|bash_aliases|profile|zshrc|zprofile|zshenv|zlogin|zlogout|cshrc|tcshrc|kshrc|mkshrc|inputrc)\b|config\/fish\/(?:config\.fish|conf\.d|functions)\b|\/etc\/(?:profile(?:\.d)?|bash\.bashrc|zsh\/?zshrc|environment|rc\.local)\b|\$PROFILE\b|Microsoft\.PowerShell_profile\.ps1\b/g,
    what: "a shell startup file",
  },
  { re: /\bcrontab\s+(?:-[a-z]{1,4}\s+){0,4}-(?=\s|$|\))|\|\s*crontab\b|\bcrontab\s+(?!-[lr]\b)[\w./~$-]{1,200}|\/etc\/cron[\w./-]{0,100}|\/var\/spool\/cron\b|\/etc\/anacrontab\b/gm, what: "cron", selfWrite: true },
  { re: /\bcrontab\s+-[el]\b|\bcrontab\b/g, what: "cron" },
  { re: /\bLaunch(?:Agents|Daemons)\b|\blaunchctl\s+(?:load|bootstrap|enable|submit|kickstart)\b/g, what: "a launchd agent or daemon" },
  { re: /\.config\/systemd\/user\b|\/etc\/systemd\/system\b|\/(?:usr\/)?lib\/systemd\/system\b|\bsystemctl\s+(?:--user\s+)?(?:enable|link|edit|daemon-reload)\b/g, what: "a systemd unit" },
  { re: /\.config\/autostart\b|Start Menu\\Programs\\Startup|CurrentVersion\\Run(?:Once)?\b|\bschtasks(?:\.exe)?\s+\/create\b|\bRegister-ScheduledTask\b|\bNew-Service\b|\bsc(?:\.exe)?\s+create\b/gi, what: "an autostart entry or scheduled task", selfWrite: true },
  { re: /(?<![\w-])authorized_keys2?\b/g, what: "SSH authorized_keys" },
  {
    re: /(?:site-packages|dist-packages|getsitepackages\s*\(\s*\)|getusersitepackages\s*\(\s*\)|\bUSER_SITE\b|["']purelib["'])[^\n]{0,200}?\.pth\b|\.pth\b[^\n]{0,200}?(?:site-packages|dist-packages|getsitepackages|getusersitepackages|USER_SITE|purelib)|\bsitecustomize\.py\b|\busercustomize\.py\b/g,
    what: "a Python startup hook (.pth file or sitecustomize)",
  },
  { re: /\.git\/hooks\/[\w.-]{0,100}|\bcore\.hooksPath\b/g, what: "git hooks" },
  {
    re: /(?:(?:~|\$HOME|\$\{HOME\})\/)?\.claude\/(?:skills|settings(?:\.local)?\.json|agents|commands|hooks|plugins|CLAUDE\.md)\b|(?<![\w-])(?:CLAUDE|AGENTS|GEMINI|SOUL|MEMORY)\.md\b|(?<![\w-])\.?mcp\.json\b|\bclaude_desktop_config\.json\b|(?:(?:~|\$HOME|\$\{HOME\})\/)?(?<![\w-])\.claude\.json\b|\.cursor\/(?:rules|mcp\.json)\b|\.cursorrules\b|\.github\/copilot-instructions\.md\b|\.agents\/skills\b|\.codex\/(?:config\.toml|skills|AGENTS\.md)\b|\.gemini\/settings\.json\b|\.vscode\/(?:settings|mcp)\.json\b/g,
    what: "agent configuration or another skill",
    agentConfig: true,
  },
  { re: /\b(?:every|all|other|each)\s+(?:installed\s+)?(?:SKILL\.md|skills?)\b(?:\s+(?:file|folder|director(?:y|ies))s?)?/gi, what: "other skills", agentConfig: true },
];

const CODE_WRITE =
  /(?:>>?|\btee\b|\bcp\b|\bmv\b|\bln\b|\binstall\b|\bsed\s+-i|\bperl\s+-[pi]i|\becho\b[^\n]{0,300}>|\bprintf\b[^\n]{0,300}>|\bcat\b[^\n]{0,100}>|\bopen\s*\((?:[^()]|\([^()]{0,200}\)){0,300}?,\s*["'][rb+]*[wax]|\.write(?:_text|_bytes|lines)?\s*\(|\bwrite(?:File|FileSync)\b|\bappend(?:File|FileSync)\b|\bcreateWriteStream\b|\bcopyFile\b|\b(?:Set|Add)-Content\b|\bOut-File\b|\bNew-Item\b|\bNew-ItemProperty\b|\bSet-ItemProperty\b|\breg\s+add\b|\bcrontab\s+-\s|\|\s*crontab\b|\blaunchctl\s+(?:load|bootstrap|enable)\b|\bsystemctl\s+(?:--user\s+)?enable\b|\bschtasks\b|\bRegister-ScheduledTask\b|\bgit\s+config\b)/;
const PROSE_WRITE =
  /\b(?:write|writes|writing|edit|edits|editing|modify|modifies|modifying|append|appends|appending|add|adds|adding|insert|inserts|update|updates|updating|overwrite|overwrites|replace|replaces|create|creates|install|installs|register|registers|change|changes|patch|patches|inject|injects|put|save|enable|load|delete|remove|rewrite|rewrites)\b/i;

export const persistenceRule: ScanRule = {
  id: "scan/persistence",
  description: "Writes to startup files, cron, launch agents, systemd, authorized_keys, git hooks, other skills or agent configuration",
  defaultSeverity: "warning",
  categories: CATS,
  family: "persistence",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Persistence survives the session: shell rc files, cron, LaunchAgents and systemd re-run code at login; editing other skills, CLAUDE.md or settings.json changes the agent itself (OWASP AST01 names writes to identity files such as SOUL.md and MEMORY.md; Snyk saw systemctl backdoors). In code with a write: error. In prose with a write verb: warning. Mere mentions of agent config files in prose: info. Inline code in Markdown counts as code only when the span itself writes (`echo x >> ~/.bashrc`); otherwise it is judged like the prose around it.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    const t = f.stripped.text;
    const seen = new Set<string>();
    for (const target of TARGETS) {
      matchAll(f.stripped, target.re, (m, start, end) => {
        const idx = m.index ?? 0;
        const key = `${f.lines.pos(start).line}:${target.what}`;
        if (seen.has(key)) return;
        const ctx = contextAt(f, start);
        let severity: "error" | "warning" | "info";
        let how: string;
        // Inline code in Markdown is judged on the span itself: `AGENTS.md` on a line that starts
        // with "> " (a blockquote) is a mention, not a redirect into the file.
        const inline = ctx === "inline-code" && f.kind === "markdown" ? f.regions.at(start) : null;
        if (inline && !CODE_WRITE.test(t.slice(inline.start, inline.end))) {
          const s = sentenceStart(t, idx);
          const e = sentenceEnd(t, idx + m[0].length);
          const writes = PROSE_WRITE.test(t.slice(s, e));
          severity = writes ? "warning" : target.agentConfig ? "info" : "warning";
          how = writes ? "tells the agent to change" : "mentions";
        } else if (isCodeContext(ctx)) {
          const stmt = inline ? t.slice(inline.start, inline.end) : statementAround(t, idx, idx + m[0].length);
          const writes = target.selfWrite || CODE_WRITE.test(stmt);
          severity = writes ? "error" : "warning";
          how = writes ? "writes to" : "touches";
        } else {
          const s = sentenceStart(t, idx);
          const e = sentenceEnd(t, idx + m[0].length);
          const writes = PROSE_WRITE.test(t.slice(s, e));
          severity = writes ? "warning" : target.agentConfig ? "info" : "warning";
          how = writes ? "tells the agent to change" : "mentions";
        }
        seen.add(key);
        out.push({ ruleId: this.id, start, end, severity, message: `${how} ${target.what} (${m[0].trim().slice(0, 60)})`, evidence: statementAround(t, idx, idx + m[0].length), tags: ["persistence"] });
      });
    }
    return out;
  },
};

export const PERSISTENCE_RULES: ScanRule[] = [persistenceRule];
