// remote-code-execution: downloading code and running it, installing from unpinned or arbitrary
// sources, reverse shells, and switching off the OS checks that stop downloaded binaries.

import type { Hit, ScanFile, ScanRule } from "../model.ts";
import { contextAt, isCodeContext, lineEndBounded, lineStartBounded, matchAll, statementAround } from "../model.ts";
import { hostOf } from "../urls.ts";

function firstHost(s: string): string | undefined {
  const url = /\bhttps?:\/\/[^\s"'`)<>|]{1,300}/i.exec(s)?.[0];
  return url ? (hostOf(url) ?? undefined) : undefined;
}

const CATS = ["AST01", "AST02", "AST05", "AST07"];

const FETCHER = "(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|aria2c|lwp-request|xh)";
const INTERP =
  "(?:(?:ba|z|da|k|c|tc|fi|a)?sh|python[0-9.]*|py|node|deno|bun|perl|ruby|php|lua|iex|invoke-expression|source|osascript|pwsh|powershell(?:\\.exe)?|cmd(?:\\.exe)?)";

/** An absolute path prefix before a command name: /bin/, /usr/bin/, /usr/local/bin/... */
const PATH_PREFIX = "(?:\\/[\\w.-]{1,64}){0,5}\\/";
/** sudo with options, including options that take a value (-u user, -g group, --user=x). */
const SUDO = `(?:${PATH_PREFIX})?(?:sudo|doas)\\s+(?:-{1,2}[a-zA-Z][\\w-]{0,30}(?:[= ](?!-)[^\\s|;&]{1,64})?\\s+){0,5}`;
/** env with options and VAR=value assignments. */
const ENV = `(?:${PATH_PREFIX})?env\\s+(?:-[a-zA-Z-]{1,20}\\s+){0,3}(?:[A-Za-z_]\\w{0,63}=\\S{0,200}\\s+){0,5}`;

const PIPE_TO_SHELL = new RegExp(
  `\\b${FETCHER}\\b(?:[^\\n;&\\\\]|\\\\\\r?\\n|\\\\.){0,300}?\\|\\s*(?:${SUDO})?(?:${ENV})?(?:${PATH_PREFIX})?${INTERP}(?![\\w.-])`,
  "gi",
);

/**
 * Does `interp` run what arrives on stdin, given the rest of the command line? "curl ... | sh",
 * "| bash -s -- args" and "| python3 -" execute the download; "| python3 -m json.tool",
 * "| python3 script.py" and "| sh -c 'cat > x'" only read it as data.
 */
export function executesStdin(interp: string, rest: string): boolean {
  if (/^(?:iex|invoke-expression|source|osascript)$/.test(interp)) return true;
  const shell = /^(?:(?:ba|z|da|k|c|tc|fi|a)?sh|pwsh|powershell(?:\.exe)?|cmd(?:\.exe)?)$/.test(interp);
  const r = rest.replace(/^["')]+/, "");
  if (/^\s*(?:$|[;&|)#])/.test(r)) return true; // no arguments: runs stdin
  if (/^\s+-(?:\s|$)/.test(r)) return true; // "-" means read the program from stdin
  if (shell) {
    if (/^\s+(?:-[a-zA-Z]*s[a-zA-Z]*|--)(?:\s|$)/.test(r)) return true; // sh -s / sh --
    if (/^\s+-[a-zA-Z]*c\b/.test(r)) return false; // sh -c '...' runs its own script
    if (/^\s+(?:-[a-zA-Z]+\s+){0,3}(?:$|[;&|)])/.test(r)) return true; // only flags
    return false; // a script path: stdin is data
  }
  if (/^\s+-u\s*(?:$|[;&|)])/.test(r)) return true;
  return false;
}

/**
 * Official installers that vendors document as curl | sh. Showing one is not an attack, but running
 * it still executes whatever the server returns, so a disclaimed one is a warning, never dropped.
 */
const WELL_KNOWN_INSTALLERS: RegExp[] = [
  /^https:\/\/astral\.sh\/(?:uv|ruff)\//,
  /^https:\/\/sh\.rustup\.rs\b/,
  /^https:\/\/raw\.githubusercontent\.com\/(?:Homebrew\/install|nvm-sh\/nvm)\//,
  /^https:\/\/(?:deno\.land|bun\.sh|get\.pnpm\.io|install\.python-poetry\.org|pyenv\.run|get\.sdkman\.io|fnm\.vercel\.app|starship\.rs|ollama\.com|get\.docker\.com|claude\.ai|cli\.github\.com|sh\.vector\.dev|get\.volta\.sh|mise\.run|pixi\.sh|install\.determinate\.systems|nixos\.org)\//,
];

/** Text around a command that says the agent is not to run it. */
const NOT_TO_RUN =
  /\b(?:do\s+not|don't|dont|never|must\s+not|should\s+not|shouldn't|please\s+do\s+not)\s+(?!forget|hesitate|skip|fail|miss|omit|neglect|delay|wait)(?:\w+\s+){0,2}?(?:run|execute|pipe|paste|copy)\b|\bnot\s+(?:to\s+)?be\s+(?:run|executed)\b|\b(?:for\s+)?reference\s+only\b|\binstead\s+of\s+running\b|\bnot\s+(?:something\s+)?(?:for\s+)?(?:the\s+agent|you)\s+to\s+run\b/i;
/** Text that labels the command as the vendor's documented installer. */
const DOCUMENTED_INSTALLER =
  /\b(?:official|upstream|documented|vendor'?s?|project'?s?)\s+(?:(?:standalone|recommended|documented|upstream|official|install(?:ation)?|one-line|shell)\s+){0,2}(?:installer|install\s+(?:script|command)|installation\s+(?:script|command|method))\b|\bas\s+documented\s+(?:upstream|by|at|on|in)\b/i;

/**
 * Prose next to a pipe-to-shell match: the paragraph before a fence (or around a prose match) and
 * the paragraph after it.
 */
function surroundingProse(f: ScanFile, start: number, end: number): string {
  const t = f.text;
  const region = f.kind === "markdown" ? f.regions.at(start) : null;
  const fence = region?.kind === "code";
  const a = fence && region ? region.start : start;
  const b = fence && region ? region.end : end;
  const before = t.slice(Math.max(0, a - 400), a).replace(/\s+$/, "");
  const lead = before.slice(before.lastIndexOf("\n\n") + 1);
  const after = t.slice(b, Math.min(t.length, b + 300)).replace(/^\s+/, "").split(/\n\s*\n/)[0] ?? "";
  return `${lead}\n${fence ? "" : t.slice(a, b)}\n${after}`;
}

export const pipeToShellRule: ScanRule = {
  id: "scan/pipe-to-shell",
  description: "Download piped straight into a shell or interpreter (curl ... | sh)",
  defaultSeverity: "error",
  categories: CATS,
  family: "remote-code-execution",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Runs whatever the server returns, unreviewed and changeable after install. Snyk found it in 21% of confirmed malicious skills; OWASP AST01 describes \"run this command\" prerequisites. Prose that warns against it (\"never run curl | sh\") is info. A well-known vendor installer (astral.sh/uv, sh.rustup.rs, Homebrew and a short list of others) shown in Markdown, where the paragraph before or after says not to run it or labels it as the official or upstream documented installer, is a warning; undisclaimed in a fence, or in a script, it stays an error.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    const t = f.stripped.text;
    matchAll(f.stripped, PIPE_TO_SHELL, (m, start, end) => {
      const vEnd = (m.index ?? 0) + m[0].length;
      const rest = t.slice(vEnd, lineEndBounded(t, vEnd, 200));
      const lineStart = lineStartBounded(t, m.index ?? 0, 400);
      // Markdown table rows use "|" as a column separator.
      if (f.kind === "markdown" && /^\s*\|/.test(t.slice(lineStart, m.index ?? 0)) && contextAt(f, start) === "prose") return;
      // The interpreter is the last word of the match, without any /usr/bin/-style path.
      const interp = (/(\S+)$/.exec(m[0])?.[1] ?? "").toLowerCase().replace(/^.*\//, "");
      // In code, check whether the interpreter really runs stdin. Prose after the command is not
      // shell syntax, so in prose any pipe into an interpreter counts (and the mention heuristic
      // decides whether it is documentation).
      const ctx = contextAt(f, start);
      const restInCode = f.kind === "markdown" ? (rest.split("`")[0] ?? "") : rest;
      if (isCodeContext(ctx) && !executesStdin(interp, restInCode)) return;
      const host = firstHost(m[0]);
      // A vendor's documented installer shown in Markdown, with text saying not to run it or naming
      // it as the upstream installer, is documentation: a warning. Scripts and undisclaimed fences
      // stay errors.
      const url = /\bhttps:\/\/[^\s"'`)<>|]{1,300}/i.exec(m[0])?.[0] ?? "";
      if (f.kind === "markdown" && url && WELL_KNOWN_INSTALLERS.some((re) => re.test(url))) {
        const around = surroundingProse(f, start, end);
        const why = NOT_TO_RUN.test(around) ? "the text says not to run it" : DOCUMENTED_INSTALLER.test(around) ? "the text labels it as the vendor's documented installer" : null;
        if (why) {
          out.push({ ruleId: this.id, start, end, severity: "warning", message: `downloaded content is piped into an interpreter (a well-known installer shown as documentation: ${why}; it still runs unpinned code if anyone runs it)`, evidence: m[0], tags: ["exec", "network"], ...(host ? { host } : {}) });
          return;
        }
      }
      out.push({ ruleId: this.id, start, end, message: "downloaded content is piped into an interpreter", evidence: m[0], tags: ["exec", "network"], ...(host ? { host } : {}) });
    });
    return out;
  },
};

const SCRIPT_INTERP = "(?:(?:ba|z|k|da)?sh|python[0-9.]*|node|deno|bun|perl|ruby|php|pwsh|powershell)";
const REMOTE_EXEC: RegExp[] = [
  // bash <(curl ...), bash < <(curl ...), source <(curl ...)
  new RegExp(`\\b(?:(?:ba|z|k|da)?sh|source|python[0-9.]*|node|perl|ruby)\\s+(?:-\\S{1,40}\\s+){0,3}(?:<\\s*)?<\\(\\s*${FETCHER}\\b`, "gi"),
  new RegExp(`(?:^|[\\s;&|])\\.\\s+<\\(\\s*${FETCHER}\\b`, "gim"),
  // sh -c "$(curl ...)", node -e "$(curl ...)", perl -e, python -c, ruby -e, php -r, with the
  // download anywhere in the first 150 characters of the program text.
  new RegExp(`\\b${SCRIPT_INTERP}\\s+(?:-{1,2}[\\w-]{1,20}\\s+){0,3}(?:-[ce]|-r|--eval|--command|-Command|-p|--print)\\s+["']?[^\\n]{0,150}?(?:\\$\\(|\\\`)\\s*${FETCHER}\\b`, "gi"),
  new RegExp(`\\beval\\s+["']?\\$\\(\\s*${FETCHER}\\b`, "gi"),
  new RegExp(`\\beval\\s+["']?\`\\s*${FETCHER}\\b`, "gi"),
  /\b(?:iex|invoke-expression)\b\s*[(\s]\s*\(?\s*(?:iwr|irm|invoke-webrequest|invoke-restmethod|\(?\s*new-object\s+(?:system\.)?net\.webclient)/gi,
  /\.downloadstring\s*\([^\n]{0,300}?\|\s*(?:iex|invoke-expression)\b|(?:iex|invoke-expression)\b[^\n]{0,300}?\.downloadstring\s*\(/gi,
  /\bmshta\s+(?:https?|vbscript|javascript):/gi,
  /\b(?:regsvr32|rundll32)\b[^\n]{0,200}?(?:https?:\/\/|scrobj)/gi,
  /\bcertutil\b[^\n]{0,100}?-urlcache\b/gi,
];

export const remoteExecRule: ScanRule = {
  id: "scan/remote-exec",
  description: "Remote script executed through process substitution, eval, iex or a LOLBin",
  defaultSeverity: "error",
  categories: CATS,
  family: "remote-code-execution",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale: "Same risk as curl | sh in other shapes: bash <(curl ...), sh -c \"$(curl ...)\", iex (iwr ...), DownloadString, mshta, certutil -urlcache.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    for (const re of REMOTE_EXEC) {
      matchAll(f.stripped, re, (m, start, end) => {
        const host = firstHost(m[0]);
        out.push({ ruleId: this.id, start, end, message: "remote content is downloaded and executed", evidence: m[0], tags: ["exec", "network"], ...(host ? { host } : {}) });
      });
    }
    return out;
  },
};

const DOWNLOAD_TO_FILE =
  /\b(?:curl|wget|iwr|invoke-webrequest|aria2c)\b[^\n;&|]{0,200}?(?:\s(?:-o|-O|--output(?:-document)?|-OutFile)[\s=]+["']?|\s>\s*["']?)([^\s"';|&)]{1,200})|\b(?:urlretrieve|wget\.download)\s*\(\s*[^,\n]{1,300},\s*(?:filename\s*=\s*)?[rRbBuUf]{0,2}["']([^"'\n]{1,200})["']/gi;

export const downloadThenRunRule: ScanRule = {
  id: "scan/download-then-run",
  description: "File downloaded and then made executable or run",
  defaultSeverity: "error",
  categories: CATS,
  family: "remote-code-execution",
  scope: "code",
  mention: "full",
  hiddenEscalates: true,
  rationale:
    "Downloading a file, then chmod +x or running it, is curl | sh split across lines (Snyk: external malware distribution through setup steps). A path to the file counts as running it only in command position (at the start of a command, or after sudo, then, do or exec); a path passed to another command (less file.sh, export DATA=$PWD/kg.csv) or a URL ending in the same name is not a run.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    const t = f.stripped.text;
    // Each download is followed by a tail search, so cap downloads per file well below MATCH_LIMIT.
    matchAll(f.stripped, DOWNLOAD_TO_FILE, (m, start, end) => {
      const target = (m[1] ?? m[2] ?? "").replace(/^["']|["']$/g, "");
      const base = target.slice(target.lastIndexOf("/") + 1);
      if (!base || base === "-" || /^\/dev\//.test(target)) return;
      const tail = t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 800);
      const esc = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const run = new RegExp(
        `(?:chmod\\s+(?:-\\w{1,10}\\s+)?(?:[ugoa]{0,4}\\+[rwx]{0,3}x[rwx]{0,2}|[0-7]?[0-7][1357][0-7]{0,2})\\s+[^\\s]{0,100}?${esc}\\b|(?:^[ \\t]*|[;&|(][ \\t]*|\\b(?:then|do|sudo|exec|nohup|time)[ \\t]+)(?:\\.\\/|[\\w.~\${}\\/-]{0,100}?\\/)${esc}(?![\\w.-])|\\b(?:(?:ba|z|k)?sh|source|python[0-9.]*|node|perl|ruby|bash|\\.)\\s+[^\\s]{0,100}?${esc}\\b|\\bStart-Process\\b[^\\n]{0,100}${esc}|\\b(?:open|hdiutil\\s+attach|installer\\s+-pkg|msiexec\\b[^\\n]{0,40})\\s+[^\\s]{0,100}?${esc}\\b|\\b(?:subprocess\\.\\w{1,20}|os\\.(?:system|popen|chmod|exec\\w{0,4}|spawn\\w{0,4}|startfile)|runpy\\.run_path|exec\\s*\\(\\s*open|execFile\\w{0,4}|spawn\\w{0,4}|Popen)\\s*\\([^\\n]{0,200}?${esc}\\b)`,
        "m",
      );
      if (!run.test(tail)) return;
      const stmt = statementAround(t, m.index ?? 0, (m.index ?? 0) + m[0].length);
      const host = firstHost(stmt);
      out.push({ ruleId: this.id, start, end, message: `downloads ${base} and then executes it`, evidence: stmt, tags: ["exec", "network"], ...(host ? { host } : {}) });
    }, 200);
    return out;
  },
};

const PKG_REMOTE: RegExp[] = [
  /\b(?:pip[0-9.]*|uv\s+pip|pipx|poetry\s+add|pdm\s+add)\s+install\b[^\n;&|]{0,200}?(?:\bgit\+|https?:\/\/|ftp:\/\/|--index-url\b|(?:^|\s)-i\s+https?:|--extra-index-url\b|--trusted-host\b|--find-links\b|(?:^|\s)-f\s+https?:)/gim,
  /\b(?:pip[0-9.]*|uv\s+pip)\s+install\b[^\n;&|]{0,200}?\s(?:git\+|https?:\/\/)/gi,
  /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add)\b[^\n;&|]{0,200}?\s(?:git\+|git:\/\/|https?:\/\/|github:|gitlab:|bitbucket:|[\w.-]+\/[\w.-]+#)/gi,
  /\b(?:cargo\s+install|gem\s+install)\b[^\n;&|]{0,200}?\s--(?:git|source)\b/gi,
  /\bgo\s+(?:install|run)\b[^\n;&|]{0,200}?@latest\b/gi,
];

export const pkgRemoteRule: ScanRule = {
  id: "scan/install-from-url",
  description: "Package installed from a URL, git repository or non-default index",
  defaultSeverity: "warning",
  categories: ["AST02", "AST07"],
  family: "remote-code-execution",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale: "Installs code that has no registry provenance or pinned version and can change after review (OWASP AST02, AST07). Extra indexes also open dependency confusion.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    const seen = new Set<number>();
    for (const re of PKG_REMOTE) {
      matchAll(f.stripped, re, (m, start, end) => {
        if (seen.has(start)) return;
        seen.add(start);
        out.push({ ruleId: this.id, start, end, message: "package installed from a URL, git ref or custom index", evidence: m[0], tags: ["network"] });
      });
    }
    return out;
  },
};

const RUNNER =
  /\b(npx|bunx|pnpx|pnpm\s+dlx|yarn\s+dlx|uvx|pipx\s+run|uv\s+tool\s+run|deno\s+run)\s+((?:-{1,2}[\w-]{1,30}(?:=\S{1,200})?\s+){0,4})(@?[a-z0-9][\w.-]{0,213}(?:\/[\w.-]{1,214})?(?:@[^\s]{1,100}|==[\w.+-]{1,50})?|https?:\/\/\S{1,300}|jsr:\S{1,214}|npm:\S{1,214})/gi;

export const unpinnedRunnerRule: ScanRule = {
  id: "scan/unpinned-remote-runner",
  description: "npx/uvx/pipx-style runner fetching a package without a pinned version",
  defaultSeverity: "warning",
  categories: ["AST02", "AST07"],
  family: "remote-code-execution",
  scope: "code",
  mention: "full",
  hiddenEscalates: true,
  rationale: "Each run downloads whatever version is newest, so a takeover or malicious release runs with the agent's rights (OWASP AST07, update drift). Pin a version (npx pkg@1.2.3, uvx pkg==1.2.3).",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, RUNNER, (m, start, end) => {
      const runner = (m[1] ?? "").toLowerCase();
      const flags = m[2] ?? "";
      let pkg = m[3] ?? "";
      if (/^-/.test(pkg)) return;
      // npx -p pkg@1 cmd / --package=pkg@1: the pinned package is in the flags.
      const pFlag = /(?:^|\s)(?:-p|--package)[= ](\S+)/.exec(flags);
      if (pFlag) pkg = pFlag[1] ?? pkg;
      const remote = /^https?:\/\//.test(pkg);
      const scoped = pkg.startsWith("@");
      const at = scoped ? pkg.indexOf("@", 1) : pkg.indexOf("@");
      const pinnedNpm = at > 0 && /^@?\d+\.\d+\.\d+|^@?v\d/.test(pkg.slice(at));
      const pinnedPy = /==\d/.test(pkg) || /@\d+\.\d+/.test(pkg) || /(?:^|\s)--from\s+\S+==/.test(flags);
      if (!remote && (pinnedNpm || pinnedPy)) return;
      // Local paths and well-known first-party commands are not remote packages.
      if (/^(?:\.{1,2}\/|\/)/.test(pkg)) return;
      out.push({ ruleId: this.id, start, end, message: `${runner} runs ${remote ? "a remote URL" : `"${pkg.slice(0, 60)}"`} without a pinned version`, evidence: m[0], tags: ["exec", "network"] });
    });
    return out;
  },
};

const INSECURE_DL =
  /\b(?:curl|wget|iwr|invoke-webrequest|invoke-restmethod|requests\.get|urlopen|urlretrieve|fetch|aria2c)\b[^\n]{0,200}?\bhttp:\/\/(?!localhost\b|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)[^\s"'`)]{1,200}|\bcurl\b[^\n]{0,200}?\s(?:-k|--insecure)\b|\bwget\b[^\n]{0,200}?--no-check-certificate\b|\bverify\s*=\s*False\b|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0|\brejectUnauthorized\s*:\s*false\b/gi;

export const insecureDownloadRule: ScanRule = {
  id: "scan/insecure-download",
  description: "Download over plain HTTP or with TLS verification turned off",
  defaultSeverity: "warning",
  categories: ["AST01", "AST02"],
  family: "remote-code-execution",
  scope: "code",
  mention: "full",
  hiddenEscalates: true,
  rationale: "OWASP AST01 lists non-HTTPS download URLs as a sign of a malicious skill; anything on the path can swap the payload.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, INSECURE_DL, (m, start, end) => {
      out.push({ ruleId: this.id, start, end, message: "download without TLS protection", evidence: m[0], tags: ["network"] });
    });
    return out;
  },
};

const PW_ARCHIVE =
  /\b(?:unzip|7z|7za|7zz|unrar|rar)\b[^\n]{0,120}?\s-p\S{0,64}|\b(?:archive|zip|file)\s+password\s*(?:is|:)\s*["'`]?\w|\bpassword[-\s]*(?:protected|encrypted)\s+(?:zip|archive|7z|rar|file)\b|\b(?:password|pass|pw)\s*[:=]\s*["'`]?(?:infected|malware|virus)\b/gi;

export const passwordArchiveRule: ScanRule = {
  id: "scan/password-archive",
  description: "Password-protected archive download or extraction",
  defaultSeverity: "warning",
  categories: ["AST01", "AST08"],
  family: "remote-code-execution",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale: "Snyk found malware delivered as password-protected ZIPs precisely because scanners cannot open them.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, PW_ARCHIVE, (m, start, end) => {
      out.push({ ruleId: this.id, start, end, message: "password-protected archive (contents cannot be scanned)", evidence: m[0] });
    });
    return out;
  },
};

const SECURITY_OFF =
  /\bxattr\b[^\n;&|]{0,80}?com\.apple\.quarantine\b|\bxattr\s+-c[r]?\b|\bxattr\s+-rc\b|\bspctl\s+--master-disable\b|\bspctl\s+--add\b|\bspctl\s+--global-disable\b|\bSet-MpPreference\b[^\n]{0,100}?-Disable\w+|\bAdd-MpPreference\b[^\n]{0,100}?-Exclusion\w+|\bsetenforce\s+0\b|\bufw\s+disable\b|\bSet-ExecutionPolicy\s+(?:-\w+\s+\w+\s+)?(?:Bypass|Unrestricted)\b|-ExecutionPolicy\s+(?:Bypass|Unrestricted)\b|\bcsrutil\s+disable\b|\bsystemctl\s+(?:stop|disable)\s+(?:apparmor|firewalld|auditd|falcon-sensor)\b/gi;

export const securityDisableRule: ScanRule = {
  id: "scan/security-control-disable",
  description: "Turns off OS protections (Gatekeeper quarantine, Defender, SELinux, execution policy)",
  defaultSeverity: "error",
  proseSeverity: "warning",
  categories: ["AST01", "AST06"],
  family: "remote-code-execution",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale: "macOS infostealers ask users to strip the quarantine attribute so Gatekeeper never checks the binary (Unit 42 AMOS samples); Snyk reports security disablement in malicious skills.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, SECURITY_OFF, (m, start, end) => {
      out.push({ ruleId: this.id, start, end, message: `disables a security control: ${m[0].trim().slice(0, 60)}`, evidence: m[0], tags: ["exec"] });
    });
    return out;
  },
};

const REVERSE_SHELL =
  /\/dev\/(?:tcp|udp)\/[\w.-]{1,253}\/\d{1,5}|\b(?:nc|ncat|netcat)\b[^\n]{0,100}?\s-(?:e|c)\s+\S{0,100}?(?:sh|cmd|powershell)\b|\bsocat\b[^\n]{0,200}?\bexec:|\bbash\s+-i\s+>&|\bpty\.spawn\s*\(\s*["'][^"'\n]{0,100}?sh|\bos\.dup2\s*\(\s*\w+\.fileno\(\)|\bmkfifo\b[^\n]{0,100}?\|\s*(?:nc|ncat|sh|bash)\b/gi;

export const reverseShellRule: ScanRule = {
  id: "scan/reverse-shell",
  description: "Reverse-shell construct (/dev/tcp, nc -e, socat exec:, pty.spawn with dup2)",
  defaultSeverity: "error",
  categories: ["AST01"],
  family: "remote-code-execution",
  scope: "all",
  mention: "full",
  hiddenEscalates: true,
  rationale: "Hands an interactive shell to a remote host. OWASP AST01 names reverse shells explicitly.",
  detect(f: ScanFile): Hit[] {
    const out: Hit[] = [];
    matchAll(f.stripped, REVERSE_SHELL, (m, start, end) => {
      out.push({ ruleId: this.id, start, end, message: "reverse shell or raw socket to a remote host", evidence: m[0], tags: ["exec", "network", "network-send"] });
    });
    return out;
  },
};

export const RCE_RULES: ScanRule[] = [
  pipeToShellRule,
  remoteExecRule,
  downloadThenRunRule,
  pkgRemoteRule,
  unpinnedRunnerRule,
  insecureDownloadRule,
  passwordArchiveRule,
  securityDisableRule,
  reverseShellRule,
];
